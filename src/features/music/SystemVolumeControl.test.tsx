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

function holdTransition(input: HTMLInputElement) {
  let finish!: () => void
  const finished = new Promise<void>(resolve => { finish = resolve })
  Object.defineProperty(input.parentElement, 'getAnimations', {
    configurable: true, value: () => [{ finished }],
  })
  return () => act(async () => { finish(); await finished })
}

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
    await act(async () => { key(slider()!, 'Escape') })
    expect(slider()).toBeNull()
    expect(document.activeElement).toBe(button)
    await act(() => { key(button, 'ArrowDown') })
    expect(document.activeElement).toBe(slider())
    await act(async () => slider()?.blur())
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
    await act(async () => { vi.advanceTimersByTime(1000) })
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

  it('lets the pointer cross the player, reverses an exit and waits for the final transition', async () => {
    vi.useFakeTimers()
    const { button, slider } = await mount(available())
    await pointer(button, 'pointerover')
    const input = slider()!
    const finishFirst = holdTransition(input)
    await pointer(button, 'pointerout')
    await act(() => { vi.advanceTimersByTime(499) })
    expect(input.parentElement?.hasAttribute('inert')).toBe(false)
    await act(() => { vi.advanceTimersByTime(1) })
    expect(slider()).toBe(input)
    expect(input.parentElement?.hasAttribute('inert')).toBe(true)
    expect(input.parentElement?.getAttribute('aria-hidden')).toBe('true')

    await pointer(button, 'pointerover')
    await finishFirst()
    expect(slider()).toBe(input)
    expect(input.parentElement?.hasAttribute('inert')).toBe(false)
    const finishLast = holdTransition(input)
    await pointer(button, 'pointerout')
    await act(() => { vi.advanceTimersByTime(500) })
    expect(slider()).toBe(input)
    await finishLast()
    expect(slider()).toBeNull()
  })

  it('disables the exiting slider immediately and restores keyboard focus on reversal', async () => {
    const audio = available()
    const { button, slider } = await mount(audio)
    await act(() => button.focus())
    const input = slider()!
    const finish = holdTransition(input)
    await act(() => input.focus())
    await act(() => { key(input, 'Escape') })
    expect(document.activeElement).toBe(button)
    expect(input.tabIndex).toBe(-1)
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '19')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(audio.setVolume).not.toHaveBeenCalled()
    await act(() => { key(button, 'ArrowDown') })
    await finish()
    expect(slider()).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.tabIndex).toBe(0)
  })
})
