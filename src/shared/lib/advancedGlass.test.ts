import { describe, expect, it } from 'vitest'
import { DESKTOP_LENS_DEFAULTS, getSurfaceDefaults, normalizeAdvancedGlass, normalizeDesktopLens } from './advancedGlass'
import { DEFAULT_GLASS_MATERIAL } from './glassMaterialTokens'

describe('per-surface glass', () => {
  it('fills missing lens depth in existing presets and preserves an explicit flat centre', () => {
    expect(normalizeDesktopLens({ bend: .18, dispersion: 0 })).toEqual({ ...DESKTOP_LENS_DEFAULTS, bend: .18, dispersion: 0 })
    expect(normalizeDesktopLens({ depth: 0 }).depth).toBe(0)
    expect(normalizeDesktopLens({ depth: 1.3 }).depth).toBe(1)
    expect(normalizeDesktopLens({ depth: NaN }).depth).toBe(DESKTOP_LENS_DEFAULTS.depth)
  })
  it('keeps intentional zeros, clamps finite values, and validates color tokens', () => {
    expect(normalizeAdvancedGlass({
      body: { frost: 45, background: '#AbCdEf', text: 'red; opacity:0', bend: 0, rim: 1 },
      buttons: { dispersion: .4, frost: 1.6666, highlight: NaN, parallax: Infinity },
      progressFill: { angle: -20, text: '#000000', brightness: 195 }, unknown: { rim: .5 },
    })).toEqual({ body: { frost: 32, background: '#abcdef' }, buttons: { dispersion: .4, frost: 1.7 }, progressFill: { brightness: 180 } })
  })

  it('drops retired or malformed overrides without materializing defaults', () => {
    for (const value of [null, [], {}, { body: { rim: 1 }, notices: {}, progressTrack: 'none' }]) {
      expect(normalizeAdvancedGlass(value)).toEqual({})
    }
  })

  it('merges legacy button dials and keeps only the play glyph color from old transport lenses', () => {
    expect(normalizeAdvancedGlass({
      transport: { frost: 5.7, background: '#ffffff', rim: .3, text: '#11AA88' }, seek: { bend: .25 }, reactions: { frost: 7.5 },
      localServers: { frost: 32, dispersion: .8 }, progressFill: { radius: 7, dispersion: .4 },
    })).toEqual({
      transport: { text: '#11aa88' }, buttons: { bend: .25, frost: 7.5 },
      localServers: { frost: 32 }, progressFill: { radius: 7 },
    })
    expect(normalizeAdvancedGlass({ reactions: { frost: 7.5 }, buttons: { frost: 0 } })).toEqual({ buttons: { frost: 0 } })
  })

  it('derives separate default frost for native silhouettes and controls above the player', () => {
    expect(getSurfaceDefaults('usage', DEFAULT_GLASS_MATERIAL).frost).toBe(6.4)
    expect(getSurfaceDefaults('transport', DEFAULT_GLASS_MATERIAL).frost).toBe(0)
  })
})
