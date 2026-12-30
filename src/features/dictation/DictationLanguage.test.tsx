// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { DictationController } from '../../app/useIslandApp'
import type { AppSettings, ModelInfo } from '../../shared/lib/dictationTypes'
import { tinyAsr, tinyAsrFrench, tinyAsrPacks } from '../../stories/dictationFixtures'
import { DictationLanguage } from './DictationLanguage'

function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const exclude = vi.fn().mockResolvedValue(null)
  const run = vi.fn(async (_id: string, action: () => Promise<unknown>) => { await action() })
  const render = async (settings: AppSettings = {}, model: ModelInfo = tinyAsr, locale: 'ru' | 'en' = 'ru') => {
    const controller = {
      data: { settings }, api: { changeTinyasrExcludedLanguages: exclude }, run,
    } as unknown as DictationController
    await act(async () => root.render(<DictationLanguage controller={controller} model={model} locale={locale} />))
  }
  const boxes = () => [...host.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')]
  const checked = () => boxes().filter(box => box.getAttribute('aria-checked') === 'true').map(box => box.textContent)
  return { host, render, boxes, checked, exclude, run, unmount: () => act(async () => root.unmount()) }
}

afterEach(() => vi.unstubAllGlobals())

it('saves the exclusions for one pack, blocks stale clicks and keeps the last language enabled', async () => {
  const { host, render, boxes, checked, exclude, run, unmount } = setup()
  try {
    await render()
    expect(checked()).toEqual(['английский', 'русский', 'украинский'])
    await act(async () => { boxes()[2].click(); boxes()[0].click() })
    expect(exclude).toHaveBeenCalledOnce()
    expect(exclude).toHaveBeenCalledWith(tinyAsr.id, ['uk'])
    expect(run).toHaveBeenCalledWith('tinyasr-languages', expect.any(Function), 'settings')
    const settings = { selected_language: 'auto', tinyasr_excluded_languages: { [tinyAsr.id]: ['uk'] } }
    await render(settings)
    expect(checked()).toEqual(['английский', 'русский'])
    await act(async () => boxes()[0].click())
    expect(exclude).toHaveBeenLastCalledWith(tinyAsr.id, ['en', 'uk'])
    await render({ tinyasr_excluded_languages: { [tinyAsr.id]: ['en', 'uk'] } })
    expect(boxes()[1].disabled).toBe(true)
    expect(host.textContent).toContain('Оставьте хотя бы один язык.')
    await act(async () => boxes()[2].click())
    expect(exclude).toHaveBeenLastCalledWith(tinyAsr.id, ['en'])
    await render(settings, tinyAsrFrench, 'en')
    expect(checked()).toEqual(['French', 'German'])
    expect(host.textContent).toContain('Languages for auto-detection')
  } finally { await unmount() }
})

it('allows an explicit language even when excluded and shows choices again for an unsupported preference', async () => {
  const { host, render, boxes, checked, unmount } = setup()
  try {
    const saved = { tinyasr_excluded_languages: { [tinyAsr.id]: ['uk'] } }
    await render({ ...saved, selected_language: 'uk' })
    expect(boxes()).toHaveLength(0)
    expect(host.textContent).toContain('украинский')
    await render({ ...saved, selected_language: 'de' })
    expect(checked()).toEqual(['английский', 'русский'])
    await render({ ...saved, selected_language: 'ru-RU' })
    expect(boxes()).toHaveLength(0)
    expect(host.textContent).toContain('русский')
  } finally { await unmount() }
})

it('omits script variants and only offers the filter for multiple TinyASR detection candidates', async () => {
  const { render, boxes, checked, unmount } = setup()
  try {
    await render({}, { ...tinyAsr, engine_type: 'TranscribeCpp' })
    expect(boxes()).toHaveLength(0)
    for (const id of ['tinyasr-ja', 'tinyasr-zh']) {
      await render({}, tinyAsrPacks.find(pack => pack.id === id)!)
      expect(boxes()).toHaveLength(0)
    }
    await render({}, tinyAsrPacks.find(pack => pack.supported_languages.includes('uz-Cyrl'))!, 'en')
    expect(checked()).toEqual(['Uzbek', 'English'])
  } finally { await unmount() }
})

it('lets the user restore a language if the stored list excludes every candidate', async () => {
  const { render, boxes, checked, exclude, unmount } = setup()
  try {
    await render({ tinyasr_excluded_languages: { [tinyAsr.id]: ['en', 'ru', 'uk', 'stale'] } })
    expect(checked()).toHaveLength(0)
    await act(async () => boxes()[1].click())
    expect(exclude).toHaveBeenCalledWith(tinyAsr.id, ['en', 'uk'])
  } finally { await unmount() }
})
