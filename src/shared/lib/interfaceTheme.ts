type ThemeRole = `--${'surface' | 'fg' | 'control' | 'font' | 'space' | 'radius' | 'text' | 'leading' | 'weight' | 'shadow' | 'status' | 'focus' | 'hit' | 'motion' | 'glass' | 'island'}-${string}`
export type ThemeRoles = Partial<Record<ThemeRole, string>>

export type ThemeDefinition = {
  label: { ru: string; en: string }
  material: 'classic' | 'glass'
  roles?: ThemeRoles
  playbackWave?: boolean
}

export const DEFAULT_ISLAND_PLATE_TINT = '#000000'

export const INTERFACE_THEMES = {
  classic: { label: { ru: 'Классическая', en: 'Classic' }, material: 'classic' },
  glass: {
    label: { ru: 'Стекло', en: 'Glass' },
    material: 'glass',
    roles: {
      '--font-sans': '"Segoe UI Variable Text", "Segoe UI", ui-sans-serif, system-ui, sans-serif',
      '--radius-unit': '6px',
      '--island-button-fill': 'rgb(8 8 8 / .28)',
      '--island-button-pigment': '#080808',
      '--island-button-pigment-weight': '28%',
      '--island-track-pigment-weight': '38%',
      '--island-plate-clear-limit': '.61',
      '--island-opaque-control': '#424241',
      '--island-opaque-control-hover': '#555553',
      '--island-opaque-control-pressed': '#2d2d2c',
      '--island-transport-pigment': '#161616',
      '--island-track-pigment': '#0c0f14',
      '--island-reading-pigment': '0 0 0',
      '--island-progress-white': '0%',
      '--island-navigation-hover': 'white',
      '--island-selected-ink': 'var(--accent)',
      '--island-floating-fill': 'var(--island-plate-fill)',
      '--island-track-fill': 'rgb(12 15 20 / .38)',
      '--island-catalog-fill': 'rgb(var(--glass-ink) / .045)',
      '--island-plate-tint': DEFAULT_ISLAND_PLATE_TINT,
      '--island-widget-ink': '#fff',
      '--island-widget-secondary': '#fbfbfb',
      '--island-widget-radius': 'var(--glass-panel-radius)',
      '--island-capsule-radius': 'var(--radius-pill)',
    },
    playbackWave: true,
  },
  'glass-light': {
    label: { ru: 'Светлое стекло', en: 'Light Glass' },
    material: 'glass',
    playbackWave: true,
    roles: {
      '--glass-canvas': '#eeeeef',
      '--glass-tint': '#ffffff',
      '--glass-opaque-tint': '#e9e9eb',
      '--glass-island-opaque': '#e9e9eb',
      '--glass-island-fill': 'rgb(255 255 255 / calc(1 - var(--island-plate-transmission)))',
      '--glass-reading-secondary': '#27272a',
      '--fg-primary': '#151517',
      '--fg-secondary': '#29292c',
      '--fg-muted': '#39393c',
      '--fg-on-solid': '#ffffff',
      '--focus-ring': '2px solid #252528',
      '--island-plate-tint': '#ffffff',
      '--island-plate-clear-limit': '.40',
      '--island-opaque-control': '#d4d4d8',
      '--island-opaque-control-hover': '#b8b8bf',
      '--island-opaque-control-pressed': '#9e9ea6',
      '--island-track-pigment-weight': '28%',
      '--island-reading-pigment': '255 255 255',
      '--island-button-pigment': '#ffffff',
      '--island-button-pigment-weight': '20%',
      '--island-button-fill': 'rgb(255 255 255 / .20)',
      '--island-transport-pigment': '#ffffff',
      '--island-track-pigment': '#ffffff',
      '--island-track-fill': 'rgb(255 255 255 / .28)',
      '--island-catalog-fill': 'rgb(255 255 255 / .70)',
      '--island-widget-ink': '#151517',
      '--island-widget-secondary': '#29292c',
      '--island-navigation-hover': '#000000',
      '--island-selected-ink': 'color-mix(in srgb, var(--accent) 48%, #101113)',
      '--island-progress-white': '58%',
      '--status-success': '#1b6035',
      '--status-warning': '#6d4200',
      '--status-danger': '#932632',
    },
  },
} satisfies Record<string, ThemeDefinition>

export type InterfaceThemeId = keyof typeof INTERFACE_THEMES
export const DEFAULT_INTERFACE_THEME: InterfaceThemeId = 'glass'

export const INTERFACE_THEME_IDS = Object.keys(INTERFACE_THEMES) as InterfaceThemeId[]

export function isInterfaceThemeId(value: unknown): value is InterfaceThemeId {
  return typeof value === 'string' && Object.hasOwn(INTERFACE_THEMES, value)
}

export function normalizeInterfaceTheme(value: unknown): InterfaceThemeId {
  return isInterfaceThemeId(value)
    ? value
    : DEFAULT_INTERFACE_THEME
}

export function getInterfaceThemeDefinition(theme: InterfaceThemeId): ThemeDefinition {
  return INTERFACE_THEMES[theme]
}

export function isGlassTheme(theme: unknown): boolean {
  return isInterfaceThemeId(theme) && INTERFACE_THEMES[theme].material === 'glass'
}
