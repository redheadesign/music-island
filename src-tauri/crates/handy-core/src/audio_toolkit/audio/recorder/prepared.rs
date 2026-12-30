//! A shared WASAPI input prepared on its owning thread. Initialize may be
//! expensive, but only Start makes the session active. Stop + Reset is the
//! boundary between recordings, including when a hotkey is released early.
use std::{
    mem::size_of,
    ptr,
    time::{Duration, Instant},
};
use windows::{
    core::{GUID, PCWSTR},
    Win32::{
        Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT},
        Media::Audio::{
            eCapture, eConsole, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
            MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_EVENTCALLBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
        },
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
                COINIT_MULTITHREADED,
            },
            Threading::{CreateEventW, ResetEvent, WaitForSingleObject},
        },
    },
};

const IEEE_FLOAT: u16 = 3;
const EXTENSIBLE: u16 = 0xfffe;
const EXTENSION_BYTES: usize = size_of::<WAVEFORMATEXTENSIBLE>() - size_of::<WAVEFORMATEX>();
const FLOAT_SUBTYPE: GUID = GUID::from_u128(0x00000003_0000_0010_8000_00aa00389b71);

fn failed(operation: &'static str) -> impl FnOnce(windows::core::Error) -> String {
    move |err| format!("WASAPI {operation}: {err}")
}

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() };
    }
}

