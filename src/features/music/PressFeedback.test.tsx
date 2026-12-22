// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createIslandBassEffect, localHeartDuration } from '../../shared/ui/islandBassEffect'
import { IslandFeedback } from '../../shared/ui/PressFeedback'
import { PlaybackButton, ReactionButton } from './MusicControls'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals() })
describe('island feedback commands', () => {
  it('uses the artwork for waves and particles until it becomes unavailable again', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const tuning = { waveColor: '#44aaff', particleColor: '#bbdd99' }
    const render = (ready: boolean) => act(async () => root.render(
      <IslandFeedback playbackWave particles useArtworkColors={ready} shaderTuning={tuning} />,
    ))
    try {
      await render(false)
      const layer = host.querySelector<HTMLElement>('.island-feedback__ambient')!
      const wave = () => layer.style.getPropertyValue('--island-wave-crest')
      const particle = () => layer.style.getPropertyValue('--island-particle-ink')
      expect(wave()).toContain(tuning.waveColor)
      expect(particle()).toBe(tuning.particleColor)
      await render(true)
      expect(wave()).toBe('')
      expect(particle()).toBe('')
      await render(false)
      expect(wave()).toContain(tuning.waveColor)
      expect(particle()).toBe(tuning.particleColor)
    } finally { await act(async () => root.unmount()) }
  })

  it('plays the pause gesture once through a delayed acknowledgement and a stale playing update', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const render = (playing: boolean | null) => act(async () => root.render(
      <IslandFeedback glassOptic opticActive={false} playbackWave playbackMotion={playing}>
        <PlaybackButton playing={playing !== false} />
      </IslandFeedback>,
    ))
    const phase = () => host.querySelector('.island-feedback__ambient')?.getAttribute('data-wave-phase')
    try {
      await render(true)
      await act(async () => host.querySelector('button')!.click())
      expect(phase()).toBe('return')
      await act(async () => { vi.advanceTimersByTime(1_100) })
      expect(phase()).toBe('return')
      await render(null)
      await render(false)
      await render(true)
      await render(false)
      expect(phase()).toBe('return')
      await act(async () => { vi.advanceTimersByTime(3_000) })
      expect(phase()).toBe('return')
      await render(true)
      expect(phase()).toBe('launch')
    } finally {
      await act(async () => root.unmount())
      vi.useRealTimers()
    }
  })

  it('opens in steady motion and only launches or retracts on playback changes', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const command = vi.fn()
    const render = async (playing: boolean, open = true, enabled = true) => {
      await act(async () => root.render(open ? (
        <IslandFeedback glassOptic opticActive={false} playbackWave={enabled} playbackMotion={playing}>
          <PlaybackButton playing={playing} onClick={command} />
        </IslandFeedback>
      ) : null))
    }
    const phase = () => host.querySelector('.island-feedback__ambient')?.getAttribute('data-wave-phase')
    try {
      await render(true)
      expect(phase()).toBe('steady')
      await render(false)
      expect(phase()).toBe('return')
      await render(false, false)
      await render(false)
      expect(phase()).toBe('idle')

      const play = host.querySelector('button')!
      await act(async () => play.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })))
      expect(phase()).toBe('idle')
      await act(async () => play.click())
      expect(phase()).toBe('launch')
      expect(command).toHaveBeenCalledOnce()
      await render(true)
      expect(phase()).toBe('launch')
      await render(true, false)
      await render(true)
      expect(phase()).toBe('steady')
      await render(true, true, false)
      await render(true)
      expect(phase()).toBe('steady')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('dispatches immediately, keeps transport feedback centered and reaction feedback inside the button', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const animations: Keyframe[][] = []
    const cancel = vi.fn()
    vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(frames => { animations.push(frames as Keyframe[]); return { finished: new Promise(() => {}), cancel } as unknown as Animation })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 100 } as DOMRect)
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host), command = vi.fn()
    await act(async () => root.render(<IslandFeedback><PlaybackButton playing onClick={command} /><ReactionButton kind="like" active onClick={command} /></IslandFeedback>))
    Object.defineProperties(host.querySelector('.island-feedback')!, { clientWidth: { value: 400 }, clientHeight: { value: 100 } })
    const [pause, unlike] = host.querySelectorAll('button')
    await act(async () => { pause.click(); unlike.click() })
    expect(command).toHaveBeenCalledTimes(2)
    expect(animations).toHaveLength(1)
    const wave = host.querySelector<HTMLElement>('.island-feedback__wave')!
    const radius = Number.parseFloat(wave.style.width) / 2
    expect(Number.parseFloat(wave.style.left) + radius).toBeCloseTo(200)
    expect(Number.parseFloat(wave.style.top) + radius).toBeCloseTo(50)
    for (const frames of animations) { expect(frames[0].transform).toBe('scale(1)'); expect(frames.at(-1)).toEqual({ transform: 'scale(0)', opacity: 0 }) }
    await act(async () => { pause.click(); pause.click(); pause.click() })
    expect(cancel).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    expect(cancel).toHaveBeenCalledTimes(4)
  })
})

