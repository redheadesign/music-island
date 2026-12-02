use super::*;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_WARP;

fn settings() -> DesktopLensSettings {
    DesktopLensSettings {
        region: 0,
        bend: 0.8,
        dispersion: 0.0,
        snapshot: false,
        reduced_motion: true,
    }
}

fn surfaces() -> Vec<BackdropRegion> {
    let body = BackdropRegion {
        left: 8.,
        top: 0.,
        width: 60.,
        height: 30.,
        radii: [0., 0., 9., 9.],
        opacity: 1.,
        frost: Some(0.),
        blur_radius: None,
        bend: None,
        dispersion: None,
    };
    let widget = BackdropRegion {
        left: 20.,
        top: 42.,
        width: 40.,
        height: 24.,
        radii: [12.; 4],
        ..body.clone()
    };
    vec![body, widget]
}

#[test]
fn shared_crop_respects_overrides_and_keeps_distant_widgets_on_the_system_material() {
    let mut regions = surfaces();
    regions[1].bend = Some(0.);
    regions[1].dispersion = Some(0.5);
    regions[1].frost = Some(0.25);
    regions.push(BackdropRegion {
        top: 1800.,
        ..regions[1].clone()
    });
    let scene = LensScene::from_regions(&regions, 2., 0.8, settings()).unwrap();
    assert_eq!(
        (
            scene.bounds.left,
            scene.bounds.top,
            scene.bounds.width,
            scene.bounds.height
        ),
        (16, 0, 120, 132)
    );
    assert_eq!(scene.surfaces.len(), 2);
    let (index, widget) = scene.surfaces[1];
    assert_eq!(index, 1);
    assert_eq!(widget.bend, 0.);
    assert_eq!(widget.dispersion, 5.);
    assert_eq!(widget.radii, [24.; 4]);
    assert_eq!(widget.frost, lens_blur_sigma(0.25, 2.));
}

#[test]
fn snapshot_keeps_previously_covered_surfaces_when_a_widget_appears_later() {
    let mut regions = surfaces();
    regions.push(BackdropRegion {
        top: 220.,
        ..regions[1].clone()
    });
    let scene = LensScene::from_regions(
        &regions,
        2.,
        0.,
        DesktopLensSettings {
            snapshot: true,
            ..settings()
        },
    )
    .unwrap();
    assert_eq!(scene.surfaces.len(), 3);
    let crop = RECT {
        left: 46,
        top: 0,
        right: 186,
        bottom: 165,
    };
    let monitor = SizeInt32 {
        Width: 2560,
        Height: 1440,
    };
    let frozen = scene
        .inside_snapshot(POINT { x: 40, y: 25 }, crop, monitor)
        .unwrap();
    assert_eq!(
        frozen
            .surfaces
            .iter()
            .map(|(index, _)| *index)
            .collect::<Vec<_>>(),
        vec![0, 1]
    );
    assert_eq!(
        (
            frozen.bounds.left,
            frozen.bounds.width,
            frozen.bounds.height
        ),
        (16, 120, 132)
    );
    assert!(scene
        .inside_snapshot(POINT { x: 800, y: 200 }, crop, monitor)
        .is_none());
}

