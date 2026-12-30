mod actions;
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
mod apple_intelligence;
mod audio_feedback;
pub mod audio_toolkit;
mod catalog;
pub mod embedded_assets;
mod clipboard;
mod commands;
mod diagnostics;
mod focus_target;
mod helpers;
mod input;
mod llm_client;
mod long_form_gigaam;
mod gigaam_predecode;
mod managers;
mod memory;
mod overlay;
// Windows 3.0.3 delayed-render transactions are withdrawn: they could retain
// transcripts over DontModify and overlap subsequent insertions. Keep the
// experimental implementation available to isolated tests, never production.
#[cfg(any(target_os = "macos", test))]
mod paste_tx;
pub mod portable;
mod runtime;
pub mod runtime_check;
mod secrets;
mod secure_input;
mod settings;
pub mod shell;
mod shortcut;
mod signal_handle;
mod status;
mod text_output;
pub mod storage;
mod transcription_coordinator;
mod tray;

mod utils;

use managers::{
    audio::AudioRecordingManager, history::HistoryManager, model::ModelManager,
    transcription::TranscriptionManager,
};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
pub use transcription_coordinator::TranscriptionCoordinator;
pub static FILE_LOG_LEVEL: AtomicU8 = AtomicU8::new(log::LevelFilter::Warn as u8);
pub static WEBVIEW_LOG_STREAMING: AtomicBool = AtomicBool::new(false);
struct Initialized(Mutex<bool>);
static ENABLED: AtomicBool = AtomicBool::new(false);
static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);
pub fn is_enabled() -> bool {
    !SHUTTING_DOWN.load(std::sync::atomic::Ordering::Acquire)
        && ENABLED.load(std::sync::atomic::Ordering::Acquire)
}

/// Read only the shortcut and its gesture for the introductory demonstration.
pub fn onboarding_shortcut(app: &AppHandle) -> (String, String) {
    use tauri_plugin_store::StoreExt;
    let path = portable::store_path(settings::SETTINGS_STORE_PATH);
    let stored = if path.is_file() { app.store(path).ok().and_then(|store| store.get("settings")) } else { None };
    let defaults = settings::get_default_settings();
    let binding = stored.as_ref().and_then(|value| value.pointer("/bindings/transcribe/current_binding")).and_then(|value| value.as_str())
        .map(str::to_owned).unwrap_or_else(|| defaults.bindings["transcribe"].current_binding.clone());
    let mode = stored.as_ref().and_then(|value| value.get("shortcut_activation")).and_then(|value| value.as_str()).map(str::to_owned)
        .unwrap_or_else(|| {
            if let Some(hold) = stored.as_ref().and_then(|value| value.get("push_to_talk")).and_then(|value| value.as_bool()) {
                return if hold { "push_to_talk" } else { "toggle" }.to_owned();
            }
            serde_json::to_value(defaults.shortcut_activation).ok().and_then(|value| value.as_str().map(str::to_owned)).unwrap_or_default()
        });
    (binding, mode)
}

