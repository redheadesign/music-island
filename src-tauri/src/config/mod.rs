use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, OnceLock, RwLock},
};

const CONFIG_FILE_NAME: &str = "config.json";
const UI_PREFS_KEY: &str = "ui";
const INTERFACE_THEME_KEY: &str = "interfaceTheme";
const GLASS_DEFAULT_MARKER: &str = "interfaceThemeGlassDefaultApplied";
const STOCK_GLASS_MARKER: &str = "islandGlassPresetRevision";
const STOCK_GLASS_REVISION: u64 = 3;
const DEFAULT_INTERFACE_THEME: &str = "glass";
const PLAYBACK_WAVE_KEY: &str = "playbackWaveEnabled";

#[derive(Deserialize)]
struct AppearanceDefaults {
    width: u8,
    scale: u8,
    ui: Map<String, Value>,
}

fn appearance_defaults() -> &'static AppearanceDefaults {
    static DEFAULTS: OnceLock<AppearanceDefaults> = OnceLock::new();
    DEFAULTS.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/shared/lib/defaultAppearance.json"))
            .expect("bundled appearance defaults")
    })
}

fn apply_stock_glass_once(ui: &mut Map<String, Value>) -> bool {
    use serde_json::json;
    let revision = ui.get(STOCK_GLASS_MARKER).and_then(Value::as_u64).unwrap_or(0);
    if revision >= STOCK_GLASS_REVISION {
        return false;
    }
    let defaults = &appearance_defaults().ui;
    if revision == 0 {
        migrate_legacy_glass(ui, defaults);
    }
    if revision < 2 && ui.get("glassMaterial") == Some(&json!({
        "transparency": 100, "frost": 20, "parallax": 100, "highlight": 42, "edge": 50
    })) {
        ui.insert("glassMaterial".into(), defaults["glassMaterial"].clone());
    }
    if let Some(surfaces) = ui.get_mut("advancedGlass").and_then(Value::as_object_mut) {
        for (generation, surface, previous) in [
            (2, "buttons", json!({ "frost": 5.5 })),
            (2, "transport", json!({ "bend": 0, "dispersion": 0, "frost": 5.7, "transparency": 82, "background": "#495259" })),
            (3, "transport", json!({ "bend": 0, "dispersion": 0, "frost": 5.7, "transparency": 82, "background": "#161616" })),
        ] {
            if revision < generation && surfaces.get(surface) == Some(&previous) {
                surfaces.insert(surface.into(), defaults["advancedGlass"][surface].clone());
            }
        }
    }
    ui.insert(STOCK_GLASS_MARKER.into(), STOCK_GLASS_REVISION.into());
    true
}

fn migrate_legacy_glass(ui: &mut Map<String, Value>, defaults: &Map<String, Value>) {
    use serde_json::json;
    if ui.get("glassMaterial") == Some(&json!({
        "transparency": 90, "frost": 86, "parallax": 91, "highlight": 40, "edge": 61
    })) {
        ui.insert("glassMaterial".into(), defaults["glassMaterial"].clone());
    }
    if ui.get("desktopLens") == Some(&json!({ "bend": 1, "dispersion": 0.47 })) {
        ui.insert("desktopLens".into(), defaults["desktopLens"].clone());
    }
    if let Some(surfaces) = ui.get_mut("advancedGlass").and_then(Value::as_object_mut) {
        // Replace a complete old factory surface. A partial or edited group
        // stays explicit, even if some of its values match the old preset.
        for (surface, old) in [
            ("body", json!({ "frost": 24 })),
            ("body", json!({ "frost": 18 })),
            ("body", json!({ "frost": 18, "transparency": 69, "background": "#14171b", "text": "#ffffff" })),
            ("buttons", json!({ "background": "#000000", "frost": 7.5, "transparency": 75 })),
            ("progressTrack", json!({
                "bend": 0.28, "dispersion": 0.08, "frost": 19.7, "transparency": 56,
                "parallax": 0, "highlight": 42, "edge": 0, "background": "#121417"
            })),
            ("progressTrack", json!({
                "bend": 0.16, "dispersion": 0.04, "frost": 16,
                "parallax": 0, "highlight": 42, "edge": 0
            })),
        ] {
            if surfaces.get(surface) == Some(&old) {
                surfaces.insert(surface.into(), defaults["advancedGlass"][surface].clone());
            }
        }
        let retired_widget = json!({ "frost": 32, "transparency": 34, "background": "#15181b" });
        for surface in ["usage", "localServers", "latestDictation", "notices"] {
            if surfaces.get(surface) == Some(&retired_widget) {
                surfaces.remove(surface);
            }
        }
    }
    if ui.get("dictationAppearance") == Some(&json!({
        "theme": "pixels", "palette": "ember", "chromatic": false,
        "materialTheme": "glass",
        "glassMaterial": { "transparency": 38, "frost": 77, "parallax": 91, "highlight": 73, "edge": 0 }
    })) {
        ui.insert("dictationAppearance".into(), defaults["dictationAppearance"].clone());
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub schema_version: u16,
    #[serde(default)]
    pub taskbar: TaskbarConfig,
    pub appearance: AppearanceConfig,
    pub layout: LayoutConfig,
    pub behavior: BehaviorConfig,
    pub modules: ModulesConfig,
    pub privacy: PrivacyConfig,
    #[serde(default)]
    pub media: MediaConfig,
    #[serde(default)]
    pub plugins: PluginsConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskbarConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_taskbar_scale")]
    pub scale: f64,
    #[serde(default)]
    pub show_like: bool,
}

impl Default for TaskbarConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            scale: default_taskbar_scale(),
            show_like: false,
        }
    }
}

