//! A single WGC session feeds a bounded GPU crop and a transparent swapchain.
//! Each visible silhouette uses its own viewport and optical parameters.
use super::super::geometry::{lens_blur_sigma, BackdropRegion, DesktopLensSettings};
use std::{
    sync::{
        mpsc::{self, Sender},
        Arc, Mutex, TryLockError, Weak,
    },
    time::{Duration, Instant},
};
use windows::{
    core::{self, s, Interface, Result},
    Foundation::{TimeSpan, TypedEventHandler},
    Graphics::{
        Capture::{
            Direct3D11CaptureFramePool, GraphicsCaptureDirtyRegionMode, GraphicsCaptureItem,
            GraphicsCaptureSession,
        },
        DirectX::{Direct3D11::IDirect3DDevice, DirectXPixelFormat},
        SizeInt32,
    },
    Win32::{
        Foundation::{E_FAIL, HWND, LPARAM, POINT, RECT, WPARAM},
        Graphics::{
            Direct3D::{
                Fxc::D3DCompile, ID3DBlob, D3D_DRIVER_TYPE_HARDWARE,
                D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST,
            },
            Direct3D11::*,
            Dxgi::{Common::*, *},
            Gdi::{
                ClientToScreen, GetMonitorInfoW, MonitorFromWindow, HMONITOR, MONITORINFO,
                MONITOR_DEFAULTTONEAREST,
            },
        },
        System::WinRT::{
            Composition::ICompositorInterop,
            Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess},
            Graphics::Capture::IGraphicsCaptureItemInterop,
            RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED,
        },
        UI::WindowsAndMessaging::{
            GetWindowDisplayAffinity, KillTimer, PostMessageW, SetWindowDisplayAffinity,
            WDA_EXCLUDEFROMCAPTURE, WINDOW_DISPLAY_AFFINITY, WM_APP,
        },
    },
    UI::Composition::{Compositor, ContainerVisual, SpriteVisual},
};
use windows_numerics::{Vector2, Vector3};

#[path = "gaussian.rs"]
mod gaussian;
use gaussian::Gaussian;

pub(crate) const LENS_FRAME: u32 = WM_APP + 0x46;
pub(crate) const LENS_RETRY: u32 = WM_APP + 0x47;
pub(crate) const LENS_PRESENT_TIMER: usize = 0x4d49_4c50;
const CAPTURE_BUFFERS: i32 = 2;
const FRAME_INTERVAL: i64 = 160_000; // 16 ms, in 100 ns ticks
const REVEAL_CROP_HOLD: Duration = Duration::from_millis(250);
// Maximum height change of the 40 CSS px volume row at 120% island zoom.
// The actual silhouette still uses its fractional, measured coordinates.
const ROW_RESERVE: f64 = 40. * 1.2;
const FORMAT: DXGI_FORMAT = DXGI_FORMAT_B8G8R8A8_UNORM;
const SAMPLE: DXGI_SAMPLE_DESC = DXGI_SAMPLE_DESC {
    Count: 1,
    Quality: 0,
};
const SHADER: &[u8] = include_bytes!("lens.hlsl");
// Five 16-byte cbuffer registers. CPU layout follows Glass in lens.hlsl.
type ShaderConstants = [f32; 20];

#[cfg(test)]
#[path = "lens_surface_tests.rs"]
mod tests;