/// Settings can inspect disk metadata without extracting the engine, opening a mic,
/// or registering shortcuts. Reuse these managers if dictation is enabled later.
pub async fn prepare_preferences(app: AppHandle) -> Result<(), String> {
    if SHUTTING_DOWN.load(Ordering::Acquire) { return Err("Application is shutting down".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let initialized = app.state::<Initialized>();
        let _guard = initialized.0.lock().map_err(|e| e.to_string())?;
        portable::init();
        portable::prepare_storage().map_err(|e| e.to_string())?;
        if app.try_state::<Arc<ModelManager>>().is_none() {
            app.manage(Arc::new(ModelManager::new(&app).map_err(|e| e.to_string())?));
        }
        if app.try_state::<Arc<HistoryManager>>().is_none() {
            app.manage(Arc::new(HistoryManager::new(&app).map_err(|e| e.to_string())?));
        }
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn initialize(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let guard = app.state::<Initialized>();
        let mut ready = guard.0.lock().map_err(|e| e.to_string())?;
        if SHUTTING_DOWN.load(std::sync::atomic::Ordering::Acquire) {
            return Err("Application is shutting down".into());
        }
        if *ready {
            if !is_enabled() {
                commands::initialize_enigo(app.clone())?;
                commands::initialize_shortcuts(app.clone())?;
                if settings::get_settings(&app).always_on_microphone {
                    app.state::<Arc<AudioRecordingManager>>()
                        .start_microphone_stream()
                        .map_err(|e| e.to_string())?;
                }
                ENABLED.store(true, std::sync::atomic::Ordering::Release);
                shortcut::resume_all_shortcuts(&app);
            }
            return Ok(());
        }
        portable::init();
        portable::prepare_storage().map_err(|e| format!("{e:#}"))?;
        portable::extract_resources().map_err(|e| e.to_string())?;
        runtime::initialize().map_err(|e| format!("{e:#}"))?;
        let models = match app.try_state::<Arc<ModelManager>>() {
            Some(models) => models.inner().clone(),
            None => Arc::new(ModelManager::new(&app).map_err(|e| e.to_string())?),
        };
        let transcription =
            Arc::new(TranscriptionManager::new(&app, models.clone()).map_err(|e| e.to_string())?);
        let audio = Arc::new(
            AudioRecordingManager::new(&app, transcription.stream_router())
                .map_err(|e| e.to_string())?,
        );
        let history = match app.try_state::<Arc<HistoryManager>>() {
            Some(history) => history.inner().clone(),
            None => Arc::new(HistoryManager::new(&app).map_err(|e| e.to_string())?),
        };
        app.manage(Arc::clone(&audio));
        app.manage(models);
        app.manage(transcription);
        app.manage(history);
        app.manage(TranscriptionCoordinator::new(app.clone()));
        *ready = true;
        managers::transcription::init_transcribe_backend();
        managers::transcription::apply_accelerator_settings(&app);
        overlay::create_recording_overlay(&app);
        overlay::update_overlay_enabled_cache(!matches!(
            settings::get_settings(&app).overlay_style,
            settings::OverlayStyle::None
        ));
        commands::initialize_enigo(app.clone())?;
        commands::initialize_shortcuts(app.clone())?;
        *ready = true;
        ENABLED.store(true, std::sync::atomic::Ordering::Release);
        // Build the detector while dictation is idle. This does not open a device.
        // If setup fails or the first press arrives early, stream startup still
        // ensures the same recorder under its mutex and reports any error there.
        let _ = std::thread::Builder::new().name("dictation-vad".into()).spawn(move || {
            if is_enabled() {
                if let Err(error) = audio.preload_vad() {
                    log::debug!("VAD pre-load failed: {error}");
                }
            }
        });
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

pub async fn resume(app: AppHandle) -> Result<(), String> {
    initialize(app).await
}

/// Called on a worker by the host, before Tauri starts dropping managed state.
pub fn shutdown(app: &AppHandle) {
    SHUTTING_DOWN.store(true, std::sync::atomic::Ordering::Release);
    ENABLED.store(false, std::sync::atomic::Ordering::Release);
    let initialized = app.state::<Initialized>();
    let _guard = initialized.0.lock().unwrap_or_else(|e| e.into_inner());
    ENABLED.store(false, std::sync::atomic::Ordering::Release);
    storage::stop(app);
    storage::wait_for_io_to_stop(app);
    if let Some(transcription) = app.try_state::<Arc<TranscriptionManager>>() {
        transcription.stop_idle_watcher();
        // Streaming workers temporarily own the engine. Do not report cleanup
        // complete until their cancelled lease has released the model.
        while transcription.is_model_loaded() {
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
    }
}

#[tauri::command]
async fn suspend(app: AppHandle) -> Result<(), String> {
    ENABLED.store(false, std::sync::atomic::Ordering::Release);
    tauri::async_runtime::spawn_blocking(move || {
        // Initialization may still be extracting/loading native resources. Stop
        // only after its setup completes, then revoke the enabled flag again.
        let initialized = app.state::<Initialized>();
        let _guard = initialized.0.lock().unwrap_or_else(|e| e.into_inner());
        ENABLED.store(false, std::sync::atomic::Ordering::Release);
        storage::stop(&app);
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_custom_filler_words(app: AppHandle, words: Vec<String>) {
    let mut settings = settings::get_settings(&app);
    settings.custom_filler_words = if words.is_empty() { None } else { Some(words) };
    settings::write_settings(&app, settings);
}

#[tauri::command]
fn get_status(app: AppHandle) -> status::Snapshot {
    let mut status = status::snapshot();
    status.capture_constraint = status::capture_constraint(&app);
    status
}

#[tauri::command]
fn copy_result(app: AppHandle, operation_id: u64) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let text = status::text_for_copy(operation_id)?;
    app.clipboard()
        .write_text(text)
        .map_err(|e| e.to_string())?;
    if status::copied(&app, operation_id) {
        overlay::hide_recording_overlay(&app);
    }
    Ok(())
}

#[tauri::command]
fn toggle(app: AppHandle, post_process: bool) -> Result<(), String> {
    if !is_enabled() {
        return Err("Dictation has not been enabled".into());
    }
    signal_handle::send_transcription_input(
        &app,
        if post_process {
            "transcribe_with_post_process"
        } else {
            "transcribe"
        },
        "Music Island",
    );
    Ok(())
}

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("dictation")
        .setup(|app, _| {
            app.manage(Initialized(Mutex::new(false)));
            tauri_specta::Builder::<tauri::Wry>::new()
                .events(tauri_specta::collect_events![
                    managers::history::HistoryUpdatePayload,
                    managers::transcription::StreamTextEvent,
                    managers::transcription::StreamPhaseEvent,
                ])
                .mount_events(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            initialize,
            suspend,
            toggle,
            get_status,
            copy_result,
            update_custom_filler_words,
            storage::import_custom_model,
            storage::pick_custom_model,
            storage::preview_handy_import,
            storage::import_handy,
            storage::cancel_import,
            storage::clear_history,
            storage::remove_all_models,
            shortcut::change_binding,
            shortcut::reset_binding,
            shortcut::change_shortcut_activation_setting,
            shortcut::change_hold_threshold_ms_setting,
            shortcut::change_audio_feedback_setting,
            shortcut::change_audio_feedback_volume_setting,
            shortcut::change_sound_theme_setting,
            shortcut::change_translate_to_english_setting,
            shortcut::change_selected_language_setting,
            shortcut::change_overlay_position_setting,
            shortcut::change_overlay_style_setting,
            shortcut::change_debug_mode_setting,
            shortcut::change_word_correction_threshold_setting,
            shortcut::change_extra_recording_buffer_setting,
            shortcut::change_paste_delay_ms_setting,
            shortcut::change_paste_delay_after_ms_setting,
            shortcut::change_reliable_paste_setting,
            shortcut::change_paste_method_setting,
            shortcut::get_available_typing_tools,
            shortcut::change_typing_tool_setting,
            shortcut::change_external_script_path_setting,
            shortcut::change_clipboard_handling_setting,
            shortcut::change_auto_submit_setting,
            shortcut::change_auto_submit_key_setting,
            shortcut::change_post_process_enabled_setting,
            shortcut::change_experimental_enabled_setting,
            shortcut::change_post_process_base_url_setting,
            shortcut::change_post_process_api_key_setting,
            shortcut::change_post_process_model_setting,
            shortcut::set_post_process_provider,
            shortcut::fetch_post_process_models,
            shortcut::add_post_process_prompt,
            shortcut::update_post_process_prompt,
            shortcut::delete_post_process_prompt,
            shortcut::set_post_process_selected_prompt,
            shortcut::update_custom_words,
            shortcut::suspend_all_bindings,
            shortcut::resume_all_bindings,
            shortcut::change_mute_while_recording_setting,
            shortcut::change_append_trailing_space_setting,
            shortcut::change_remove_trailing_period_setting,
            shortcut::change_lazy_stream_close_setting,
            shortcut::change_vad_enabled_setting,
            shortcut::change_vad_backend_setting,
            shortcut::change_filler_word_removal_enabled_setting,
            shortcut::change_keyboard_implementation_setting,
            shortcut::get_keyboard_implementation,
            shortcut::change_transcribe_accelerator_setting,
            shortcut::change_gigaam_background_recognition,
            shortcut::change_ort_accelerator_setting,
            shortcut::change_transcribe_gpu_device,
            shortcut::get_available_accelerators,
            shortcut::handy_keys::start_handy_keys_recording,
            shortcut::handy_keys::stop_handy_keys_recording,
            secure_input::get_secure_input_status,
            secure_input::run_keyboard_diagnostic,
            commands::cancel_operation,
            commands::is_portable,
            commands::is_update_checks_locked,
            commands::get_app_dir_path,
            commands::get_app_settings,
            commands::get_default_settings,
            commands::get_log_dir_path,
            commands::set_log_level,
            commands::open_recordings_folder,
            commands::open_log_dir,
            commands::open_app_data_dir,
            commands::check_apple_intelligence_available,
            commands::initialize_enigo,
            commands::initialize_shortcuts,
            commands::models::get_available_models,
            commands::models::get_model_info,
            commands::models::download_model,
            commands::models::delete_model,
            commands::models::cancel_download,
            commands::models::set_active_model,
            commands::models::change_tinyasr_excluded_languages,
            commands::models::get_current_model,
            commands::models::get_transcription_model_status,
            commands::models::is_model_loading,
            commands::models::rescan_local_models,
            commands::audio::update_microphone_mode,
            commands::audio::get_microphone_mode,
            commands::audio::get_windows_microphone_permission_status,
            commands::audio::open_microphone_privacy_settings,
            commands::audio::get_available_microphones,
            commands::audio::set_selected_microphone,
            commands::audio::get_selected_microphone,
            commands::audio::get_available_output_devices,
            commands::audio::set_selected_output_device,
            commands::audio::get_selected_output_device,
            commands::audio::play_test_sound,
            commands::audio::check_custom_sounds,
            commands::audio::set_clamshell_microphone,
            commands::audio::get_clamshell_microphone,
            commands::audio::is_recording,
            commands::audio::get_microphone_channels,
            commands::audio::set_selected_channel,
            commands::transcription::set_model_unload_timeout,
            commands::transcription::get_model_load_status,
            commands::transcription::unload_model_manually,
            commands::history::get_history_entries,
            commands::history::get_latest_history_message,
            commands::history::copy_history_message,
            commands::history::toggle_history_entry_saved,
            commands::history::get_audio_file_path,
            commands::history::delete_history_entry,
            commands::history::retry_history_entry_transcription,
            commands::history::update_history_limit,
            commands::history::update_recording_retention_period,
            helpers::clamshell::is_laptop,
        ])
        .build()
}
