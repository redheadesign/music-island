// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { DictationController } from '../../app/useIslandApp'
import type { DictationStatus } from '../../shared/lib/dictationTypes'
import { dictationModels, dictationSettings, gigaamRnnt, tinyAsr, tinyAsrFrench, tinyAsrPacks } from '../../stories/dictationFixtures'
import { DictationModels } from './DictationModels'

it('edits detection languages on each installed TinyASR card independently', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  const ja = tinyAsrPacks.find(pack => pack.id === 'tinyasr-ja')!
  const models = [tinyAsr, tinyAsrFrench, ja].map(model => ({ ...model, is_downloaded: true }))
  const exclude = vi.fn().mockResolvedValue(null)
  const setLanguage = vi.fn().mockResolvedValue(null)
  const render = async (selected_language: string, busy: string | null = null) => {
    const settings = { selected_model: tinyAsr.id, selected_language, tinyasr_excluded_languages: { [tinyAsr.id]: ['uk'] } }
    const controller = {
      data: { models, settings }, busy, progress: {},
      api: { changeTinyasrExcludedLanguages: exclude, changeSelectedLanguageSetting: setLanguage },
      run: async (_id: string, action: () => Promise<unknown>) => { await action() },
    } as unknown as DictationController
    await act(async () => root.render(<DictationModels controller={controller} locale="ru" />))
  }
  const card = (name: string) => host.querySelector<HTMLElement>(`article[aria-label="${name}"]`)!
  const boxes = (name: string) => [...card(name).querySelectorAll<HTMLButtonElement>('[role="checkbox"]')]
  try {
    await render('auto')
    expect(boxes(tinyAsr.name).map(box => box.getAttribute('aria-checked'))).toEqual(['true', 'true', 'false'])
    expect(boxes(tinyAsrFrench.name)).toHaveLength(2)
    expect(boxes(ja.name)).toHaveLength(0)
    await act(async () => boxes(tinyAsr.name)[0].click())
    expect(exclude).toHaveBeenLastCalledWith(tinyAsr.id, ['en', 'uk'])
    await act(async () => boxes(tinyAsrFrench.name)[1].click())
    expect(exclude).toHaveBeenLastCalledWith(tinyAsrFrench.id, ['de'])
    expect(setLanguage).not.toHaveBeenCalled()
    await render('auto', 'tinyasr-languages')
    expect(boxes(tinyAsrFrench.name).every(box => box.disabled)).toBe(true)

    await render('ru')
    expect(boxes(tinyAsr.name).every(box => box.disabled)).toBe(true)
    const enable = [...card(tinyAsr.name).querySelectorAll('button')].find(button => button.textContent === 'Включить автоопределение')!
    await act(async () => enable.click())
    expect(setLanguage).toHaveBeenCalledWith('auto')
    expect(exclude).toHaveBeenCalledTimes(2)
  } finally { await act(async () => root.unmount()) }
})

it('protects the current recording while leaving downloads and other installed files available', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  const models = [{ ...gigaamRnnt, is_downloaded: true }, ...dictationModels.map((m, i) => ({ ...m, is_downloaded: i === 0 }))]
  const render = async (phase: DictationStatus['phase']) => {
    const controller = { data: { models, status: { phase }, settings: { ...dictationSettings, selected_model: gigaamRnnt.id } },
      api: {}, progress: {}, run: vi.fn() } as unknown as DictationController
    await act(async () => root.render(<DictationModels controller={controller} locale="ru" />))
  }
  const button = (text: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent === text)!
  const remove = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="Удалить модель ${name}"]`)!
  try {
    for (const phase of ['preparing', 'recording', 'streaming', 'transcribing'] as const) {
      await render(phase)
      expect(button('Использовать').disabled).toBe(true)
      expect(remove(gigaamRnnt.name).disabled).toBe(true)
      expect(remove(models[1].name).disabled).toBe(false)
      expect(button('Скачать').disabled).toBe(false)
    }
    await render('processing')
    expect(button('Использовать').disabled).toBe(false)
    expect(remove(gigaamRnnt.name).disabled).toBe(false)
  } finally {
    await act(async () => root.unmount())
  }
})
