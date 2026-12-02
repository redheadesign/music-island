import type { GlassMaterial } from './glassMaterialTokens'
import defaultAppearance from './defaultAppearance.json'
import { DEFAULT_INTERFACE_THEME, DEFAULT_ISLAND_PLATE_TINT, getInterfaceThemeDefinition, type InterfaceThemeId } from './interfaceTheme'

export interface DesktopLens {
  bend: number
  depth: number
  dispersion: number
}

export type DesktopGlassMode = 'lens' | 'snapshot' | 'system'

export function normalizeDesktopGlassMode(value: unknown): DesktopGlassMode {
  return value === 'system' || value === 'snapshot' ? value : 'lens'
}

export const DESKTOP_LENS_DEFAULTS: Readonly<DesktopLens> = defaultAppearance.ui.desktopLens

export function normalizeDesktopLens(value?: Partial<DesktopLens>): DesktopLens {
  const dial = (key: keyof DesktopLens) => {
    const input = value?.[key]
    return typeof input === 'number' && Number.isFinite(input) ? Math.min(1, Math.max(0, input)) : DESKTOP_LENS_DEFAULTS[key]
  }
  return { bend: dial('bend'), depth: dial('depth'), dispersion: dial('dispersion') }
}

export const GLASS_SURFACE_IDS = [
  'body', 'transport', 'buttons', 'usage',
  'localServers', 'latestDictation', 'notices', 'progressTrack', 'progressFill', 'dictation', 'dictationActions',
] as const
export type GlassSurfaceId = typeof GLASS_SURFACE_IDS[number]

export interface GlassSurfaceSettings {
  bend: number
  dispersion: number
  frost: number
  rim: number
  transparency: number
  parallax: number
  highlight: number
  edge: number
  background: string
  text: string
  height: number
  radius: number
  textSize: number
  brightness: number
}

export type AdvancedGlassOverrides = Partial<Record<GlassSurfaceId, Partial<GlassSurfaceSettings>>>

const islandPlates = new Set<GlassSurfaceId>(['body', 'usage', 'localServers', 'latestDictation', 'notices', 'dictation'])
export const usesIslandPlate = (id: GlassSurfaceId) => islandPlates.has(id)

export function getSurfaceDefaults(id: GlassSurfaceId, base: Pick<GlassMaterial, 'transparency' | 'frost' | 'parallax' | 'highlight' | 'edge'>, theme: InterfaceThemeId = DEFAULT_INTERFACE_THEME): GlassSurfaceSettings {
  const nested = ['transport', 'buttons', 'progressTrack', 'progressFill'].includes(id)
  const paint = getInterfaceThemeDefinition(theme).roles ?? {}
  const pigments: Partial<Record<GlassSurfaceId, string>> = {
    buttons: paint['--island-button-pigment'], dictationActions: paint['--island-button-pigment'],
    progressTrack: paint['--island-track-pigment'], transport: paint['--island-transport-pigment'],
    progressFill: '#696b71',
  }
  let transparency = base.transparency
  if (usesIslandPlate(id)) transparency = Math.round(base.transparency * Number(paint['--island-plate-clear-limit'] ?? .61))
  if (id === 'buttons') transparency = 100 - parseFloat(paint['--island-button-pigment-weight'] ?? '28')
  if (id === 'progressTrack') transparency = 100 - parseFloat(paint['--island-track-pigment-weight'] ?? '38')
  if (id === 'progressFill') transparency = 0
  return {
    bend: id === 'buttons' ? defaultAppearance.ui.advancedGlass.buttons.bend : 0,
    dispersion: id === 'buttons' ? defaultAppearance.ui.advancedGlass.buttons.dispersion : 0,
    frost: id === 'buttons' ? defaultAppearance.ui.advancedGlass.buttons.frost : nested ? 0 : Math.round(base.frost * .32 * 10) / 10,
    rim: .13, transparency,
    parallax: base.parallax, highlight: base.highlight, edge: base.edge,
    background: usesIslandPlate(id) ? paint['--island-plate-tint'] ?? DEFAULT_ISLAND_PLATE_TINT : pigments[id] ?? '#080808',
    text: (usesIslandPlate(id) && id !== 'body' ? paint['--island-widget-ink'] : paint['--fg-primary']) ?? '#f3f3f3',
    height: 64, radius: 32, textSize: 18, brightness: 100,
  }
}

const optics = ['bend', 'dispersion', 'frost'] as const
const plate = ['frost', 'transparency', 'background', 'text'] as const
const control = [...optics, 'rim', 'transparency', 'parallax', 'highlight', 'edge', 'background', 'text'] as const
export const GLASS_SURFACE_FIELDS: Record<GlassSurfaceId, readonly (keyof GlassSurfaceSettings)[]> = {
  body: ['frost', 'transparency', 'background', 'text'],
  transport: control, buttons: control, usage: plate, localServers: plate, latestDictation: plate,
  notices: plate, progressTrack: [...control, 'height', 'radius', 'textSize'],
  progressFill: ['radius', 'brightness'],
  dictation: ['bend', 'dispersion', ...plate], dictationActions: control,
}

const fraction = { min: 0, max: 1, step: .01, unit: '' }
const percent = { min: 0, max: 100, step: 1, unit: '%' }
export const GLASS_NUMERIC_RANGES = {
  bend: fraction, dispersion: fraction, rim: fraction,
  frost: { min: 0, max: 32, step: .1, unit: 'px' },
  transparency: percent, parallax: percent, highlight: percent, edge: percent,
  radius: { min: 0, max: 48, step: 1, unit: 'px' },
  height: { min: 24, max: 72, step: 1, unit: 'px' },
  textSize: { min: 10, max: 24, step: 1, unit: 'px' },
  brightness: { min: 20, max: 180, step: 1, unit: '%' },
}

/** Only finite bounded numbers and opaque sRGB colors enter CSS or the compositor. */
export function normalizeAdvancedGlass(value: unknown): AdvancedGlassOverrides {
  const result: AdvancedGlassOverrides = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result
  const groups = value as Record<string, unknown>
  // Play/pause retains the original transport settings. A saved shared
  // material takes precedence over the old button-specific overrides.
  const buttons = groups.buttons ?? Object.assign({}, groups.seek, groups.modes, groups.volume, groups.actions, groups.reactions)
  for (const group of GLASS_SURFACE_IDS) {
    const raw = group === 'buttons' ? buttons : groups[group]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const record = raw as Record<string, unknown>
    const fields: Partial<GlassSurfaceSettings> = {}
    for (const key of GLASS_SURFACE_FIELDS[group]) {
      const input = record[key]
      if (key === 'background' || key === 'text') {
        if (typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input)) fields[key] = input.toLowerCase()
        continue
      }
      if (typeof input !== 'number' || !Number.isFinite(input)) continue
      const { min, max, step } = GLASS_NUMERIC_RANGES[key]
      fields[key] = Number((Math.round(Math.min(max, Math.max(min, input)) / step) * step).toFixed(2))
    }
    if (Object.keys(fields).length) result[group] = fields
  }
  return result
}
