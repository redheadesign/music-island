import { describe, expect, it } from 'vitest'
import { ACCENT_PRESETS, buildAccentTokens, relativeLuminance } from './accentTheme'
import { buildInterfacePaletteStyle, INTERFACE_PALETTE_IDS } from './interfacePalette'
const contrast = (a: string, b: string) => {
  const [low, high] = [relativeLuminance(a), relativeLuminance(b)].sort((x,y) => x-y)
  return (high + .05) / (low + .05)
}
describe('accent presets', () => {
  it.each(ACCENT_PRESETS)('%s separates controls in both themes and keeps labels readable', color => {
    expect(contrast(color, '#303030')).toBeGreaterThanOrEqual(3)
    expect(contrast(color, '#ffffff')).toBeGreaterThanOrEqual(3)
    expect(contrast(color, buildAccentTokens(color).accentInk)).toBeGreaterThanOrEqual(4.5)
  })
  it.each(['#000000', '#ffffff', '#1e3c7b', '#e60000'])('adapts foreground for custom %s', color => {
    expect(contrast(color, buildAccentTokens(color).accentInk)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('island progress colors', () => {
  it('keeps the track title readable over both stops of every preset and extreme custom colors', () => {
    const styles = [
      ...INTERFACE_PALETTE_IDS.map(id => buildInterfacePaletteStyle(id, '#ffffff')),
      ...[...ACCENT_PRESETS, '#000', '#fff', '#00ff00', '#0000ff'].map(hex => buildInterfacePaletteStyle('custom', hex)),
    ]
    for (const style of styles) {
      for (const stop of [style['--island-progress-primary'], style['--island-progress-secondary']]) {
        expect(contrast(stop, '#f3f3f3')).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('replaces both stops on a custom change, even when only brightness changes', () => {
    const dark = buildInterfacePaletteStyle('custom', '#000')
    const light = buildInterfacePaletteStyle('custom', '#fff')
    expect(dark['--island-progress-primary']).not.toBe(light['--island-progress-primary'])
    expect(dark['--island-progress-secondary']).not.toBe(light['--island-progress-secondary'])
  })
})