fn default_taskbar_scale() -> f64 {
    1.0
}

fn sanitize_taskbar_scale(value: f64) -> f64 {
    if value.is_finite() {
        value.clamp(0.75, 1.25)
    } else {
        default_taskbar_scale()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PluginsConfig {
    #[serde(default)]
    pub enabled: Vec<String>,
    #[serde(default)]
    pub settings: HashMap<String, Value>,
}

impl PluginsConfig {
    fn ui_preferences_mut(&mut self) -> &mut Map<String, Value> {
        let ui = self.settings.entry(UI_PREFS_KEY.into()).or_insert(Value::Null);
        if !ui.is_object() {
            *ui = Value::Object(Map::new());
        }
        ui.as_object_mut().expect("UI preferences object")
    }

    fn glass_default_applied(&self) -> bool {
        self.settings
            .get(UI_PREFS_KEY)
            .and_then(|ui| ui.get(GLASS_DEFAULT_MARKER))
            .and_then(Value::as_bool)
            == Some(true)
    }

    fn apply_glass_default_once(&mut self) -> bool {
        if self.glass_default_applied() {
            return false;
        }
        let ui = self.ui_preferences_mut();
        ui.insert(INTERFACE_THEME_KEY.into(), DEFAULT_INTERFACE_THEME.into());
        ui.insert(GLASS_DEFAULT_MARKER.into(), true.into());
        true
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceConfig {
    pub theme: Theme,
    pub accent_color: String,
    pub opacity: f32,
    pub blur_strength: u8,
    pub corner_radius: u8,
    pub reduced_motion: bool,
    /// UI language. Opaque to the media protocol layer — frontend owns dictionaries.
    #[serde(default)]
    pub locale: Locale,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum Locale {
    #[default]
    Ru,
    En,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutConfig {
    pub size: WidgetSize,
    #[serde(default = "default_width_percent")]
    pub width: u8,
    pub scale: u8,
    pub density: Density,
    pub show_artwork: bool,
    pub show_title: bool,
    pub show_artist: bool,
    pub show_progress: bool,
    pub show_source: bool,
    pub show_previous_next: bool,
    pub preset: LayoutPreset,
}

fn default_width_percent() -> u8 {
    100
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BehaviorConfig {
    pub hover_delay_ms: u16,
    pub auto_collapse_ms: u16,
    pub pin_expanded: bool,
    pub always_on_top: bool,
    pub launch_at_startup: bool,
    pub hide_over_fullscreen: bool,
    pub monitor_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModulesConfig {
    pub active_module: String,
    pub enabled_modules: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacyConfig {
    pub telemetry_enabled: bool,
    pub write_detailed_logs: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaConfig {
    pub protocol: MediaProtocol,
    pub preferred_source_app_id: Option<String>,
    pub direct_yandex_consent: bool,
    #[serde(default)]
    pub direct_yandex_port: Option<u16>,
}

impl Default for MediaConfig {
    fn default() -> Self {
        Self {
            protocol: MediaProtocol::Smtc,
            preferred_source_app_id: None,
            direct_yandex_consent: false,
            direct_yandex_port: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MediaProtocol {
    Smtc,
    YandexDirect,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Theme {
    #[serde(alias = "soft-light")]
    LiquidGlassDark,
    RuFlowInspired,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WidgetSize {
    Small,
    Medium,
    Large,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Density {
    ButtonsOnly,
    Minimal,
    Balanced,
    Rich,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LayoutPreset {
    CleanControls,
    AlbumPill,
    NowPlayingRich,
    FocusMode,
}

impl AppConfig {
    fn migrate_interface_preferences(&mut self) -> bool {
        let mut changed = self.plugins.apply_glass_default_once();
        let ui = self.plugins.ui_preferences_mut();
        changed |= apply_stock_glass_once(ui);
        let old_bass = ui.remove("playbackReactiveWave");
        let old_visual = ui.remove("playbackVisual");
        changed |= old_bass.is_some() || old_visual.is_some();
        for retired in ["reducedTransparency", "interfaceScenes", "settingsColorScheme"] {
            changed |= ui.remove(retired).is_some();
        }
        if ui.get(PLAYBACK_WAVE_KEY).and_then(Value::as_bool).is_none() {
            // Existing Direct users opted into process audio separately from the connection.
            let uses_direct = matches!(self.media.protocol, MediaProtocol::YandexDirect);
            let enabled = !uses_direct || old_bass.and_then(|v| v.as_bool()) == Some(true);
            ui.insert(PLAYBACK_WAVE_KEY.into(), enabled.into());
            changed = true;
        }
        changed
    }

    #[cfg(any(windows, test))]
    fn allows_playback_bass(&self) -> bool {
        let ui = self.plugins.settings.get(UI_PREFS_KEY);
        let preference = |key: &str| ui.and_then(|ui| ui.get(key));
        matches!(self.media.protocol, MediaProtocol::YandexDirect)
            && self.media.direct_yandex_consent
            && !self.appearance.reduced_motion
            && matches!(preference(INTERFACE_THEME_KEY).and_then(Value::as_str).unwrap_or(DEFAULT_INTERFACE_THEME), "glass" | "glass-light")
            && preference(PLAYBACK_WAVE_KEY).and_then(Value::as_bool) == Some(true)
    }
}

impl Default for AppConfig {
    fn default() -> Self {
        let defaults = appearance_defaults();
        let mut plugins = PluginsConfig::default();
        plugins.apply_glass_default_once();
        let ui = plugins.ui_preferences_mut();
        ui.extend(defaults.ui.clone());
        ui.insert(STOCK_GLASS_MARKER.into(), STOCK_GLASS_REVISION.into());
        Self {
            schema_version: 2,
            taskbar: TaskbarConfig::default(),
            appearance: AppearanceConfig {
                theme: Theme::LiquidGlassDark,
                accent_color: "#F76100".to_string(),
                opacity: 0.92,
                blur_strength: 28,
                corner_radius: 30,
                reduced_motion: false,
                locale: Locale::Ru,
            },
            layout: LayoutConfig {
                size: WidgetSize::Medium,
                width: defaults.width,
                scale: defaults.scale,
                density: Density::Balanced,
                show_artwork: true,
                show_title: true,
                show_artist: true,
                show_progress: true,
                show_source: true,
                show_previous_next: true,
                preset: LayoutPreset::AlbumPill,
            },
            behavior: BehaviorConfig {
                hover_delay_ms: 320,
                auto_collapse_ms: 900,
                pin_expanded: false,
                always_on_top: true,
                launch_at_startup: false,
                hide_over_fullscreen: true,
                monitor_id: None,
            },
            modules: ModulesConfig {
                active_module: "music".to_string(),
                enabled_modules: vec!["music".to_string()],
            },
            privacy: PrivacyConfig {
                telemetry_enabled: false,
                write_detailed_logs: false,
            },
            media: MediaConfig::default(),
            plugins,
        }
    }
}

#[derive(Clone)]
pub struct ConfigState {
    config: Arc<RwLock<AppConfig>>,
    persist_ui_migration: bool,
    read_failed: Arc<std::sync::atomic::AtomicBool>,
}

impl ConfigState {
    pub fn new() -> Self {
        Self::from_read(config_path().and_then(|path| read_config_at(&path)))
    }

    fn from_read(result: anyhow::Result<AppConfig>) -> Self {
        match result {
            Ok(config) => Self::from_config(config),
            Err(error) => {
                log::warn!("Could not read Music Island settings: {error:#}");
                let state = Self::from_config(AppConfig::default());
                state.read_failed.store(true, std::sync::atomic::Ordering::Release);
                state
            }
        }
    }

    fn require_loaded(&self) -> anyhow::Result<()> {
        anyhow::ensure!(!self.read_failed.load(std::sync::atomic::Ordering::Acquire), "Could not read the existing settings file");
        Ok(())
    }

    pub fn read_or_retry(&self) -> anyhow::Result<(AppConfig, bool)> {
        if self.require_loaded().is_ok() { return Ok((self.load()?, false)); }
        self.retry_at(&config_path()?)
    }

    fn retry_at(&self, path: &Path) -> anyhow::Result<(AppConfig, bool)> {
        let mut current = self.config.write().map_err(|_| anyhow::anyhow!("config lock poisoned"))?;
        let needs_recovery = self.require_loaded().is_err();
        if needs_recovery {
            let mut recovered = read_config_at(path)?;
            if recovered.migrate_interface_preferences() {
                if let Err(error) = handy_core::embedded_assets::atomic_write(path, &serde_json::to_vec_pretty(&recovered)?) {
                    log::warn!("Could not persist interface preferences after recovering settings: {error}");
                }
            }
            *current = recovered;
            self.read_failed.store(false, std::sync::atomic::Ordering::Release);
        }
        Ok((current.clone(), needs_recovery))
    }

    fn from_config(mut config: AppConfig) -> Self {
        let persist_ui_migration = config.migrate_interface_preferences();
        Self {
            config: Arc::new(RwLock::new(config)),
            persist_ui_migration,
            read_failed: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        }
    }

    /// Write only after the application has passed the single-instance check.
    pub fn persist_startup_migration(&self) -> anyhow::Result<()> {
        self.persist_startup_migration_to(&config_path()?)
    }

    fn persist_startup_migration_to(&self, path: &Path) -> anyhow::Result<()> {
        self.require_loaded()?;
        if self.persist_ui_migration {
            let current = self.config.read().map_err(|_| anyhow::anyhow!("config lock poisoned"))?;
            handy_core::embedded_assets::atomic_write(path, &serde_json::to_vec_pretty(&*current)?)?;
        }
        Ok(())
    }

    pub fn load(&self) -> anyhow::Result<AppConfig> {
        self.require_loaded()?;
        let config = self.config.read().map_err(|_| anyhow::anyhow!("config lock poisoned"))?.clone();
        Ok(config)
    }

    pub fn taskbar_enabled(&self) -> bool {
        self.config
            .read()
            .expect("config lock poisoned")
            .taskbar
            .enabled
    }

    #[cfg(windows)]
    pub(crate) fn playback_bass_enabled(&self) -> bool {
        self.config.read().is_ok_and(|config| config.allows_playback_bass())
    }

    pub fn save(&self, config: AppConfig) -> anyhow::Result<AppConfig> {
        self.save_to(config, &config_path()?)
    }

    pub fn save_edits(&self, base: &AppConfig, edited: AppConfig) -> anyhow::Result<AppConfig> {
        self.write_to(edited, Some(base), &config_path()?)
    }

    pub fn update_media(&self, update: impl FnOnce(&mut MediaConfig)) -> anyhow::Result<AppConfig> {
        self.update_media_to(update, &config_path()?)
    }

    fn update_media_to(&self, update: impl FnOnce(&mut MediaConfig), path: &Path) -> anyhow::Result<AppConfig> {
        let mut current = self.config.write().map_err(|_| anyhow::anyhow!("config lock poisoned"))?;
        self.require_loaded()?;
        let mut next = current.clone();
        update(&mut next.media);
        handy_core::embedded_assets::atomic_write(path, &serde_json::to_vec_pretty(&next)?)?;
        *current = next.clone();
        Ok(next)
    }

    fn save_to(&self, config: AppConfig, path: &Path) -> anyhow::Result<AppConfig> {
        self.write_to(config, None, path)
    }

    fn write_to(&self, config: AppConfig, base: Option<&AppConfig>, path: &Path) -> anyhow::Result<AppConfig> {
        let mut current = self.config.write().map_err(|_| anyhow::anyhow!("config lock poisoned"))?;
        self.require_loaded()?;
        let mut normalized = match base {
            Some(base) => merge_edits(base, &config, &current)?,
            None => config,
        };
        // Keep the user's audio choice if a stale webview omits the new field.
        if normalized.plugins.ui_preferences_mut().get(PLAYBACK_WAVE_KEY).and_then(Value::as_bool).is_none() {
            if let Some(wave) = current.plugins.settings.get(UI_PREFS_KEY).and_then(|ui| ui.get(PLAYBACK_WAVE_KEY)) {
                normalized.plugins.ui_preferences_mut().insert(PLAYBACK_WAVE_KEY.into(), wave.clone());
            }
        }
        normalized.schema_version = 2;
        normalized.layout.width = normalized.layout.width.clamp(80, 125);
        normalized.layout.scale = normalized.layout.scale.clamp(70, 120);
        normalized.taskbar.scale = sanitize_taskbar_scale(normalized.taskbar.scale);
        // Migration markers belong to native storage. A stale webview may omit
        // them when switching themes or intentionally restoring an old value.
        if current.plugins.glass_default_applied() {
            normalized.plugins.ui_preferences_mut().insert(GLASS_DEFAULT_MARKER.into(), true.into());
        }
        if let Some(revision) = current.plugins.settings.get(UI_PREFS_KEY).and_then(|ui| ui.get(STOCK_GLASS_MARKER)) {
            normalized.plugins.ui_preferences_mut().insert(STOCK_GLASS_MARKER.into(), revision.clone());
        }
        normalized.migrate_interface_preferences();
        handy_core::embedded_assets::atomic_write(path, &serde_json::to_vec_pretty(&normalized)?)?;
        *current = normalized.clone();
        Ok(normalized)
    }
}

/// Apply just the edited fields of a webview snapshot to the current config.
pub fn merge_edits(base: &AppConfig, edited: &AppConfig, current: &AppConfig) -> anyhow::Result<AppConfig> {
    fn merge(base: &Value, edited: &Value, current: &mut Value) {
        if base == edited { return; }
        if let (Some(before), Some(after), Some(target)) = (base.as_object(), edited.as_object(), current.as_object_mut()) {
            for key in before.keys().filter(|key| !after.contains_key(*key)) {
                target.remove(key);
            }
            for (key, value) in after {
                match before.get(key) {
                    Some(old) if old == value => {}
                    Some(old) => merge(old, value, target.entry(key.clone()).or_insert(Value::Null)),
                    None => { target.insert(key.clone(), value.clone()); }
                }
            }
        } else {
            *current = edited.clone();
        }
    }

    let mut value = serde_json::to_value(current)?;
    merge(&serde_json::to_value(base)?, &serde_json::to_value(edited)?, &mut value);
    let mut next: AppConfig = serde_json::from_value(value)?;
    // Provider, consent and port describe one connection.
    next.media = if base.media == edited.media { current.media.clone() } else { edited.media.clone() };
    Ok(next)
}

pub fn config_path() -> anyhow::Result<PathBuf> {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    Ok(base.join("Music Island").join(CONFIG_FILE_NAME))
}

fn read_config_at(path: &Path) -> anyhow::Result<AppConfig> {
    let contents = match fs::read_to_string(path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(AppConfig::default()),
        Err(error) => return Err(error.into()),
    };
    let mut config: AppConfig = serde_json::from_str(&contents)?;
    config.schema_version = 2;
    if config.behavior.hover_delay_ms <= 70 {
        config.behavior.hover_delay_ms = 320;
    }
    config.taskbar.scale = sanitize_taskbar_scale(config.taskbar.scale);
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn previous_glass_preset_config() -> AppConfig {
        let mut config = AppConfig::default();
        config.plugins.ui_preferences_mut().remove(STOCK_GLASS_MARKER);
        config
    }

    #[test]
    fn both_glass_tones_inherit_factory_transport_pigment_after_upgrade() {
        let factory = serde_json::json!({ "bend": 0, "dispersion": 0, "frost": 5.7, "transparency": 82, "background": "#161616" });
        for customized in [false, true] {
            let mut config = AppConfig::default();
            let ui = config.plugins.ui_preferences_mut();
            ui.insert(STOCK_GLASS_MARKER.into(), 2.into());
            ui.insert(INTERFACE_THEME_KEY.into(), "glass-light".into());
            let mut transport = factory.clone();
            if customized { transport["frost"] = 9.into(); }
            ui["advancedGlass"]["transport"] = transport.clone();
            assert!(apply_stock_glass_once(ui));
            let expected = if customized { transport } else { appearance_defaults().ui["advancedGlass"]["transport"].clone() };
            assert_eq!(ui["advancedGlass"]["transport"], expected);
            assert_eq!(ui[INTERFACE_THEME_KEY], "glass-light");
            assert!(!apply_stock_glass_once(ui));
        }
    }

    #[test]
    fn legacy_light_island_profiles_load_in_dark() {
        let theme: Theme = serde_json::from_value(serde_json::json!("soft-light")).unwrap();
        assert_eq!(serde_json::to_value(theme).unwrap(), "liquid-glass-dark");
    }

    #[test]
    fn retired_glass_controls_clear_on_an_already_migrated_profile() {
        for theme in ["classic", "glass", "glass-light"] {
            let mut config = AppConfig::default();
            let ui = config.plugins.ui_preferences_mut();
            ui.insert(INTERFACE_THEME_KEY.into(), theme.into());
            ui.insert("reducedTransparency".into(), true.into());
            ui.insert("interfaceScenes".into(), serde_json::json!({ "glass": "manta" }));
            assert!(config.migrate_interface_preferences());
            let saved = &config.plugins.settings[UI_PREFS_KEY];
            assert_eq!(saved[INTERFACE_THEME_KEY], theme);
            assert!(saved.get("reducedTransparency").is_none());
            assert!(saved.get("interfaceScenes").is_none());
            assert!(!config.migrate_interface_preferences());
        }
    }

    #[test]
    fn updates_old_factory_glass_and_keeps_custom_surface_values() {
        let mut config = previous_glass_preset_config();
        let ui = config.plugins.ui_preferences_mut();
        ui.insert("desktopLens".into(), serde_json::json!({ "bend": 1, "dispersion": 0.47 }));
        let surfaces = ui.get_mut("advancedGlass").and_then(Value::as_object_mut).unwrap();
        surfaces.insert("body".into(), serde_json::json!({
            "frost": 18, "transparency": 69, "background": "#14171b", "text": "#ffffff"
        }));
        let custom = serde_json::json!({ "background": "#000000", "frost": 9, "transparency": 75 });
        surfaces.insert("buttons".into(), custom.clone());
        assert!(config.migrate_interface_preferences());
        let saved = &config.plugins.settings[UI_PREFS_KEY];
        assert_eq!(saved["desktopLens"], appearance_defaults().ui["desktopLens"]);
        assert_eq!(saved["advancedGlass"]["body"], appearance_defaults().ui["advancedGlass"]["body"]);
        assert_eq!(saved["advancedGlass"]["buttons"], custom);
        assert!(!config.migrate_interface_preferences());
    }

    #[test]
    fn softens_only_the_previous_default_island_frost() {
        use serde_json::json;
        for (body, expected) in [
            (json!({ "frost": 24 }), json!({ "frost": 6.4 })),
            (json!({ "frost": 18 }), json!({ "frost": 6.4 })),
            (json!({ "frost": 24, "transparency": 84 }), json!({ "frost": 24, "transparency": 84 })),
            (json!({ "frost": 27 }), json!({ "frost": 27 })),
        ] {
            let mut config = previous_glass_preset_config();
            config.plugins.ui_preferences_mut().get_mut("advancedGlass").unwrap()["body"] = body;
            config.migrate_interface_preferences();
            assert_eq!(config.plugins.settings[UI_PREFS_KEY]["advancedGlass"]["body"], expected);
            assert!(!config.migrate_interface_preferences());
        }
    }

    #[test]
    fn updates_stock_glass_dials_and_inherits_track_parallax() {
        use serde_json::json;

        let mut config = previous_glass_preset_config();
        let ui = config.plugins.ui_preferences_mut();
        ui.insert("glassMaterial".into(), json!({
            "transparency": 90, "frost": 86, "parallax": 91, "highlight": 40, "edge": 61
        }));
        ui["advancedGlass"]["progressTrack"] = json!({
            "bend": 0.16, "dispersion": 0.04, "frost": 16, "parallax": 0, "highlight": 42, "edge": 0
        });
        assert!(config.migrate_interface_preferences());
        let saved = &config.plugins.settings[UI_PREFS_KEY];
        assert_eq!(saved["glassMaterial"], appearance_defaults().ui["glassMaterial"]);
        assert!(saved["advancedGlass"]["progressTrack"].get("parallax").is_none());

        let state = ConfigState::from_config(config);
        let mut edited = state.load().unwrap();
        let ui = edited.plugins.ui_preferences_mut();
        ui["glassMaterial"]["parallax"] = json!(0);
        ui["advancedGlass"]["progressTrack"]["parallax"] = json!(0);
        ui["advancedGlass"]["body"]["frost"] = json!(18);
        ui.remove(STOCK_GLASS_MARKER);
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        state.save_to(edited, &path).unwrap();
        let reopened = ConfigState::from_config(read_config_at(&path).unwrap());
        assert!(!reopened.persist_ui_migration);
        let config = reopened.load().unwrap();
        let saved = &config.plugins.settings[UI_PREFS_KEY];
        assert_eq!(saved["glassMaterial"]["parallax"], 0);
        assert_eq!(saved["advancedGlass"]["progressTrack"]["parallax"], 0);
        assert_eq!(saved["advancedGlass"]["body"]["frost"], 18);
    }

    #[test]
    fn glass_v2_updates_only_unmodified_v1_surfaces() {
        use serde_json::json;
        let defaults = &appearance_defaults().ui;
        let mut config = AppConfig::default();
        let ui = config.plugins.ui_preferences_mut();
        ui.insert(STOCK_GLASS_MARKER.into(), 1.into());
        ui.insert(INTERFACE_THEME_KEY.into(), "classic".into());
        ui.insert("desktopGlassMode".into(), "system".into());
        ui.insert("glassMaterial".into(), json!({
            "transparency": 100, "frost": 20, "parallax": 100, "highlight": 42, "edge": 50
        }));
        ui["advancedGlass"]["body"] = json!({ "frost": 6.4 });
        ui["advancedGlass"]["buttons"] = json!({ "frost": 5.5 });
        ui["advancedGlass"]["transport"] = json!({
            "bend": 0, "dispersion": 0, "frost": 5.7, "transparency": 82, "background": "#495259"
        });
        assert!(config.migrate_interface_preferences());
        let ui = config.plugins.ui_preferences_mut();
        assert_eq!(ui["glassMaterial"], defaults["glassMaterial"]);
        assert_eq!(ui["advancedGlass"]["body"], defaults["advancedGlass"]["body"]);
        assert_eq!(ui["advancedGlass"]["buttons"], defaults["advancedGlass"]["buttons"]);
        assert_eq!(ui["advancedGlass"]["transport"], defaults["advancedGlass"]["transport"]);
        assert_eq!(ui["desktopGlassMode"], "system");
        assert_eq!(ui[INTERFACE_THEME_KEY], "classic");

        ui.insert(STOCK_GLASS_MARKER.into(), 1.into());
        ui["glassMaterial"]["frost"] = json!(0);
        ui["advancedGlass"]["body"] = json!({ "frost": 24 });
        ui["advancedGlass"]["buttons"] = json!({ "frost": 5.6 });
        ui["advancedGlass"]["transport"]["background"] = json!("#ffcc99");
        assert!(config.migrate_interface_preferences());
        let saved = &config.plugins.settings[UI_PREFS_KEY];
        assert_eq!(saved["glassMaterial"]["frost"], 0);
        assert_eq!(saved["advancedGlass"]["body"], json!({ "frost": 24 }));
        assert_eq!(saved["advancedGlass"]["buttons"], json!({ "frost": 5.6 }));
        assert_eq!(saved["advancedGlass"]["transport"]["background"], "#ffcc99");
        assert!(!config.migrate_interface_preferences());
    }

    #[test]
    fn removes_retired_factory_widget_paint_and_keeps_edited_settings() {
        use serde_json::json;

        let mut config = previous_glass_preset_config();
        let ui = config.plugins.ui_preferences_mut();
        let surfaces = ui.get_mut("advancedGlass").and_then(Value::as_object_mut).unwrap();
        let retired = json!({ "frost": 32, "transparency": 34, "background": "#15181b" });
        for surface in ["usage", "localServers", "latestDictation", "notices"] {
            surfaces.insert(surface.into(), retired.clone());
        }
        let custom = json!({ "frost": 32, "transparency": 35, "background": "#15181b" });
        surfaces.insert("notices".into(), custom.clone());
        ui.insert("dictationAppearance".into(), json!({
            "theme": "pixels", "palette": "ember", "chromatic": false,
            "materialTheme": "glass",
            "glassMaterial": { "transparency": 38, "frost": 77, "parallax": 91, "highlight": 73, "edge": 0 }
        }));

        assert!(config.migrate_interface_preferences());
        let saved = &config.plugins.settings[UI_PREFS_KEY];
        for surface in ["usage", "localServers", "latestDictation"] {
            assert!(saved["advancedGlass"].get(surface).is_none());
        }
        assert_eq!(saved["advancedGlass"]["notices"], custom);
        assert_eq!(saved["dictationAppearance"], appearance_defaults().ui["dictationAppearance"]);
        assert!(!config.migrate_interface_preferences());
    }

    #[test]
    fn migrating_playback_preserves_process_audio_consent() {
        for (protocol, old_bass, expected) in [
            (MediaProtocol::Smtc, None, true),
            (MediaProtocol::YandexDirect, None, false),
            (MediaProtocol::YandexDirect, Some(false), false),
            (MediaProtocol::YandexDirect, Some(true), true),
        ] {
            let mut config = AppConfig::default();
            let direct = matches!(protocol, MediaProtocol::YandexDirect);
            config.media.protocol = protocol;
            config.media.direct_yandex_consent = direct;
            let ui = config.plugins.ui_preferences_mut();
            ui.remove(PLAYBACK_WAVE_KEY);
            ui.insert("playbackVisual".into(), "flow".into());
            if let Some(bass) = old_bass { ui.insert("playbackReactiveWave".into(), Value::Bool(bass)); }
            assert!(config.migrate_interface_preferences());
            assert_eq!(config.plugins.settings[UI_PREFS_KEY][PLAYBACK_WAVE_KEY], expected);
            assert_eq!(config.allows_playback_bass(), direct && expected);
            assert!(!config.migrate_interface_preferences());
            config.plugins.ui_preferences_mut().insert(INTERFACE_THEME_KEY.into(), "glass-light".into());
            assert_eq!(config.allows_playback_bass(), direct && expected);
            config.media.direct_yandex_consent = false;
            assert!(!config.allows_playback_bass());
        }
    }

    #[test]
    fn settings_edits_preserve_concurrent_provider_and_plugin_changes() {
        let base = AppConfig::default();
        let mut edited = base.clone();
        edited.appearance.locale = Locale::En;
        edited.plugins.ui_preferences_mut().insert(PLAYBACK_WAVE_KEY.into(), false.into());
        let mut current = base.clone();
        current.media.protocol = MediaProtocol::YandexDirect;
        current.media.direct_yandex_consent = true;
        current.plugins.ui_preferences_mut().insert("usageWidgetCompact".into(), true.into());
        let merged = merge_edits(&base, &edited, &current).unwrap();
        assert_eq!(merged.appearance.locale, Locale::En);
        assert_eq!(merged.media, current.media);
        assert_eq!(merged.plugins.settings[UI_PREFS_KEY]["usageWidgetCompact"], true);
        assert_eq!(merged.plugins.settings[UI_PREFS_KEY][PLAYBACK_WAVE_KEY], false);
    }

    #[test]
    fn unreadable_profile_is_protected_until_a_successful_reread() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(CONFIG_FILE_NAME);
        fs::write(&path, "{broken").unwrap();
        let state = ConfigState::from_read(read_config_at(&path));
        assert!(state.load().is_err());
        assert!(state.persist_startup_migration_to(&path).is_err());
        assert!(state.save_to(AppConfig::default(), &path).is_err());
        assert!(state.update_media_to(|_| {}, &path).is_err());
        assert!(state.retry_at(&path).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{broken");
        let mut repaired = AppConfig::default();
        repaired.behavior.hover_delay_ms = 678;
        repaired.plugins.ui_preferences_mut().remove(GLASS_DEFAULT_MARKER);
        fs::write(&path, serde_json::to_vec(&repaired).unwrap()).unwrap();
        assert_eq!(state.retry_at(&path).unwrap().0.behavior.hover_delay_ms, 678);
        assert_eq!(state.load().unwrap().behavior.hover_delay_ms, 678);
        assert!(read_config_at(&path).unwrap().plugins.glass_default_applied());
        assert!(!state.retry_at(&path).unwrap().1);
    }

    #[test]
    fn glass_is_the_default_for_a_fresh_profile() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(CONFIG_FILE_NAME);
        let state = ConfigState::from_config(AppConfig::default());
        let config = state.load().unwrap();
        assert_eq!(config.plugins.settings[UI_PREFS_KEY][INTERFACE_THEME_KEY], "glass");
        assert!(config.plugins.glass_default_applied());
        state.persist_startup_migration_to(&path).unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn existing_classic_profile_migrates_once_and_keeps_a_later_classic_choice() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(CONFIG_FILE_NAME);
        let mut legacy = AppConfig::default();
        legacy.plugins.settings.insert(UI_PREFS_KEY.into(), serde_json::json!({
            "interfaceTheme": "classic",
            "interfaceScenes": { "glass": "manta" },
            "interfacePalette": "ocean",
            "settingsColorScheme": "light",
            "reducedTransparency": true,
        }));
        legacy.behavior.hover_delay_ms = 620;
        fs::write(&path, serde_json::to_vec(&legacy).unwrap()).unwrap();
        let read_disk = || serde_json::from_slice::<AppConfig>(&fs::read(&path).unwrap()).unwrap();
        let state = ConfigState::from_config(read_disk());
        assert_eq!(state.load().unwrap().plugins.settings[UI_PREFS_KEY][INTERFACE_THEME_KEY], "glass");
        assert_eq!(read_disk().plugins.settings[UI_PREFS_KEY][INTERFACE_THEME_KEY], "classic");

        state.persist_startup_migration_to(&path).unwrap();
        let mut migrated = read_disk();
        let ui = &migrated.plugins.settings[UI_PREFS_KEY];
        assert!(migrated.plugins.glass_default_applied());
        assert_eq!(ui[INTERFACE_THEME_KEY], "glass");
        assert!(ui.get("interfaceScenes").is_none());
        assert_eq!(ui["interfacePalette"], "ocean");
        assert!(ui.get("settingsColorScheme").is_none());
        assert!(ui.get("reducedTransparency").is_none());
        assert_eq!(migrated.behavior.hover_delay_ms, 620);

        let submitted = migrated.plugins.ui_preferences_mut();
        submitted.insert(INTERFACE_THEME_KEY.into(), "classic".into());
        submitted.remove(GLASS_DEFAULT_MARKER);
        state.save_to(migrated, &path).unwrap();
        let reopened = ConfigState::from_config(read_disk());
        assert_eq!(reopened.load().unwrap().plugins.settings[UI_PREFS_KEY][INTERFACE_THEME_KEY], "classic");
        assert!(!reopened.persist_ui_migration);
    }

    #[test]
    fn native_media_update_preserves_current_non_media_settings() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        let state = ConfigState::from_config(AppConfig::default());
        let mut current = state.load().unwrap();
        current.behavior.hover_delay_ms = 777;
        state.save_to(current, &path).unwrap();
        let saved = state.update_media_to(|media| {
            media.protocol = MediaProtocol::YandexDirect;
            media.direct_yandex_consent = true;
            media.direct_yandex_port = Some(49200);
        }, &path).unwrap();
        assert_eq!(saved.behavior.hover_delay_ms, 777);
        let disk: AppConfig = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(disk.media.direct_yandex_port, Some(49200));
        state.update_media_to(|media| {
            media.protocol = MediaProtocol::Smtc;
            media.direct_yandex_consent = false;
            media.direct_yandex_port = None;
        }, &path).unwrap();
        assert_eq!(state.load().unwrap().behavior.hover_delay_ms, 777);
        assert!(!state.load().unwrap().media.direct_yandex_consent);
    }

    #[test]
    fn overlapping_saves_keep_disk_and_memory_in_agreement() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        let state = ConfigState::from_config(AppConfig::default());
        std::thread::scope(|scope| {
            for width in 80..100 {
                let state = &state;
                let path = &path;
                scope.spawn(move || {
                    let mut next = AppConfig::default(); next.layout.width = width;
                    state.save_to(next, path).unwrap();
                });
            }
        });
        let disk: AppConfig = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(disk.layout.width, state.load().unwrap().layout.width);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn failed_save_preserves_the_current_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let state = ConfigState::from_config(AppConfig::default());
        let mut next = state.load().unwrap(); next.layout.width = 125;
        assert!(state.save_to(next, dir.path()).is_err());
        assert_eq!(state.load().unwrap().layout.width, AppConfig::default().layout.width);
    }

    #[test]
    fn older_configs_keep_the_taskbar_player_off() {
        let mut legacy = serde_json::to_value(AppConfig::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("taskbar");
        let loaded: AppConfig = serde_json::from_value(legacy).unwrap();
        assert!(!loaded.taskbar.enabled);
        assert_eq!(loaded.taskbar.scale, 1.0);
        assert!(!loaded.taskbar.show_like);
        assert_eq!(loaded.media.protocol, MediaProtocol::Smtc);
    }

    #[test]
    fn taskbar_preference_round_trips_without_changing_media_consent() {
        let mut config = AppConfig::default();
        config.taskbar.enabled = true;
        config.taskbar.scale = 1.25;
        config.taskbar.show_like = true;
        config.media.protocol = MediaProtocol::YandexDirect;
        config.media.direct_yandex_consent = true;
        let loaded: AppConfig =
            serde_json::from_str(&serde_json::to_string(&config).unwrap()).unwrap();
        assert!(loaded.taskbar.enabled);
        assert_eq!(loaded.taskbar.scale, 1.25);
        assert!(loaded.taskbar.show_like);
        assert_eq!(loaded.media.protocol, MediaProtocol::YandexDirect);
        assert!(loaded.media.direct_yandex_consent);
    }

    #[test]
    fn taskbar_scale_is_bounded_and_non_finite_values_use_the_default() {
        assert_eq!(sanitize_taskbar_scale(0.5), 0.75);
        assert_eq!(sanitize_taskbar_scale(1.1), 1.1);
        assert_eq!(sanitize_taskbar_scale(1.5), 1.25);
        assert_eq!(sanitize_taskbar_scale(f64::NAN), 1.0);
        assert_eq!(sanitize_taskbar_scale(f64::INFINITY), 1.0);
    }
}
