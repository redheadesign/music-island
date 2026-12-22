/** @vitest-environment happy-dom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SystemVolumeControl, type VolumeControls } from './SystemVolumeControl'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const cleanup: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const unmount of cleanup.splice(0)) await unmount()
  vi.useRealTimers()
})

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
const pointer = (target: EventTarget, type: string) =>
  act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1 })) })

describe('system speaker', () => {
  it('keeps the drag sample inert and disables controls for a missing output', async () => {
    const sample = await mount()
    await pointer(sample.button, 'pointerover')
    await act(() => sample.button.focus())
    expect(sample.slider()).toBeNull()
    expect(sample.button.tabIndex).toBe(-1)
    const audio = { ...available(), available: false }
    const missing = await mount(audio)
    expect(missing.button.disabled).toBe(true)
    await pointer(missing.button, 'pointerover')
    expect(missing.slider()).toBeNull()
    await act(() => missing.button.click())
    expect(audio.toggleMute).not.toHaveBeenCalled()
  })

  it('toggles mute separately and reopens the slider from the keyboard after Escape', async () => {
    const audio = available()
    const { button, slider } = await mount(audio)
    await act(() => button.focus())
    expect(slider()?.getAttribute('aria-valuetext')).toBe('62%')
    await act(() => button.click())
    expect(audio.toggleMute).toHaveBeenCalledOnce()
    expect(audio.setVolume).not.toHaveBeenCalled()
    await act(() => slider()?.focus())
    await act(() => { key(slider()!, 'Escape') })
    expect(slider()).toBeNull()
    expect(document.activeElement).toBe(button)
    await act(() => { key(button, 'ArrowDown') })
    expect(document.activeElement).toBe(slider())
    await act(() => slider()?.blur())
    expect(slider()).toBeNull()
  })

  it('stays open across a row and through a drag, then collapses even after a mouse click', async () => {
    vi.useFakeTimers()
    const { button, slider } = await mount(available())
    expect(slider()).toBeNull()
    await pointer(button, 'pointerover')
    const range = slider()
    expect(range?.value).toBe('62')
    await pointer(button, 'pointerout')
    await act(() => { vi.advanceTimersByTime(250) })
    await pointer(range!, 'pointerover')
    await act(() => { vi.advanceTimersByTime(1000) })
    expect(slider()).toBe(range)
    await pointer(range!, 'pointerdown')
    await act(() => range!.focus())
    await pointer(range!, 'pointerout')
    await act(() => { vi.advanceTimersByTime(1000) })
    expect(slider()).toBe(range)
    await pointer(range!, 'pointerup')
    await act(() => { vi.advanceTimersByTime(1000) })
    expect(slider()).toBeNull()
  })

  it('keeps keyboard focus usable after the pointer moves outside', async () => {
    vi.useFakeTimers()
    const { button, slider } = await mount(available())
    await act(() => button.focus())
    await pointer(button, 'pointerover')
    await pointer(button, 'pointerout')
    await act(() => { vi.advanceTimersByTime(1000) })
    expect(slider()?.value).toBe('62')
  })
})