it('uses a recent regular beat from this card and forgets it on pause', () => {
  const card = document.createElement('section')
  card.className = 'island-card'
  const layer = document.createElement('span'), button = document.createElement('button')
  card.append(layer, button)
  const clock = vi.spyOn(performance, 'now')
  const effect = createIslandBassEffect(layer)
  try {
    for (const time of [1000, 1500, 2000]) {
      clock.mockReturnValue(time)
      effect.update(0)
      effect.update(.65)
    }
    expect(layer.childElementCount).toBe(0)
    expect(localHeartDuration(button, 2150)).toBe(Math.round(350 / .49))
    expect(localHeartDuration(button, 3400)).toBeUndefined()
    expect(localHeartDuration(document.createElement('button'), 2150)).toBeUndefined()
    layer.dataset.playbackMotion = 'paused'
    effect.update(0)
    expect(localHeartDuration(button, 2150)).toBeUndefined()
  } finally { effect.dispose() }
})

it('brightens and gently accelerates the wave fronts from the first bass sample', () => {
  const layer = document.createElement('span')
  const rings = document.createElement('span')
  rings.className = 'island-feedback__rings'
  layer.append(rings)
  const animation = (animationName: string) => ({ animationName, playbackRate: 1, playState: 'running' })
  const front = animation('island-glass-wave-out'), following = animation('island-glass-wave-out')
  const particle = animation('island-particle-fall')
  const getAnimations = vi.fn(() => [front, following, particle])
  Object.defineProperty(rings, 'getAnimations', { value: getAnimations })
  const effect = createIslandBassEffect(layer)
  const clock = vi.spyOn(performance, 'now')
  for (let sample = 0; sample < 40; sample++) {
    clock.mockReturnValue(sample * 50)
    effect.update(1)
    expect(front.playbackRate).toBeLessThanOrEqual(1.141)
    if (sample === 0) {
      expect(front.playbackRate).toBeCloseTo(1.0714, 3)
      expect(Number(rings.style.getPropertyValue('--island-wave-drive'))).toBeGreaterThan(.5)
    }
  }
  expect(front.playbackRate).toBeCloseTo(1.14, 3)
  expect(following.playbackRate).toBe(front.playbackRate)
  expect(particle.playbackRate).toBe(1)
  expect(getAnimations).toHaveBeenCalledTimes(1)

  front.playState = 'idle'
  const replacement = animation('island-glass-wave-out')
  getAnimations.mockReturnValue([replacement, following, particle])
  clock.mockReturnValue(2000)
  effect.update(0)
  expect(replacement.playbackRate).toBeGreaterThan(1.1)
  expect(replacement.playbackRate).toBeLessThan(front.playbackRate)
  for (let sample = 1; sample <= 75; sample++) {
    clock.mockReturnValue(2000 + sample * 50)
    effect.update(0)
  }
  expect(replacement.playbackRate).toBe(1)
  expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('')
  layer.dataset.bassGain = '3'
  clock.mockReturnValue(5800)
  effect.update(1)
  expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('1')
  expect(layer.style.getPropertyValue('--island-wave-drive')).toBe('')
  effect.dispose()
  expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('')
})
