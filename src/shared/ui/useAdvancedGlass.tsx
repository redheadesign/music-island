import { useId, useLayoutEffect, useMemo } from 'react'
import { relativeLuminance } from '../lib/accentTheme'
import { GLASS_SURFACE_IDS, getSurfaceDefaults, normalizeAdvancedGlass, normalizeDesktopLens, usesIslandPlate, type AdvancedGlassOverrides, type DesktopLens, type GlassSurfaceId, type GlassSurfaceSettings } from '../lib/advancedGlass'
import type { GlassMaterial } from '../lib/glassMaterialTokens'
import { GlassRefractionFilter, splitsGlassChannels, type GlassRefraction } from './GlassRefractionFilter'
import { fitGlassBezel } from './fitGlassBezel'

// Each selector targets an existing surface. Its layout and event ownership
// stay with the production component, including in the layout editor.
const surfaces: Record<GlassSurfaceId, string[]> = {
  body: ['.island-card'],
  transport: ['.play-button'],
  buttons: ['[data-island-control="button"]', '[data-island-control="floating"]'],
  usage: ['.usage-chip__compact-provider', '.usage-chip__provider'],
  localServers: ['.island-local-servers', '.island-preview__widget'],
  latestDictation: ['.island-latest-dictation'],
  notices: ['.island-update-rail', '.hover-coach__label', '.wave-selection-chip', '.direct-reload-banner'],
  progressTrack: ['[data-island-control="track"]'],
  progressFill: ['.progress-fill', '.collapsed-progress__fill'],
  dictation: ['&[data-native-backdrop-surface]', '.dictation-cloud__core[data-native-backdrop-surface]'],
  dictationActions: ['button:not(.dictation-cloud__interaction)'],
}

const readingSurface = new Set<GlassSurfaceId>(['usage','localServers','latestDictation','notices'])
const controlPigment: Partial<Record<GlassSurfaceId, string>> = {
  transport: '--island-transport-pigment', buttons: '--island-button-pigment',
  dictationActions: '--island-button-pigment', progressTrack: '--island-track-pigment',
}
const isRecorder = (id: GlassSurfaceId) => id === 'dictation' || id === 'dictationActions'
type Fields = Partial<GlassSurfaceSettings>

