use crate::settings::SoundTheme;
use crate::settings::{self, AppSettings};
use cpal::traits::{DeviceTrait, HostTrait};
use log::{error, warn};
use rodio::OutputStreamBuilder;
use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};
use tauri::AppHandle;

pub enum SoundType {
    Start,
    Stop,
}

fn resolve_sound_path(
    app: &AppHandle,
    settings: &AppSettings,
    sound_type: SoundType,
) -> Option<PathBuf> {
    let sound_file = get_sound_path(settings, sound_type);
    let base_dir = get_sound_base_dir(settings);
    match base_dir {
        tauri::path::BaseDirectory::AppData => {
            crate::portable::resolve_app_data(app, &sound_file).ok()
        }
        _ => Some(crate::portable::resources().join(&sound_file)),
    }
}

fn get_sound_path(settings: &AppSettings, sound_type: SoundType) -> String {
    match (settings.sound_theme, sound_type) {
        (SoundTheme::Custom, SoundType::Start) => "custom_start.wav".to_string(),
        (SoundTheme::Custom, SoundType::Stop) => "custom_stop.wav".to_string(),
        (_, SoundType::Start) => settings.sound_theme.to_start_path(),
        (_, SoundType::Stop) => settings.sound_theme.to_stop_path(),
    }
}

fn get_sound_base_dir(settings: &AppSettings) -> tauri::path::BaseDirectory {
    match settings.sound_theme {
        SoundTheme::Custom => tauri::path::BaseDirectory::AppData,
        _ => tauri::path::BaseDirectory::Resource,
    }
}

#[cfg(windows)]
mod output;

/// Open the selected WASAPI endpoint in the background without starting it.
pub fn preload(app: &AppHandle) {
    if crate::is_enabled() {
        preload_with_settings(&settings::get_settings(app));
    }
}

pub fn preload_with_settings(settings: &AppSettings) {
    #[cfg(windows)]
    if settings.audio_feedback {
        output::preload(settings.selected_output_device.clone(), settings.fast_microphone_start);
    }
}

pub fn shutdown() {
    #[cfg(windows)]
    output::shutdown();
}

pub fn play_feedback_sound(app: &AppHandle, sound_type: SoundType) {
    let operation = crate::status::snapshot().operation_id;
    let app = app.clone();
    thread::spawn(move || {
        play_feedback_sound_blocking(&app, sound_type, || {
            crate::status::snapshot().operation_id == operation
        });
    });
}

/// Preserve mute-after-cue ordering while reporting the time to enqueue audio,
/// excluding the duration of the sound itself.
pub fn play_feedback_sound_blocking(
    app: &AppHandle,
    sound_type: SoundType,
    current: impl Fn() -> bool,
) -> Option<Duration> {
    let started = Instant::now();
    let settings = settings::get_settings(app);
    if !settings.audio_feedback || !crate::is_enabled() || !current() {
        return None;
    }
    let path = resolve_sound_path(app, &settings, sound_type)?;
    let selected = settings.selected_output_device.as_deref();
    // Opening a cold endpoint can outlive a short key press. Check the
    // recording generation again immediately before enqueuing the sound.
    let volume = || {
        let latest = settings::get_settings(app);
        (latest.audio_feedback
            && latest.selected_output_device == settings.selected_output_device
            && latest.sound_theme == settings.sound_theme
            && crate::is_enabled()
            && current())
        .then_some(latest.audio_feedback_volume)
    };
    match play_audio_file(&path, selected, started, volume, true) {
        Ok(delay) => delay,
        Err(e) => {
            error!("Failed to play sound '{}': {}", path.display(), e);
            None
        }
    }
}

pub fn play_test_sound(app: &AppHandle, sound_type: SoundType) {
    let settings = settings::get_settings(app);
    if let Some(path) = resolve_sound_path(app, &settings, sound_type) {
        if let Err(e) = play_audio_file(
            &path,
            settings.selected_output_device.as_deref(),
            Instant::now(),
            || Some(settings.audio_feedback_volume),
            false,
        ) {
            error!("Failed to play sound '{}': {}", path.display(), e);
        }
    }
}

fn resolve_output(selected: Option<&str>) -> anyhow::Result<cpal::Device> {
    let host = crate::audio_toolkit::get_cpal_host();
    if let Some(name) = selected.filter(|name| !name.eq_ignore_ascii_case("default")) {
        for device in host.output_devices()? {
            if device.name().is_ok_and(|candidate| candidate == name) {
                return Ok(device);
            }
        }
        warn!("Device '{name}' not found, using default device");
    }
    host.default_output_device()
        .ok_or_else(|| anyhow::anyhow!("No output device"))
}