struct CaptureExclusion(HWND, u32);
impl CaptureExclusion {
    fn for_window(window: HWND) -> Result<Self> {
        let mut previous = 0;
        unsafe {
            GetWindowDisplayAffinity(window, &mut previous)?;
            SetWindowDisplayAffinity(window, WDA_EXCLUDEFROMCAPTURE)?;
        }
        Ok(Self(window, previous))
    }
}
impl Drop for CaptureExclusion {
    fn drop(&mut self) {
        let _ = unsafe { SetWindowDisplayAffinity(self.0, WINDOW_DISPLAY_AFFINITY(self.1)) };
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct LensLayout {
    pub left: i32,
    pub top: i32,
    pub width: u32,
    pub height: u32,
    row_reserve: u32,
    // Fractional physical origin inside the integer capture and true CSS box
    // size. The window/crop still use whole pixels; the silhouette does not.
    optical_box: [f32; 4],
    open_top: bool,
    pub radii: [f32; 4],
    pub bend: f32,
    center_strength: f32,
    side_strength: f32,
    pub dispersion: f32,
    pub frost: f32,
    pub opacity: f32,
    pub snapshot: bool,
    pub reduced_motion: bool,
}

impl LensLayout {
    fn monitor_rect(self, client: POINT) -> RECT {
        let left = client.x + self.left;
        let top = client.y + self.top;
        RECT { left, top, right: left + self.width as i32, bottom: top + self.height as i32 }
    }

    fn origin_in_crop(self, client: POINT, crop: RECT) -> POINT {
        POINT { x: client.x + self.left - crop.left, y: client.y + self.top - crop.top }
    }

    fn capture_geometry(
        self,
        warm_band: Option<Self>,
        client: POINT,
        monitor: SizeInt32,
    ) -> Result<(RECT, POINT)> {
        let requested = warm_band
            .map(|band| self.union(band))
            .filter(|layout| validate_size(*layout).is_ok())
            .unwrap_or(self)
            .monitor_rect(client);
        let pad = 64;
        let crop = RECT {
            left: (requested.left - pad).max(0),
            top: (requested.top - pad).max(0),
            right: (requested.right + pad).min(monitor.Width),
            bottom: (requested.bottom + pad).min(monitor.Height),
        };
        if crop.left >= crop.right || crop.top >= crop.bottom {
            return Err(E_FAIL.into());
        }
        // The warm band widens the copy. The shader still samples at the
        // visible scene's position, just as it does when reusing this crop.
        Ok((crop, self.origin_in_crop(client, crop)))
    }

    fn contains(self, other: Self) -> bool {
        self.left <= other.left
            && self.top <= other.top
            && self.left + self.width as i32 >= other.left + other.width as i32
            && self.top + self.height as i32 >= other.top + other.height as i32
    }

    fn with_row_reserve(self) -> Self {
        Self { height: (self.height + self.row_reserve).min(1024), ..self }
    }

    fn fits_crop(self, client: POINT, crop: RECT, monitor: SizeInt32) -> bool {
        let area = self.monitor_rect(client);
        // Keep the entire filter kernel in cached pixels. Only monitor edges
        // legitimately clamp a sample, even for independently frosted widgets.
        let margin = (self.dispersion + 3. * self.frost + 1.).ceil() as i32;
        area.right > 0
            && area.bottom > 0
            && area.left < monitor.Width
            && area.top < monitor.Height
            && (area.left - margin).max(0) >= crop.left
            && (area.top - margin).max(0) >= crop.top
            && (area.right + margin).min(monitor.Width) <= crop.right
            && (area.bottom + margin).min(monitor.Height) <= crop.bottom
    }

    fn origin_in(self, output: Self, origin: POINT) -> POINT {
        POINT {
            x: origin.x + output.left - self.left,
            y: origin.y + output.top - self.top,
        }
    }

    fn union(self, other: Self) -> Self {
        let left = self.left.min(other.left);
        let top = self.top.min(other.top);
        let right = (self.left + self.width as i32).max(other.left + other.width as i32);
        let bottom = (self.top + self.height as i32).max(other.top + other.height as i32);
        Self {
            left,
            top,
            width: (right - left) as u32,
            height: (bottom - top) as u32,
            ..self
        }
    }

    pub(crate) fn capture_band(width: f64, height: f64, scale: f64, frost: f64) -> Self {
        let viewport_width = (width * scale).round() as i32;
        // The body is centered at the top edge. Limit the speculative copy
        // to this band; the native layout still supplies the exact crop.
        let band_width = (1400.0 * scale).min(4096.0).round() as i32;
        let band_width = viewport_width.min(band_width).max(1);
        Self {
            left: (viewport_width - band_width) / 2,
            top: 0,
            width: band_width as u32,
            height: (height.min(320.0) * scale).round().clamp(1.0, 1024.0) as u32,
            row_reserve: (ROW_RESERVE * scale).ceil() as u32 + 1,
            optical_box: [0.; 4],
            open_top: false,
            radii: [0.0; 4],
            bend: 0.0,
            center_strength: 0.0,
            side_strength: 0.0,
            dispersion: 0.0,
            frost: lens_blur_sigma(frost, scale),
            opacity: 0.0,
            snapshot: false,
            reduced_motion: false,
        }
    }

    pub(crate) fn new(
        region: &BackdropRegion,
        scale: f64,
        global_frost: f64,
        lens: DesktopLensSettings,
        is_body: bool,
    ) -> Self {
        let physical = region.physical(scale, global_frost);
        let bend = region.bend.unwrap_or(lens.bend);
        let left = physical.left.floor();
        let top = physical.top.floor();
        Self {
            left: left as i32,
            top: top as i32,
            width: ((physical.left + physical.width).ceil() - left) as u32,
            height: ((physical.top + physical.height).ceil() - top) as u32,
            row_reserve: (ROW_RESERVE * scale).ceil() as u32 + 1,
            optical_box: [
                (physical.left - left) as f32,
                (physical.top - top) as f32,
                physical.width as f32,
                physical.height as f32,
            ],
            open_top: is_body && physical.radii[0] == 0. && physical.radii[1] == 0.,
            radii: physical.radii.map(|value| value as f32),
            bend: bend * (24.0 * scale as f32).min(36.0),
            center_strength: 0.36 * bend * lens.depth,
            side_strength: if region.compact_optics {
                0.
            } else {
                (0.60 * bend * (physical.width / physical.height.max(1.0)) as f32).min(0.85)
            },
            dispersion: region.dispersion.unwrap_or(lens.dispersion)
                * (6.0 * scale as f32).min(10.0),
            frost: region.lens_blur_sigma(scale, global_frost),
            opacity: region.opacity as f32,
            snapshot: lens.snapshot,
            reduced_motion: lens.reduced_motion,
        }
    }
    fn shader_data(
        self,
        x: i32,
        y: i32,
        origin: POINT,
        tex_width: u32,
        tex_height: u32,
        crop_top: i32,
    ) -> ShaderConstants {
        let [dx, dy, width, height] = self.optical_box;
        let x = x as f32 + dx;
        let y = y as f32 + dy;
        [
            width,
            height,
            x,
            y,
            1. / tex_width as f32,
            1. / tex_height as f32,
            origin.x as f32 + x,
            origin.y as f32 + y,
            self.radii[0],
            self.radii[1],
            self.radii[2],
            self.radii[3],
            self.bend,
            self.dispersion,
            if self.open_top {
                0.
            } else {
                (crop_top + origin.y) as f32 + y
            },
            self.opacity,
            2. / width,
            2. / height,
            self.center_strength,
            self.side_strength,
        ]
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct LensScene {
    pub bounds: LensLayout,
    body: usize,
    pub surfaces: Vec<(usize, LensLayout)>,
}

impl LensScene {
    /// A busy capture callback does not invalidate already presented pixels.
    /// Controls can fade or change their optics while the same silhouettes
    /// remain in place. Removed or moved surfaces must never linger.
    pub(super) fn retains(&self, presented: &[(usize, LensLayout)]) -> bool {
        presented.iter().all(|(index, old)| self.surfaces.iter().any(|(i, new)| {
            i == index && (old.left, old.top, old.optical_box, old.radii, old.open_top)
                == (new.left, new.top, new.optical_box, new.radii, new.open_top)
        }))
    }

    pub(crate) fn from_regions(
        regions: &[BackdropRegion],
        scale: f64,
        frost: f64,
        settings: DesktopLensSettings,
    ) -> Option<Self> {
        let body = LensLayout::new(regions.get(settings.region)?, scale, frost, settings, true);
        validate_size(body).ok()?;
        let mut scene = Self {
            bounds: body,
            body: settings.region,
            surfaces: Vec::with_capacity(regions.len()),
        };
        for (index, region) in regions.iter().enumerate() {
            let part = LensLayout::new(region, scale, frost, settings, index == settings.region);
            if validate_size(part).is_err() {
                continue;
            }
            let expanded = scene.bounds.union(part);
            // Preserve the established capture budget even on very large or high-DPI
            // desktops. Outlying surfaces retain their own OS backdrop.
            if validate_size(expanded).is_ok() {
                scene.bounds = expanded;
                scene.surfaces.push((index, part));
            }
        }
        Some(scene)
    }

    fn inside_crop(
        &self,
        client: POINT,
        crop: RECT,
        monitor: SizeInt32,
        output: Option<LensLayout>,
    ) -> Option<Self> {
        let surfaces: Vec<_> = self
            .surfaces
            .iter()
            .copied()
            .filter(|(_, s)| output.is_none_or(|o| o.contains(*s)) && s.fits_crop(client, crop, monitor))
            .collect();
        let bounds = surfaces
            .iter()
            .map(|(_, part)| *part)
            .reduce(LensLayout::union)?;
        Some(Self {
            bounds,
            body: self.body,
            surfaces,
        })
    }
}

struct InputTexture {
    texture: ID3D11Texture2D,
    view: ID3D11ShaderResourceView,
    crop: RECT,
    revision: u64,
}

#[derive(Clone)]
pub(super) struct LensDevice {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    vs: ID3D11VertexShader,
    ps: ID3D11PixelShader,
    sampler: ID3D11SamplerState,
    constants: ID3D11Buffer,
    blend: ID3D11BlendState,
}

impl LensDevice {
    pub(super) fn new() -> Result<Self> {
        let (device, context) = gpu_device(D3D_DRIVER_TYPE_HARDWARE)?;
        Self::from_device(device, context)
    }

    fn from_device(device: ID3D11Device, context: ID3D11DeviceContext) -> Result<Self> {
        let (vs, ps, sampler, constants) = pipeline(&device)?;
        let mut desc = D3D11_BLEND_DESC::default();
        desc.RenderTarget[0] = D3D11_RENDER_TARGET_BLEND_DESC {
            BlendEnable: true.into(),
            SrcBlend: D3D11_BLEND_ONE,
            DestBlend: D3D11_BLEND_INV_SRC_ALPHA,
            BlendOp: D3D11_BLEND_OP_ADD,
            SrcBlendAlpha: D3D11_BLEND_ONE,
            DestBlendAlpha: D3D11_BLEND_INV_SRC_ALPHA,
            BlendOpAlpha: D3D11_BLEND_OP_ADD,
            RenderTargetWriteMask: D3D11_COLOR_WRITE_ENABLE_ALL.0 as u8,
        };
        let mut blend = None;
        unsafe {
            device.CreateBlendState(&desc, Some(&mut blend))?;
        }
        Ok(Self {
            device,
            context,
            vs,
            ps,
            sampler,
            constants,
            blend: blend.ok_or(E_FAIL)?,
        })
    }
    fn draw_surface(
        &self,
        target: &ID3D11RenderTargetView,
        view: &ID3D11ShaderResourceView,
        data: &ShaderConstants,
    ) {
        unsafe {
            self.context
                .OMSetRenderTargets(Some(&[Some(target.clone())]), None);
            self.context.OMSetBlendState(&self.blend, None, u32::MAX);
            self.context.RSSetViewports(Some(&[D3D11_VIEWPORT {
                TopLeftX: data[2].floor(),
                TopLeftY: data[3].floor(),
                Width: (data[2] + data[0]).ceil() - data[2].floor(),
                Height: (data[3] + data[1]).ceil() - data[3].floor(),
                MaxDepth: 1.,
                ..Default::default()
            }]));
            self.context
                .UpdateSubresource(&self.constants, 0, None, data.as_ptr().cast(), 0, 0);
            self.context
                .IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
            self.context.VSSetShader(&self.vs, None);
            self.context.PSSetShader(&self.ps, None);
            self.context
                .PSSetConstantBuffers(0, Some(&[Some(self.constants.clone())]));
            self.context
                .PSSetSamplers(0, Some(&[Some(self.sampler.clone())]));
            self.context
                .PSSetShaderResources(0, Some(&[Some(view.clone())]));
            self.context.Draw(3, 0);
            self.context.PSSetShaderResources(0, Some(&[None]));
            self.context.OMSetRenderTargets(None, None);
        }
    }
}

pub(super) struct DesktopLens {
    hwnd: HWND,
    capture: Option<(Sender<()>, CaptureExclusion)>,
    renderer: Arc<Mutex<LensRenderer>>,
    root: ContainerVisual,
    pub(super) visual: SpriteVisual,
    visible: bool,
    presented_bounds: Option<(i32, i32, u32, u32)>,
}

pub(super) enum LensUpdate {
    Busy,
    Waiting,
    Presented(Vec<(usize, LensLayout)>),
}

/// Owns the immediate GPU context. The capture callback and occasional UI
/// resize or retry serialize GPU access here. The visual tree stays on the UI
/// thread.
struct LensRenderer {
    _lease: Arc<()>,
    window: usize,
    monitor_id: usize,
    source_size: SizeInt32,
    gpu: LensDevice,
    swapchain: IDXGISwapChain1,
    target: Option<ID3D11RenderTargetView>,
    output: Option<LensLayout>,
    layout: LensLayout,
    reveal_crop: CropHold,
    surfaces: Vec<(usize, LensLayout)>,
    preparing: bool,
    frozen: bool,
    source: Option<InputTexture>,
    gaussian: Option<Gaussian>,
    last_frame_time: Option<i64>,
    present_attempts: u8,
    retry_pending: bool,
    redraw: bool,
    submitted: bool,
    stopped: bool,
    failure: Option<windows::core::Error>,
}

struct CaptureStream {
    item: GraphicsCaptureItem,
    pool: Direct3D11CaptureFramePool,
    session: GraphicsCaptureSession,
    frame_token: Option<i64>,
    closed_token: Option<i64>,
}

impl Drop for CaptureStream {
    fn drop(&mut self) {
        if let Some(token) = self.closed_token {
            let _ = self.item.RemoveClosed(token);
        }
        if let Some(token) = self.frame_token {
            let _ = self.pool.RemoveFrameArrived(token);
        }
        let _ = self.session.Close();
        let _ = self.pool.Close();
    }
}

fn notify_capture_failure(renderer: &Weak<Mutex<LensRenderer>>, error: windows::core::Error) {
    let Some(renderer) = renderer.upgrade() else {
        return;
    };
    let Ok(mut renderer) = renderer.lock() else {
        return;
    };
    if !renderer.stopped {
        renderer.failure = Some(error);
        renderer.stopped = true;
        let _ = unsafe { PostMessageW(Some(renderer.hwnd()), LENS_FRAME, WPARAM(0), LPARAM(0)) };
    }
}

impl CaptureStream {
    fn new(
        monitor: HMONITOR,
        device: &ID3D11Device,
        renderer: &Weak<Mutex<LensRenderer>>,
    ) -> Result<Self> {
        if !GraphicsCaptureSession::IsSupported()? {
            return Err(E_FAIL.into());
        }
        let interop: IGraphicsCaptureItemInterop = core::factory::<GraphicsCaptureItem, _>()?;
        let item: GraphicsCaptureItem = unsafe { interop.CreateForMonitor(monitor)? };
        let size = item.Size()?;
        {
            let active = renderer.upgrade().ok_or(E_FAIL)?;
            let mut active = active.lock().map_err(|_| E_FAIL)?;
            if active.stopped {
                return Err(E_FAIL.into());
            }
            active.source_size = size;
        }
        let dxgi: IDXGIDevice = device.cast()?;
        let projected: IDirect3DDevice =
            unsafe { CreateDirect3D11DeviceFromDXGIDevice(&dxgi)?.cast()? };
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
            &projected,
            DirectXPixelFormat::B8G8R8A8UIntNormalized,
            CAPTURE_BUFFERS,
            size,
        )?;
        let session = pool.CreateCaptureSession(&item)?;
        let mut capture = Self {
            item,
            pool,
            session,
            frame_token: None,
            closed_token: None,
        };
        // A captured cursor would draw a second pointer inside the glass.
        // Use the system backdrop if Windows cannot exclude it.
        capture.session.SetIsCursorCaptureEnabled(false)?;
        let _ = capture.session.SetIsBorderRequired(false);
        let dirty_tracking = capture
            .session
            .SetDirtyRegionMode(GraphicsCaptureDirtyRegionMode::ReportOnly)
            .is_ok();
        capture.session.SetMinUpdateInterval(TimeSpan {
            Duration: FRAME_INTERVAL,
        })?;
        let render_target = renderer.clone();
        capture.frame_token =
            Some(capture.pool.FrameArrived(
                &TypedEventHandler::<Direct3D11CaptureFramePool, _>::new(move |sender, _| {
                    if let (Some(renderer), Some(pool)) = (render_target.upgrade(), sender.as_ref())
                    {
                        let mut renderer = renderer.lock().map_err(|_| E_FAIL)?;
                        if !renderer.stopped && !(renderer.layout.snapshot && renderer.submitted) {
                            if let Err(error) = renderer.process(pool, dirty_tracking) {
                                renderer.failure = Some(error);
                                renderer.stopped = true;
                                let _ = unsafe {
                                    PostMessageW(
                                        Some(renderer.hwnd()),
                                        LENS_FRAME,
                                        WPARAM(0),
                                        LPARAM(0),
                                    )
                                };
                            }
                        }
                    }
                    Ok(())
                }),
            )?);
        let target = renderer.clone();
        capture.closed_token =
            Some(capture.item.Closed(&TypedEventHandler::new(move |_, _| {
                notify_capture_failure(&target, E_FAIL.into());
                Ok(())
            }))?);
        Ok(capture)
    }
}

impl DesktopLens {
    pub(super) fn prepare(
        hwnd: HWND,
        compositor: &Compositor,
        root: &ContainerVisual,
        band: LensLayout,
        gpu: LensDevice,
        lease: Arc<()>,
    ) -> Result<Self> {
        let exclusion = CaptureExclusion::for_window(hwnd)?;
        let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        let dxgi: IDXGIDevice = gpu.device.cast()?;
        if let Ok(device) = dxgi.cast::<IDXGIDevice1>() {
            let _ = unsafe { device.SetMaximumFrameLatency(1) };
        }
        let factory: IDXGIFactory2 = unsafe { dxgi.GetAdapter()?.GetParent()? };
        let desc = DXGI_SWAP_CHAIN_DESC1 {
            Width: 1,
            Height: 1,
            Format: FORMAT,
            SampleDesc: SAMPLE,
            BufferCount: 2,
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
            Scaling: DXGI_SCALING_STRETCH,
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
            AlphaMode: DXGI_ALPHA_MODE_PREMULTIPLIED,
            ..Default::default()
        };
        let swapchain = unsafe { factory.CreateSwapChainForComposition(&gpu.device, &desc, None)? };
        let surface = unsafe {
            compositor
                .cast::<ICompositorInterop>()?
                .CreateCompositionSurfaceForSwapChain(&swapchain)?
        };
        let visual = compositor.CreateSpriteVisual()?;
        visual.SetBrush(&compositor.CreateSurfaceBrushWithSurface(&surface)?)?;
        visual.SetIsVisible(false)?;
        let device = gpu.device.clone();
        let monitor_id = monitor.0 as usize;
        let renderer = Arc::new(Mutex::new(LensRenderer {
            _lease: lease,
            window: hwnd.0 as usize,
            monitor_id,
            source_size: SizeInt32::default(),
            gpu,
            swapchain,
            target: None,
            output: None,
            layout: band,
            reveal_crop: None,
            surfaces: Vec::new(),
            preparing: true,
            frozen: false,
            source: None,
            gaussian: None,
            last_frame_time: None,
            present_attempts: 0,
            retry_pending: false,
            redraw: true,
            submitted: false,
            stopped: false,
            failure: None,
        }));
        let target = Arc::downgrade(&renderer);
        let (stop, stopped) = mpsc::channel();
        let lens = Self {
            hwnd,
            capture: Some((stop, exclusion)),
            renderer,
            root: root.clone(),
            visual,
            visible: false,
            presented_bounds: None,
        };
        root.Children()?.InsertAtTop(&lens.visual)?;
        // This worker owns the WGC session, including Close, so cancelling a
        // hover never waits on capture initialization or teardown.
        std::thread::Builder::new()
            .name("desktop-glass-capture".into())
            .spawn(move || {
                let result = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.and_then(|()| {
                    let result = (|| {
                        if !matches!(stopped.try_recv(), Err(mpsc::TryRecvError::Empty)) {
                            return Ok(());
                        }
                        let capture =
                            CaptureStream::new(HMONITOR(monitor_id as _), &device, &target)?;
                        if matches!(stopped.try_recv(), Err(mpsc::TryRecvError::Empty)) {
                            capture.session.StartCapture()?;
                            let _ = stopped.recv();
                        }
                        Ok(())
                    })();
                    unsafe { RoUninitialize() };
                    result
                });
                if let Err(error) = result {
                    notify_capture_failure(&target, error);
                }
            })
            .map_err(|_| E_FAIL)?;
        Ok(lens)
    }

    pub(super) fn configure(&mut self, scene: &LensScene) -> Result<LensUpdate> {
        // A WGC callback might be filtering the current frame. Leave the
        // latest geometry pending instead of blocking the window thread.
        let mut renderer = match self.renderer.try_lock() {
            Ok(renderer) => renderer,
            Err(TryLockError::WouldBlock) => return Ok(LensUpdate::Busy),
            Err(TryLockError::Poisoned(_)) => return Err(E_FAIL.into()),
        };
        if let Some(error) = renderer.failure.take() {
            return Err(error);
        }
        if (renderer.preparing && renderer.source.is_none())
            || (self.capture.is_none() && !scene.bounds.snapshot)
        {
            return Ok(LensUpdate::Waiting);
        }
        // A widget outside the reserved output can keep its DWM glass. Only
        // moving the player itself may require rebuilding a visible buffer.
        let output = renderer.output.filter(|output| {
            scene.surfaces.iter().any(|(index, layout)| {
                *index == scene.body && output.contains(*layout)
            })
        });
        let subset;
        // Live geometry inside the output must reach the capture worker even
        // when it outgrows the last tight crop. Otherwise a new lower widget
        // can stay on DWM indefinitely, even after fresh frames arrive.
        let scene = if renderer.frozen
            || output.is_some_and(|output| !output.contains(scene.bounds))
            || (renderer.preparing
                && renderer.cached_origin(scene.bounds, &scene.surfaces)?.is_none())
        {
            let crop = renderer.source.as_ref().ok_or(E_FAIL)?.crop;
            let client = renderer.client_origin()?;
            subset = scene.inside_crop(client, crop, renderer.source_size, output);
            if let Some(subset) = subset.as_ref().filter(|subset| {
                renderer.frozen || subset.surfaces.iter().any(|(index, _)| *index == scene.body)
            }) {
                // Use the body and every widget the current pixels can cover.
                // Farther widgets keep their system blur.
                subset
            } else if renderer.frozen {
                drop(renderer);
                self.hide()?;
                return Ok(LensUpdate::Presented(Vec::new()));
            } else {
                scene
            }
        } else {
            scene
        };
        let layout = scene.bounds;
        // A nonblocking Present can defer an opacity or optical update while
        // the existing front buffer and visual are both still usable.
        let previous_output = renderer.output;
        if renderer.preparing || layout != renderer.layout || renderer.surfaces != scene.surfaces {
            renderer.configure(scene)?;
        } else if !renderer.submitted {
            // Retry a busy swap chain even if the desktop is static and the
            // prepared layout has not changed between requests.
            renderer.present_cached()?;
        }
        let submitted = renderer.submitted;
        let output = renderer.output.ok_or(E_FAIL)?;
        if submitted && layout.snapshot {
            renderer.frozen = true;
        }
        drop(renderer);
        if !submitted && self.visible && previous_output == Some(output) {
            return Ok(LensUpdate::Busy);
        }
        let bounds = (output.left, output.top, output.width, output.height);
        if submitted && self.presented_bounds != Some(bounds) {
            fit_visual(&self.visual, output)?;
            self.presented_bounds = Some(bounds);
        }
        self.show_frame(submitted, layout.snapshot)?;
        Ok(if submitted { LensUpdate::Presented(scene.surfaces.clone()) } else { LensUpdate::Waiting })
    }

    pub(super) fn draw(&mut self, retry: bool) -> Result<()> {
        let mut renderer = match self.renderer.try_lock() {
            Ok(renderer) => renderer,
            Err(TryLockError::WouldBlock) => {
                if retry {
                    unsafe {
                        PostMessageW(Some(self.hwnd), LENS_RETRY, WPARAM(0), LPARAM(0))?;
                    }
                }
                return Ok(());
            }
            Err(TryLockError::Poisoned(_)) => return Err(E_FAIL.into()),
        };
        if let Some(error) = renderer.failure.take() {
            return Err(error);
        }
        if retry && std::mem::take(&mut renderer.retry_pending) && renderer.redraw {
            renderer.present_cached()?;
        }
        Ok(())
    }

    fn show_frame(&mut self, submitted: bool, snapshot: bool) -> Result<()> {
        if submitted && !self.visible {
            self.visual.SetIsVisible(true)?;
            self.visible = true;
        }
        if submitted && snapshot {
            self.capture = None;
        }
        if !submitted && self.visible {
            self.visual.SetIsVisible(false)?;
            self.visible = false;
        }
        Ok(())
    }

    pub(super) fn set_mix(&self, mix: f32) -> Result<()> {
        self.visual.SetOpacity(mix)
    }

    pub(super) fn hide(&mut self) -> Result<()> {
        if self.visible {
            self.visual.SetIsVisible(false)?;
            self.visible = false;
        }
        Ok(())
    }
}

impl LensRenderer {
    fn hwnd(&self) -> HWND {
        HWND(self.window as _)
    }

    fn monitor(&self) -> HMONITOR {
        HMONITOR(self.monitor_id as _)
    }

    fn configure(&mut self, scene: &LensScene) -> Result<()> {
        let layout = scene.bounds;
        let previous = self.layout;
        let now = Instant::now();
        if self.preparing {
            self.reveal_crop = Some((previous, now));
        } else if !self.frozen && !layout.snapshot {
            self.reveal_crop = reserve_crop(self.reveal_crop, previous, layout, now);
        }
        let output = output_bounds(self.output, previous, layout);
        let resized = self.output != Some(output);
        if resized {
            unsafe {
                self.gpu.context.OMSetRenderTargets(None, None);
                self.target = None;
                self.swapchain.ResizeBuffers(
                    0,
                    output.width,
                    output.height,
                    FORMAT,
                    DXGI_SWAP_CHAIN_FLAG(0),
                )?;
            }
            self.target = Some(render_target(&self.gpu.device, &self.swapchain)?);
            self.output = Some(output);
        }
        self.layout = layout;
        let shapes_changed = self.surfaces != scene.surfaces;
        self.surfaces.clone_from(&scene.surfaces);
        self.preparing = false;
        self.redraw = true;
        self.present_attempts = 0;
        if layout != previous || resized || shapes_changed {
            self.submitted = false;
        }
        self.present_cached()
    }

    fn cached_origin(
        &self,
        layout: LensLayout,
        surfaces: &[(usize, LensLayout)],
    ) -> Result<Option<POINT>> {
        if self.monitor() != unsafe { MonitorFromWindow(self.hwnd(), MONITOR_DEFAULTTONEAREST) } {
            return Err(E_FAIL.into());
        }
        let Some(input) = &self.source else {
            return Ok(None);
        };
        let client = self.client_origin()?;
        let crop = input.crop;
        Ok(surfaces
            .iter()
            .all(|(_, surface)| surface.fits_crop(client, crop, self.source_size))
            .then(|| layout.origin_in_crop(client, crop)))
    }

    fn present_cached(&mut self) -> Result<()> {
        if let Some(origin) = self.cached_origin(self.layout, &self.surfaces)? {
            let crop = self.source.as_ref().ok_or(E_FAIL)?.crop;
            self.submit_frame(origin, (crop.right - crop.left) as u32, (crop.bottom - crop.top) as u32)?;
        }
        Ok(())
    }

    fn process(&mut self, pool: &Direct3D11CaptureFramePool, dirty_tracking: bool) -> Result<()> {
        if self.frozen {
            return Ok(());
        }
        let Ok(mut frame) = pool.TryGetNextFrame() else {
            return Ok(());
        };
        // If a second frame arrived while the GPU was busy, prefer the latest
        // one so rapid switches never leave an older frame stranded.
        let mut coalesced = false;
        for _ in 1..CAPTURE_BUFFERS {
            let Ok(newer) = pool.TryGetNextFrame() else {
                break;
            };
            let _ = frame.Close();
            frame = newer;
            coalesced = true;
        }
        if frame.ContentSize()? != self.source_size
            || self.monitor() != unsafe { MonitorFromWindow(self.hwnd(), MONITOR_DEFAULTTONEAREST) }
        {
            return Err(E_FAIL.into());
        }
        let (crop, origin) = self.crop_rect()?;
        let same_crop = self.source.as_ref().is_some_and(|input| input.crop == crop);
        let frame_time = frame.SystemRelativeTime().ok().map(|time| time.Duration);
        // Dirty rectangles are relative to the preceding capture rather than
        // our last submitted frame. Copy whenever the continuity is unknown.
        let skipped = self
            .last_frame_time
            .zip(frame_time)
            .is_none_or(|(last, next)| next <= last || next - last >= FRAME_INTERVAL * 2);
        self.last_frame_time = frame_time;
        let crosses_crop = coalesced
            || skipped
            || !dirty_tracking
            || frame.DirtyRegions().map_or(true, |regions| {
                regions.into_iter().any(|rect| {
                    rect.X < crop.right
                        && rect.X + rect.Width > crop.left
                        && rect.Y < crop.bottom
                        && rect.Y + rect.Height > crop.top
                })
            });
        if !self.redraw && same_crop && !crosses_crop {
            if self.present_attempts > 0 {
                self.present_cached()?;
            }
            return Ok(());
        }
        let tex_width = (crop.right - crop.left) as u32;
        let tex_height = (crop.bottom - crop.top) as u32;
        let needs_texture = self.source.as_ref().is_none_or(|input| {
            input.crop.right - input.crop.left != tex_width as i32
                || input.crop.bottom - input.crop.top != tex_height as i32
        });
        if needs_texture {
            self.source = Some(self.allocate_crop(crop, tex_width, tex_height)?);
        }
        let input = self.source.as_mut().ok_or(E_FAIL)?;
        if needs_texture || !same_crop || crosses_crop {
            let access: IDirect3DDxgiInterfaceAccess = frame.Surface()?.cast()?;
            let texture: ID3D11Texture2D = unsafe { access.GetInterface()? };
            let area = D3D11_BOX {
                left: crop.left as u32,
                top: crop.top as u32,
                right: crop.right as u32,
                bottom: crop.bottom as u32,
                front: 0,
                back: 1,
            };
            unsafe {
                self.gpu.context.CopySubresourceRegion(
                    &input.texture,
                    0,
                    0,
                    0,
                    0,
                    &texture,
                    0,
                    Some(&area),
                );
            }
            input.crop = crop;
            input.revision = input.revision.wrapping_add(1);
        }
        let _ = frame.Close();
        if self.preparing {
            if needs_texture {
                self.filtered_source(self.layout.frost)?;
            }
            self.redraw = false;
            return Ok(());
        }
        if crosses_crop {
            self.present_attempts = 0;
        }
        self.submit_frame(origin, tex_width, tex_height)?;
        Ok(())
    }

    fn submit_frame(&mut self, origin: POINT, tex_width: u32, tex_height: u32) -> Result<()> {
        if self.render(origin, tex_width, tex_height)? {
            self.redraw = false;
            self.present_attempts = 0;
            self.submitted = true;
        } else {
            self.redraw = true;
            // The window thread owns the retry timer. A stalled swap chain
            // must not strand the last frame when the desktop is still.
            if !self.retry_pending && self.present_attempts < 3 {
                let posted =
                    unsafe { PostMessageW(Some(self.hwnd()), LENS_RETRY, WPARAM(0), LPARAM(0)) };
                if posted.is_ok() {
                    self.retry_pending = true;
                    self.present_attempts += 1;
                }
            }
        }
        Ok(())
    }

    fn client_origin(&self) -> Result<POINT> {
        let mut client = POINT::default();
        let mut monitor = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        unsafe {
            ClientToScreen(self.hwnd(), &mut client).ok()?;
            GetMonitorInfoW(self.monitor(), &mut monitor).ok()?;
        }
        Ok(POINT {
            x: client.x - monitor.rcMonitor.left,
            y: client.y - monitor.rcMonitor.top,
        })
    }

    fn crop_rect(&self) -> Result<(RECT, POINT)> {
        let warm_band = active_crop(self.reveal_crop, Instant::now());
        self.layout.capture_geometry(warm_band, self.client_origin()?, self.source_size)
    }

    fn allocate_crop(&self, crop: RECT, width: u32, height: u32) -> Result<InputTexture> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: width,
            Height: height,
            MipLevels: 1,
            ArraySize: 1,
            Format: FORMAT,
            SampleDesc: SAMPLE,
            BindFlags: D3D11_BIND_SHADER_RESOURCE.0 as u32,
            Usage: D3D11_USAGE_DEFAULT,
            ..Default::default()
        };
        let (mut texture, mut view) = (None, None);
        unsafe {
            self.gpu
                .device
                .CreateTexture2D(&desc, None, Some(&mut texture))?;
            let texture = texture.ok_or(E_FAIL)?;
            self.gpu
                .device
                .CreateShaderResourceView(&texture, None, Some(&mut view))?;
            Ok(InputTexture {
                texture,
                view: view.ok_or(E_FAIL)?,
                crop,
                revision: 0,
            })
        }
    }

    fn filtered_source(&mut self, frost: f32) -> Result<ID3D11ShaderResourceView> {
        let input = self.source.as_ref().ok_or(E_FAIL)?;
        if frost == 0.0 {
            return Ok(input.view.clone());
        }
        let blur = match &mut self.gaussian {
            Some(blur) => blur,
            None => self.gaussian.insert(Gaussian::new(&self.gpu.device)?),
        };
        blur.prepare(&self.gpu.device, &input.texture, input.revision, frost)
    }

    fn render(&mut self, origin: POINT, tex_width: u32, tex_height: u32) -> Result<bool> {
        let crop_top = self.source.as_ref().ok_or(E_FAIL)?.crop.top;
        let target = self.target.clone().ok_or(E_FAIL)?;
        let output = self.output.ok_or(E_FAIL)?;
        let origin = self.layout.origin_in(output, origin);
        unsafe {
            self.gpu.context.ClearRenderTargetView(&target, &[0.; 4]);
        }
        for i in 0..self.surfaces.len() {
            let layout = self.surfaces[i].1;
            let x = layout.left - output.left;
            let y = layout.top - output.top;
            let view = self.filtered_source(layout.frost)?;
            let data = layout.shader_data(x, y, origin, tex_width, tex_height, crop_top);
            self.gpu.draw_surface(&target, &view, &data);
        }
        unsafe {
            let presented = self.swapchain.Present(0, DXGI_PRESENT_DO_NOT_WAIT);
            if presented == DXGI_ERROR_WAS_STILL_DRAWING {
                return Ok(false);
            }
            presented.ok().map(|_| true)
        }
    }
}

impl Drop for DesktopLens {
    fn drop(&mut self) {
        // The worker can still finish its current frame. Its lease prevents
        // a subsequent opening from using the same context in parallel.
        if let Ok(mut renderer) = self.renderer.try_lock() {
            renderer.stopped = true;
        }
        self.capture = None;
        let _ = unsafe { KillTimer(Some(self.hwnd), LENS_PRESENT_TIMER) };
        if let Ok(children) = self.root.Children() {
            let _ = children.Remove(&self.visual);
        }
    }
}

fn validate_size(layout: LensLayout) -> Result<()> {
    if !(1..=4096).contains(&layout.width) || !(1..=1024).contains(&layout.height) {
        return Err(E_FAIL.into());
    }
    Ok(())
}

fn output_bounds(current: Option<LensLayout>, warm_band: LensLayout, scene: LensLayout) -> LensLayout {
    if let Some(output) = current.filter(|output| output.contains(scene)) {
        return output;
    }
    // Reserve room for widgets from the existing warm band. A transparent
    // output margin is cheap and keeps the front buffer alive across reveals.
    // Desktop capture and blur still use the tight scene after the reveal.
    let reserved = scene
        .with_row_reserve()
        .union(current.unwrap_or_else(|| warm_band.with_row_reserve()));
    if validate_size(reserved).is_ok() {
        reserved
    } else {
        scene.with_row_reserve()
    }
}

type CropHold = Option<(LensLayout, Instant)>;

fn active_crop(hold: CropHold, now: Instant) -> Option<LensLayout> {
    hold.filter(|(_, changed)| now.duration_since(*changed) < REVEAL_CROP_HOLD)
        .map(|(bounds, _)| bounds)
}

// Keep the capture and Direct2D blur textures stable while the body changes
// height and displaces lower widgets. Fades and optical changes do not extend
// the hold. Once still, the next desktop frame uses only the tight scene.
fn reserve_crop(hold: CropHold, previous: LensLayout, next: LensLayout, now: Instant) -> CropHold {
    if previous.contains(next) && next.contains(previous) {
        return hold;
    }
    let reserved = active_crop(hold, now).unwrap_or(previous);
    let bounds = if reserved.contains(next) {
        reserved
    } else {
        output_bounds(Some(reserved), previous, next)
    };
    Some((bounds, now))
}

fn fit_visual(visual: &SpriteVisual, layout: LensLayout) -> Result<()> {
    visual.SetOffset(Vector3 {
        X: layout.left as f32,
        Y: layout.top as f32,
        Z: 0.,
    })?;
    visual.SetSize(Vector2 {
        X: layout.width as f32,
        Y: layout.height as f32,
    })
}

fn gpu_device(
    driver: windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE,
) -> Result<(ID3D11Device, ID3D11DeviceContext)> {
    let (mut device, mut context) = (None, None);
    unsafe {
        D3D11CreateDevice(
            None,
            driver,
            Default::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut context),
        )?;
    }
    Ok((device.ok_or(E_FAIL)?, context.ok_or(E_FAIL)?))
}