struct Event(HANDLE);
impl Drop for Event {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

struct MixFormat(*mut WAVEFORMATEX);
impl Drop for MixFormat {
    fn drop(&mut self) {
        unsafe { CoTaskMemFree(Some(self.0.cast())) };
    }
}

// Safety: fmt comes from GetMixFormat, including cbSize bytes of extension.
unsafe fn mix_layout(fmt: *const WAVEFORMATEX) -> Result<(u32, usize), String> {
    if fmt.is_null() {
        return Err("Missing WASAPI mix format".into());
    }
    let base = unsafe { *fmt };
    let float = match base.wFormatTag {
        IEEE_FLOAT => true,
        EXTENSIBLE if base.cbSize as usize >= EXTENSION_BYTES => {
            let subtype = unsafe { (*fmt.cast::<WAVEFORMATEXTENSIBLE>()).SubFormat };
            subtype == FLOAT_SUBTYPE
        }
        _ => false,
    };
    let channels = usize::from(base.nChannels);
    let sample_rate = base.nSamplesPerSec;
    if !float
        || base.wBitsPerSample != 32
        || !(1..=32).contains(&channels)
        || !(8_000..=384_000).contains(&sample_rate)
        || usize::from(base.nBlockAlign) != channels * size_of::<f32>()
    {
        return Err("Unsupported WASAPI input format".into());
    }
    Ok((sample_rate, channels))
}

// Safety: data is a GetBuffer result. For non-silent packets the caller must
// supply len floats valid until the returned slice is no longer in use.
unsafe fn packet(
    data: *const u8,
    len: usize,
    silent: bool,
    zeros: &[f32],
) -> Result<&[f32], String> {
    if len > zeros.len() {
        return Err("WASAPI packet exceeds endpoint buffer".into());
    }
    if silent {
        // The driver can leave data uninitialized or null in a silent packet.
        return Ok(&zeros[..len]);
    }
    if data.is_null() || !data.cast::<f32>().is_aligned() {
        return Err("Invalid WASAPI packet pointer".into());
    }
    Ok(unsafe { std::slice::from_raw_parts(data.cast::<f32>(), len) })
}

fn default_input(enumerator: &IMMDeviceEnumerator) -> Result<(IMMDevice, String), String> {
    // Same role as CPAL's default_input_device. Recheck the endpoint ID,
    // not its friendly name, so a change while idle never records the old mic.
    unsafe {
        let device = enumerator
            .GetDefaultAudioEndpoint(eCapture, eConsole)
            .map_err(failed("default input"))?;
        let id = device.GetId().map_err(failed("endpoint ID"))?;
        let name = id.to_string().map_err(|e| e.to_string());
        CoTaskMemFree(Some(id.0.cast()));
        Ok((device, name?))
    }
}

pub(super) struct PreparedInput {
    // Fields drop in declaration order. Release all COM objects on their
    // owning thread before closing the event and balancing CoInitializeEx.
    capture: IAudioCaptureClient,
    client: IAudioClient,
    enumerator: IMMDeviceEnumerator,
    event: Event,
    _apartment: Apartment,
    endpoint: String,
    sample_rate: u32,
    channels: usize,
    zeros: Vec<f32>,
    last_packet: Option<Instant>,
}

impl PreparedInput {
    pub(super) fn open() -> Result<Self, String> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(failed("COM initialization"))?;
            let apartment = Apartment;
            let event = Event(
                CreateEventW(None, false, false, PCWSTR::null()).map_err(failed("create event"))?,
            );
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(failed("device enumerator"))?;
            let (device, endpoint) = default_input(&enumerator)?;
            let client: IAudioClient = device
                .Activate(CLSCTX_ALL, None)
                .map_err(failed("activate input"))?;
            let format = MixFormat(client.GetMixFormat().map_err(failed("mix format"))?);
            let (sample_rate, channels) = mix_layout(format.0)?;
            client
                .Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                    0,
                    0,
                    format.0,
                    None,
                )
                .map_err(failed("prepare input"))?;
            let frames = client.GetBufferSize().map_err(failed("buffer size"))?;
            if frames == 0 || frames > sample_rate {
                return Err("Unsupported WASAPI buffer size".into());
            }
            client
                .SetEventHandle(event.0)
                .map_err(failed("set event"))?;
            let capture = client.GetService().map_err(failed("capture service"))?;
            Ok(Self {
                capture,
                client,
                enumerator,
                event,
                _apartment: apartment,
                endpoint,
                sample_rate,
                channels,
                zeros: vec![0.0; frames as usize * channels],
                last_packet: None,
            })
        }
    }

    pub(super) fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    pub(super) fn channels(&self) -> usize {
        self.channels
    }

    pub(super) fn start(&mut self) -> Result<(), String> {
        if self.last_packet.is_some() {
            return Err("WASAPI session already active".into());
        }
        if default_input(&self.enumerator)?.1 != self.endpoint {
            return Err("Default microphone changed".into());
        }
        unsafe {
            if self
                .client
                .GetCurrentPadding()
                .map_err(failed("check input"))?
                != 0
            {
                return Err("Unexpected stale WASAPI input".into());
            }
            ResetEvent(self.event.0).map_err(failed("clear event"))?;
            self.client.Start().map_err(failed("start input"))?;
        }
        self.last_packet = Some(Instant::now());
        Ok(())
    }

    pub(super) fn poll(
        &mut self,
        timeout_ms: u32,
        mut callback: impl FnMut(&[f32]),
    ) -> Result<(), String> {
        let Some(last) = self.last_packet.as_mut() else {
            return Err("WASAPI session is inactive".into());
        };
        let wait = unsafe { WaitForSingleObject(self.event.0, timeout_ms.min(50)) };
        if wait != WAIT_OBJECT_0 && wait != WAIT_TIMEOUT {
            return Err(format!(
                "WASAPI event wait failed: {}",
                std::io::Error::last_os_error()
            ));
        }
        // Check the packet count even after a timeout so removal and device
        // invalidation are reported when the driver stops signaling the event.
        // Bound each pass so the command thread gets to service Stop.
        for _ in 0..32 {
            let pending =
                unsafe { self.capture.GetNextPacketSize() }.map_err(failed("packet size"))?;
            if pending == 0 {
                break;
            }
            let mut data = ptr::null_mut();
            let mut frames = 0;
            let mut flags = 0;
            unsafe {
                self.capture
                    .GetBuffer(&mut data, &mut frames, &mut flags, None, None)
            }
            .map_err(failed("acquire input"))?;
            if frames == 0 {
                break; // AUDCLNT_S_BUFFER_EMPTY
            }
            let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
            let result =
                unsafe { packet(data, frames as usize * self.channels, silent, &self.zeros) }
                    .map(&mut callback);
            unsafe { self.capture.ReleaseBuffer(frames) }.map_err(failed("release input"))?;
            result?;
            *last = Instant::now();
        }
        if last.elapsed() > Duration::from_secs(2) {
            return Err("WASAPI stopped delivering microphone packets".into());
        }
        Ok(())
    }

    pub(super) fn stop(&mut self) -> Result<(), String> {
        if self.last_packet.is_some() {
            unsafe {
                self.client.Stop().map_err(failed("stop input"))?;
                self.client
                    .Reset()
                    .map_err(failed("discard pending input"))?;
            }
            self.last_packet = None;
        }
        Ok(())
    }
}

impl Drop for PreparedInput {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

#[cfg(test)]
mod tests;
