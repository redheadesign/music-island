/** @vitest-environment happy-dom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SystemVolumeControl, type VolumeControls } from './SystemVolumeControl'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const cleanup: Array<() => Promise<void>> = []
afterEach(async () => { for (const unmount of cleanup.splice(0)) await unmount() })

async function mount(audio?: VolumeControls) {
  const host = document.createElement('section')
  host.className = 'music-module'
  document.body.append(host)
  const root = createRoot(host)
  await act(() => root.render(<SystemVolumeControl locale="en" audio={audio} />))
  cleanup.push(async () => { await act(() => root.unmount()); host.remove() })
  return { host, button: host.querySelector('button')!, slider: () => host.querySelector('input') }
}

const available = () => ({ available: true, volume: 62, muted: false, setVolume: vi.fn(), toggleMute: vi.fn() })
const key = (target: EventTarget, value: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }))

describe('system speaker', () => {
  it('keeps the drag sample inert and disables controls for a missing output', async () => {
    const sample = await mount()
    await act(() => sample.button.focus())
    expect(sample.slider()?.tabIndex).toBe(-1)
    expect(sample.slider()?.getAttribute('aria-hidden')).toBe('true')
    expect(sample.button.tabIndex).toBe(-1)
    const audio = { ...available(), available: false }
    const missing = await mount(audio)
    expect(missing.button.disabled).toBe(true)
    expect(missing.slider()?.disabled).toBe(true)
    await act(() => missing.button.click())
    expect(audio.toggleMute).not.toHaveBeenCalled()
  })

  it('toggles mute separately and moves focus between the speaker and the inline slider', async () => {
    const audio = available()
    const { button, slider } = await mount(audio)
    await act(() => button.focus())
    expect(slider()?.value).toBe('62')
    await act(() => button.click())
    expect(audio.toggleMute).toHaveBeenCalledOnce()
    expect(audio.setVolume).not.toHaveBeenCalled()
    await act(() => slider()?.focus())
    await act(() => { key(slider()!, 'Escape') })
    expect(slider()?.value).toBe('62')
    expect(document.activeElement).toBe(button)
    await act(() => { key(button, 'ArrowDown') })
    expect(document.activeElement).toBe(slider())
  })

  it('keeps one range mounted across pointer entry, focus and exit', async () => {
    const { button, slider } = await mount(available())
    const group = button.parentElement!
    const range = slider()
    expect(range?.getAttribute('aria-valuetext')).toBe('62%')
    await act(() => { group.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })) })
    await act(() => button.focus())
    await act(() => button.blur())
    await act(() => { group.dispatchEvent(new PointerEvent('pointerout', { bubbles: true })) })
    expect(slider()).toBe(range)
  })
})