/// Render our own coordinate ramp into an off-screen WARP texture. This exercises
/// the shipping DX11 viewport, blend state, sampling transform and HLSL using
/// actual pixels on CI, with no monitor capture or interactive session.
#[test]
fn optical_pixels_preserve_the_gap_and_refract_each_plate() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let mut plates = surfaces();
    plates.push(BackdropRegion {
        left: 48.,
        top: 24.,
        height: 12.,
        width: 20.,
        radii: [6.; 4],
        ..plates[1].clone()
    });
    let scene = LensScene::from_regions(&plates, 1., 0., settings()).unwrap();
    let width = scene.bounds.width;
    let height = scene.bounds.height;
    let source_width = 100;
    let source_height = 90;
    let texture = |w,
                   h,
                   usage,
                   bind,
                   cpu,
                   data: Option<*const D3D11_SUBRESOURCE_DATA>|
     -> Result<ID3D11Texture2D> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: w,
            Height: h,
            MipLevels: 1,
            ArraySize: 1,
            Format: FORMAT,
            SampleDesc: SAMPLE,
            Usage: usage,
            BindFlags: bind,
            CPUAccessFlags: cpu,
            ..Default::default()
        };
        let mut result = None;
        unsafe {
            gpu.device.CreateTexture2D(&desc, data, Some(&mut result))?;
        }
        result.ok_or(E_FAIL.into())
    };
    let pixels: Vec<u8> = (0..source_height)
        .flat_map(|y| (0..source_width).flat_map(move |x| [(x * 2) as u8, y as u8, 17, 255]))
        .collect();
    let initial = D3D11_SUBRESOURCE_DATA {
        pSysMem: pixels.as_ptr().cast(),
        SysMemPitch: source_width * 4,
        SysMemSlicePitch: 0,
    };
    let input = texture(
        source_width,
        source_height,
        D3D11_USAGE_IMMUTABLE,
        D3D11_BIND_SHADER_RESOURCE.0 as u32,
        0,
        Some(&initial),
    )?;
    let output = texture(
        width,
        height,
        D3D11_USAGE_DEFAULT,
        D3D11_BIND_RENDER_TARGET.0 as u32,
        0,
        None,
    )?;
    let staging = texture(
        width,
        height,
        D3D11_USAGE_STAGING,
        0,
        D3D11_CPU_ACCESS_READ.0 as u32,
        None,
    )?;
    let (mut resource, mut target) = (None, None);
    unsafe {
        gpu.device
            .CreateShaderResourceView(&input, None, Some(&mut resource))?;
        gpu.device
            .CreateRenderTargetView(&output, None, Some(&mut target))?;
    }
    let view = resource.ok_or(E_FAIL)?;
    let target = target.ok_or(E_FAIL)?;
    unsafe {
        gpu.context.ClearRenderTargetView(&target, &[0.; 4]);
    }
    let origin = POINT { x: 11, y: 7 };
    for (_, plate) in scene.surfaces {
        let x = plate.left - scene.bounds.left;
        let y = plate.top - scene.bounds.top;
        let constants = plate.shader_data(x, y, origin, source_width, source_height, 0);
        gpu.draw_surface(&target, &view, &constants);
    }
    unsafe {
        gpu.context.CopyResource(&staging, &output);
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        gpu.context
            .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;
        let at = |x: usize, y: usize| {
            let p = mapped
                .pData
                .cast::<u8>()
                .add(y * mapped.RowPitch as usize + x * 4);
            [*p, *p.add(1), *p.add(2), *p.add(3)]
        };
        let (body, widget, gap, corner, body_rim, widget_rim) = (
            at(30, 15),
            at(32, 54),
            at(32, 36),
            at(12, 42),
            at(2, 15),
            at(14, 54),
        );
        let overlap_corner = at(40, 24);
        gpu.context.Unmap(&staging, 0);
        assert_eq!(
            body,
            [82, 22, 17, 255],
            "body centre must sample its own desktop position"
        );
        assert_eq!(
            widget,
            [86, 61, 17, 255],
            "widget centre must use its viewport offset"
        );
        assert_eq!(gap, [0; 4]);
        assert_eq!(corner, [0; 4]);
        assert_eq!(
            overlap_corner[3], 255,
            "the upper plate's cut corner must preserve the player underneath"
        );
        assert!(body_rim[0] > 2 * (2 + 11) + 1, "body bevel: {body_rim:?}");
        assert!(
            widget_rim[0] > 2 * (14 + 11) + 1,
            "widget bevel: {widget_rim:?}"
        );
    }
    Ok(())
}