fn play_audio_file(
    path: &Path,
    selected: Option<&str>,
    started: Instant,
    volume: impl FnOnce() -> Option<f32>,
    reuse: bool,
) -> Result<Option<Duration>, Box<dyn std::error::Error>> {
    let decoder = rodio::Decoder::new(BufReader::new(File::open(path)?))?;
    #[cfg(windows)]
    if reuse {
        use std::sync::mpsc::RecvTimeoutError;
        match output::acquire(selected.map(str::to_owned)) {
            Ok(lease) => {
                return Ok(play_cue(&lease.mixer, decoder, started, volume, || {
                    lease.failed()
                }));
            }
            Err(RecvTimeoutError::Disconnected) if crate::is_enabled() => {}
            Err(_) => return Ok(None),
        }
    }
    // Preserve independent previews, unsupported formats and non-Windows output.
    let stream = OutputStreamBuilder::from_device(resolve_output(selected)?)?.open_stream()?;
    Ok(play_cue(stream.mixer(), decoder, started, volume, || false))
}

fn play_cue(
    mixer: &rodio::mixer::Mixer,
    source: impl rodio::Source<Item = f32> + Send + 'static,
    started: Instant,
    volume: impl FnOnce() -> Option<f32>,
    failed: impl Fn() -> bool,
) -> Option<Duration> {
    let gain = volume()?;
    if failed() {
        return None;
    }
    // Populate the queue before exposing it to a running output callback.
    // An empty live rodio queue inserts a short silence when polled.
    let (sink, queue) = rodio::Sink::new();
    sink.set_volume(gain);
    sink.append(source);
    mixer.add(queue);
    let queued = started.elapsed();
    // sleep_until_end can block forever on device removal. Permit long custom
    // cues as long as the stream continues to consume samples.
    let mut last_position = sink.get_pos();
    let mut progress = Instant::now();
    while !sink.empty() && !failed() {
        thread::sleep(Duration::from_millis(5));
        let position = sink.get_pos();
        if position != last_position {
            last_position = position;
            progress = Instant::now();
        } else if progress.elapsed() > Duration::from_secs(3) {
            warn!("Timed out waiting for dictation cue playback");
            break;
        }
    }
    Some(queued)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distinct_start_and_stop_cues_follow_the_current_theme() {
        let mut settings = AppSettings::default();
        for (theme, prefix) in [
            (SoundTheme::Marimba, "resources/marimba"),
            (SoundTheme::Pop, "resources/pop"),
            (SoundTheme::Custom, "custom"),
        ] {
            settings.sound_theme = theme;
            assert_eq!(
                get_sound_path(&settings, SoundType::Start),
                format!("{prefix}_start.wav")
            );
            assert_eq!(
                get_sound_path(&settings, SoundType::Stop),
                format!("{prefix}_stop.wav")
            );
        }
    }

    #[test]
    fn a_cancelled_or_failed_output_does_not_enqueue_a_late_start() {
        for (volume, failed) in [(None, false), (Some(0.5), true)] {
            let (mixer, mut samples) = rodio::mixer::mixer(1, 48_000);
            let cue = rodio::buffer::SamplesBuffer::new(1, 48_000, vec![1.0; 128]);
            let queued = play_cue(&mixer, cue, Instant::now(), || volume, || failed);
            assert!(queued.is_none());
            assert!(samples.next().is_none());
        }
    }

    #[test]
    fn queue_cue_with_configured_gain_and_wait_for_playback_before_mute() {
        let (mixer, mut samples) = rodio::mixer::mixer(1, 48_000);
        let cue = rodio::buffer::SamplesBuffer::new(1, 48_000, vec![1.0; 4_800]);
        let handle =
            thread::spawn(move || play_cue(&mixer, cue, Instant::now(), || Some(0.25), || false));
        let started = Instant::now();
        while samples.next().unwrap_or_default() <= 0.0 {
            assert!(started.elapsed() < Duration::from_secs(2));
            thread::yield_now();
        }
        let peak = samples.by_ref().take(500).fold(0.0_f32, f32::max);
        assert!((peak - 0.25).abs() < 0.001);
        assert!(!handle.is_finished());
        // Consume through the end of the source without an audio device.
        for _ in 0..8_000 {
            let _ = samples.next();
        }
        assert!(handle.join().unwrap().is_some());
    }
}