function paint(group: GlassSurfaceId, values: GlassSurfaceSettings, changed: Fields) {
  const declarations: string[] = []
  if (changed.text) {
    for (const token of ['color', '--fg-primary', '--fg-secondary', '--fg-muted', '--island-glass-ink', '--glass-reading-secondary', '--island-widget-ink', '--island-widget-secondary', '--dictation-reading-ink']) {
      declarations.push(token + ':' + values.text)
    }
    declarations.push('--island-reading-ink:' + (relativeLuminance(values.text) > .179 ? '0 0 0' : '255 255 255'))
  }
  if (changed.background || changed.transparency !== undefined) {
    const token = usesIslandPlate(group) ? '--island-plate-tint' : controlPigment[group]
    const pigment = changed.background ?? (token ? `var(${token})` : values.background)
    let weight = (100 - values.transparency) + '%'
    if (changed.transparency === undefined) {
      if (usesIslandPlate(group)) weight = 'calc(100% - var(--island-plate-transmission) * 100%)'
      if (group === 'buttons') weight = 'var(--island-button-pigment-weight)'
      if (group === 'progressTrack') weight = 'var(--island-track-pigment-weight)'
    }
    const fill = `color-mix(in srgb, ${pigment} ${weight}, transparent)`
    if (group === 'transport') declarations.push(`--island-transport-fill:${fill}`)
    else if (group === 'buttons' || group === 'progressTrack') declarations.push(`--island-lens-fill:${fill}`)
    else if (group === 'body') declarations.push(`--island-plate-fill:${fill}`)
    else declarations.push(`background-color:${fill}`)
    if (group === 'dictation' || group === 'dictationActions') {
      declarations.push('background-color:transparent', `--island-optic-fill:${fill}`, `--advanced-recorder-fill:${fill}`)
    }
  }
  if (changed.parallax !== undefined) declarations.push('--glass-parallax-strength:' + values.parallax / 100)
  if (changed.highlight !== undefined) {
    declarations.push('--glass-highlight:' + values.highlight / 100, '--glass-highlight-strength:' + values.highlight / 100)
  }
  if (changed.edge !== undefined) declarations.push('--glass-edge-width:' + (.5 + 1.5 * values.edge / 100) + 'px')
  if (changed.rim !== undefined || changed.edge !== undefined || changed.highlight !== undefined) {
    const width = .5 + 1.5 * values.edge / 100
    const strength = changed.rim === undefined ? .13 : values.rim
    const shine = values.highlight / 100
    const line = group === 'progressTrack' || group === 'progressFill'
      ? `inset 0 0 0 ${width}px rgb(255 255 255 / ${strength}), inset 0 ${width}px rgb(255 255 255 / ${strength * shine})`
      : `inset var(--island-rim-x) var(--island-rim-y) ${width}px rgb(var(--glass-edge-light-ink) / ${strength * shine}), inset calc(-1 * var(--island-rim-x)) calc(-1 * var(--island-rim-y)) ${width * 1.25}px rgb(var(--glass-edge-shade-ink) / ${strength * .6})`
    if (group === 'transport') declarations.push(`--island-transport-rim:${line}`)
    else if (group === 'body' || group === 'dictation') declarations.push(`--island-plate-rim:${line}`)
    else declarations.push(`--glass-control-rim:${line}`, `--island-lens-rim:${line}`, 'box-shadow:var(--glass-control-rim)')
  }
  if (group === 'progressTrack') {
    if (changed.textSize !== undefined) declarations.push('--advanced-track-type:' + values.textSize + 'px')
  }
  if (group === 'progressFill' || group === 'progressTrack') {
    if (changed.radius !== undefined) declarations.push('border-radius:' + values.radius + 'px')
  }
  if (group === 'progressFill' && changed.brightness !== undefined) {
    const amount = Math.abs(values.brightness - 100)
    declarations.push('--progress-fill-tone:' + (values.brightness < 100 ? 'black' : 'white'), '--progress-fill-tone-weight:' + amount + '%')
  }
  return declarations
}

