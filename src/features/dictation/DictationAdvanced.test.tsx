// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { DictationController } from '../../app/useIslandApp'
import type { AppSettings } from '../../shared/lib/dictationTypes'
import { DictationAdvanced } from './DictationAdvanced'

it('guards the microphone mode during capture and allows disabling fast start after a device change', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const change = vi.fn().mockResolvedValue(null)
  const api = {
    getAvailableOutputDevices: async () => [],
    getAvailableAccelerators: async () => ({ transcribe: ['cpu'] }),
    changeFastMicrophoneStartSetting: change,
  }
  const run = vi.fn(async (_id: string, action: () => Promise<unknown>) => { await action() })
  const render = async (settings: AppSettings, phase = 'idle', busy: string | null = null) => {
    const controller = { data: { settings, models: [], status: { phase } }, api, busy, run } as unknown as DictationController
    await act(async () => root.render(<DictationAdvanced controller={controller} locale="en" />))
  }
  const toggle = (name: string) => {
    const label = [...host.querySelectorAll('strong')].find(item => item.textContent === name)!
    return host.querySelector<HTMLButtonElement>(`[role="switch"][aria-labelledby="${label.id}"]`)!
  }
  try {
    await render({})
    expect(toggle('Fast start').getAttribute('aria-checked')).toBe('true')
    await act(async () => toggle('Fast start').click())
    expect(change).toHaveBeenLastCalledWith(false)
    for (const settings of [
      { always_on_microphone: true }, { lazy_stream_close: true }, { selected_microphone: 'USB mic' },
      { fast_microphone_start: false },
    ]) {
      await render(settings)
      expect(toggle('Fast start').getAttribute('aria-checked')).toBe('false')
    }
    await act(async () => toggle('Fast start').click())
    expect(change).toHaveBeenLastCalledWith(true)
    expect(run).toHaveBeenCalledWith('fast_microphone_start', expect.any(Function), 'settings')
    const enabled = { fast_microphone_start: true }
    for (const phase of ['preparing', 'recording', 'streaming']) {
      await render(enabled, phase)
      for (const name of ['Fast start', 'Keep microphone open', 'Delay microphone close']) {
        expect(toggle(name).disabled).toBe(true)
      }
    }
    await render(enabled, 'idle', 'always_on_microphone')
    expect(toggle('Fast start').disabled).toBe(true)
    await render({ ...enabled, selected_microphone: 'USB mic' })
    expect(host.textContent).toContain('General → Microphone → System default')
    expect(toggle('Fast start').getAttribute('aria-checked')).toBe('true')
    await act(async () => toggle('Fast start').click())
    expect(change).toHaveBeenLastCalledWith(false)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