fn render_target(
    device: &ID3D11Device,
    swapchain: &IDXGISwapChain1,
) -> Result<ID3D11RenderTargetView> {
    let mut target = None;
    unsafe {
        let buffer: ID3D11Texture2D = swapchain.GetBuffer(0)?;
        device.CreateRenderTargetView(&buffer, None, Some(&mut target))?;
    }
    target.ok_or(E_FAIL.into())
}

fn compile_shader(entry: core::PCSTR, target: core::PCSTR) -> Result<ID3DBlob> {
    unsafe {
        let mut blob = None;
        D3DCompile(
            SHADER.as_ptr().cast(),
            SHADER.len(),
            s!("Music Island lens"),
            None,
            None,
            entry,
            target,
            0,
            0,
            &mut blob,
            None,
        )?;
        Ok(blob.ok_or(E_FAIL)?)
    }
}

fn pipeline(
    device: &ID3D11Device,
) -> Result<(
    ID3D11VertexShader,
    ID3D11PixelShader,
    ID3D11SamplerState,
    ID3D11Buffer,
)> {
    unsafe {
        let vs_blob = compile_shader(s!("vertex"), s!("vs_4_0"))?;
        let ps_blob = compile_shader(s!("pixel"), s!("ps_4_0"))?;
        let (mut vs, mut ps, mut sampler, mut constants) = (None, None, None, None);
        device.CreateVertexShader(
            std::slice::from_raw_parts(vs_blob.GetBufferPointer().cast(), vs_blob.GetBufferSize()),
            None,
            Some(&mut vs),
        )?;
        device.CreatePixelShader(
            std::slice::from_raw_parts(ps_blob.GetBufferPointer().cast(), ps_blob.GetBufferSize()),
            None,
            Some(&mut ps),
        )?;
        device.CreateSamplerState(
            &D3D11_SAMPLER_DESC {
                Filter: D3D11_FILTER_MIN_MAG_LINEAR_MIP_POINT,
                AddressU: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressV: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressW: D3D11_TEXTURE_ADDRESS_CLAMP,
                MaxAnisotropy: 1,
                ComparisonFunc: D3D11_COMPARISON_NEVER,
                MaxLOD: f32::MAX,
                ..Default::default()
            },
            Some(&mut sampler),
        )?;
        device.CreateBuffer(
            &D3D11_BUFFER_DESC {
                ByteWidth: size_of::<ShaderConstants>() as u32,
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: D3D11_BIND_CONSTANT_BUFFER.0 as u32,
                ..Default::default()
            },
            None,
            Some(&mut constants),
        )?;
        Ok((
            vs.ok_or(E_FAIL)?,
            ps.ok_or(E_FAIL)?,
            sampler.ok_or(E_FAIL)?,
            constants.ok_or(E_FAIL)?,
        ))
    }
}