// The editor, onboarding and native recorder can coexist in one document.
// Scope the stylesheet and SVG fragment IDs to their owning instance.
// A numeric sampling scale is used only by the miniature layout editor.
// The live island and recorder always use the full optical field.
export function useAdvancedGlass(raw: AdvancedGlassOverrides | null | undefined, base: GlassMaterial, recorder = false, lens?: Partial<DesktopLens> | false, sampling: 'full' | 'flat' | number = 'full') {
  const scopeId = useId().replace(/[^a-zA-Z0-9_-]/g, '_')
  const { transparency, frost, parallax, highlight, edge } = base
  const { bend, dispersion, depth } = lens === false ? { bend: 0, dispersion: 0, depth: 0 } : normalizeDesktopLens(lens)
  const fitOuter = sampling !== 'flat' && raw !== null && !recorder && bend > 0
  useLayoutEffect(() => {
    if (!fitOuter || typeof ResizeObserver === 'undefined') return
    const scope = document.querySelector<HTMLElement>('[data-glass-scope="' + scopeId + '"]')
    const field = scope?.querySelector<SVGFilterElement>('filter[id="glass-optics-' + scopeId + '-0"]')
    if (scope && field && !scope.hasAttribute('data-native-backdrop')) return fitGlassBezel(scope, field, bend)
  }, [scopeId, fitOuter, bend, dispersion, depth, sampling])
  return useMemo(() => {
    const material = { transparency, frost, parallax, highlight, edge }
    const settings = normalizeAdvancedGlass(raw)
    if (!recorder) {
      const buttons = getSurfaceDefaults('buttons', material)
      settings.buttons = { bend: buttons.bend, dispersion: buttons.dispersion, frost: buttons.frost, ...settings.buttons }
      if (settings.buttons.bend === 0) settings.buttons.dispersion = 0
    }
    const groups = GLASS_SURFACE_IDS.filter(id => settings[id] && isRecorder(id) === recorder)
    const bodyFrost = settings.body?.frost
    const nativeBodyFrost = bodyFrost === undefined ? frost / 100 : bodyFrost / 32
    if (raw === null) return { attributes: {}, layers: null, regionFrostKey: '', nativeBodyFrost }
    // The owner enables this scope only for a registered glass material. A
    // palette and light/dark switch can keep the same cached SVG definitions.
    const root = `[data-interface-theme][data-advanced-glass-key][data-glass-scope="${scopeId}"]:not([data-reduced-transparency="true"],[data-native-backdrop="unavailable"])`
    const filters = new Map<string, GlassRefraction>()
    const rules: string[] = []
    // Share a single normal field across the outer plate and its widgets.
    // Chromium samples each silhouette separately; DWM owns the native ones.
    function refractionFor(bend: number, dispersion: number, compact = false, outer = false, controlWidth = 0) {
      if (sampling === 'flat') return 'saturate(1)'
      // Twelve pixels is the design ray's full chromatic spread. Preserve the
      // central ray on the plate and all external widgets at every size. Only a
      // nested control whose entire edge shift is subpixel can skip that ray.
      const spread = typeof sampling === 'number' && 12 * dispersion * sampling < 1 ? 0 : dispersion
      const compactShift = typeof sampling === 'number' && controlWidth > 0
        && .5 * (bend / .45) * 15 * (controlWidth / (compact ? 120 : 480)) * sampling <= 1
      if ((!bend || compactShift) && !splitsGlassChannels(spread, compact)) return 'saturate(1)'
      const key = [bend, spread, compact, outer].join('/')
      if (!filters.has(key)) filters.set(key, { id: 'glass-optics-' + scopeId + '-' + filters.size, bend, dispersion: spread, depth, compact, outer })
      return 'url("#' + filters.get(key)!.id + '")'
    }
    rules.push(root + ':not([data-native-backdrop]){--glass-region-refraction:' + refractionFor(bend, dispersion, false, !recorder) + '}')
    for (const group of groups) {
      const changed = settings[group]!
      const values = { ...getSurfaceDefaults(group, material), ...changed }
      const selector = ':is(' + surfaces[group].map(s => s.startsWith('&') ? root + s.slice(1) : root + ' ' + s).join(',') + ')'
      const declarations = paint(group, values, changed)
      if (group === 'progressTrack' && changed.height !== undefined) {
        rules.push(root + '{--advanced-track-height:' + values.height + 'px}')
      }
      const customOptic = changed.bend !== undefined || changed.dispersion !== undefined
      if (changed.bend !== undefined) declarations.push('--glass-region-bend:' + values.bend)
      if (changed.dispersion !== undefined) declarations.push('--glass-region-dispersion:' + values.dispersion)
      if (customOptic || changed.frost !== undefined) {
        const parts: string[] = []
        let refraction = ''
        if (values.frost > 0) parts.push(`blur(${values.frost}px)`)
        if (customOptic && (values.bend || values.dispersion)) {
          const small = group === 'buttons' || group === 'transport' || group === 'dictationActions'
          refraction = refractionFor(values.bend, values.dispersion, small, false, small ? 48 : group === 'progressTrack' ? 360 : 0)
          parts.push(refraction)
        }
        if (changed.frost !== undefined) {
          declarations.push('--glass-user-blur:' + values.frost + 'px', '--glass-region-frost:' + values.frost / 32)
          if (group === 'body') declarations.push('--glass-region-blur:' + values.frost * .75)
        }
        const filter = parts.length ? parts.join(' ') : 'none'
        // DWM owns external silhouettes. Only inner controls sample the rendered
        // player. Optical props on independent regions are consumed natively.
        const lens = group === 'body' || isRecorder(group)
        const browser = selector.replaceAll(root, root + ':not([data-native-backdrop])')
        if (lens) {
          // Setting just frost updates --lg-blur through --glass-user-blur
          // while retaining the stock player's field until bend is edited.
          if (customOptic) rules.push(browser + ' > .island-glass-optic[data-active] > .lg-glass{backdrop-filter:' + filter + '}')
          if (group === 'dictationActions') rules.push(browser + ':not(:has(> .island-glass-optic)){backdrop-filter:' + filter + '}')
        } else if (readingSurface.has(group)) {
          // Outside widgets inherit the desktop field even when only their
          // frost is edited. Inside the card, the banner shares its parent lens.
          if (customOptic) declarations.push('--glass-region-refraction:' + (refraction || 'saturate(1)'))
          if (group === 'notices') rules.push(selector + '.direct-reload-banner{backdrop-filter:' + filter + '}')
        } else if (group === 'buttons' || group === 'transport' || group === 'progressTrack') {
          declarations.push('--island-control-filter:' + filter)
          if (group === 'buttons') {
            if (!customOptic) rules.push(browser + '[data-island-control="floating"]:not(.island-surface *){--island-control-filter:blur(var(--glass-user-blur)) saturate(1.15) var(--glass-region-refraction)}')
            const detached = selector.replaceAll(root, root + '[data-native-backdrop]')
            rules.push(detached + ':not(.island-card *){--island-control-filter:none}')
          }
        } else {
          declarations.push('backdrop-filter:' + filter)
        }
        if (refraction && isRecorder(group)) {
          const native = selector.replaceAll(root, root + '[data-native-backdrop]')
          const reflection = '{content:"";position:absolute;pointer-events:none;inset:0;border-radius:inherit;'
            + 'background:linear-gradient(165deg,transparent 46%,rgb(210 223 239 / .13) 75%,rgb(242 245 249 / .25) 82%,transparent 95%);'
            + 'opacity:1;filter:' + refraction + ';}'
          rules.push(native + ' > .island-glass-optic > .lg-glass::after' + reflection)
          if (group === 'dictationActions') rules.push(native + ':not(:has(> .island-glass-optic))::after' + reflection)
        }
      }
      if (declarations.length) rules.push(selector + '{' + declarations.join(';') + '}')
      if (group === 'progressTrack' && changed.textSize !== undefined) rules.push(selector + ' .progress-content{font-size:var(--advanced-track-type)}')
      if (group === 'dictationActions' && (changed.background || changed.transparency !== undefined)) {
        rules.push(selector + ':not(:has(> .island-glass-optic)){background-color:var(--advanced-recorder-fill)}')
      }
      if (group !== 'transport' && (changed.rim !== undefined || changed.highlight !== undefined || changed.edge !== undefined)) {
        const clickable = selector + ':is(button,a[href],[role=button],[role=slider])'
        rules.push(clickable + '::before{opacity:' + (values.rim === 0 ? 0 : values.highlight / 100) + '}')
        if (group === 'dictationActions') rules.push(clickable + ' > .island-glass-optic > .lg-glass{box-shadow:none}')
      }
    }
    const key = JSON.stringify(groups.map(id => [id, settings[id]]))
    const regionFrostKey = groups
      .filter(id => (['body','buttons'].includes(id) || readingSurface.has(id) || isRecorder(id))
        && (settings[id]!.frost !== undefined || settings[id]!.bend !== undefined || settings[id]!.dispersion !== undefined))
      .map(id => [id, settings[id]!.frost, settings[id]!.bend, settings[id]!.dispersion].join(':')).join(',')
    return {
      attributes: { 'data-advanced-glass-key': key, 'data-glass-scope': scopeId },
      regionFrostKey,
      nativeBodyFrost,
      layers: <>
        <style>{'@media not ((forced-colors:active) or (prefers-contrast:more) or (prefers-reduced-transparency:reduce)){' + rules.join('\n') + '}'}</style>
        {filters.size > 0 && <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute', pointerEvents: 'none' }}>
          <defs>{[...filters.values()].map(filter => <GlassRefractionFilter key={filter.id} {...filter} />)}</defs>
        </svg>}
      </>,
    }
  }, [scopeId, raw, recorder, transparency, frost, parallax, highlight, edge, bend, dispersion, depth, sampling])
}
