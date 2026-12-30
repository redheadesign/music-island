import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test'
import { DictationSettings } from '../../features/dictation/DictationSettings'
import type { DictationController } from '../../app/useIslandApp'
import { useDictationController } from '../../app/dictation/useDictationController'
import { dictationApi, resetDictationPreview } from '../mocks/dictationApi'
import { dictationModels, dictationSettings, gigaamRnnt, gigaamV4, gigaamV4Compact, parakeetEnglish, tinyAsr, tinyAsrFrench, tinyAsrPacks } from '../dictationFixtures'
import { useState, type ComponentProps } from 'react'
import { defaultDictationAppearance } from '../../shared/lib/dictationAppearance'
import { getDefaultConfig } from '../../app/tauriApi'
import { withUiPrefs } from '../../shared/lib/uiPrefs'
function DictationWorkshop({ args }: { args: ComponentProps<typeof DictationSettings> }) {
  const [appearance, setAppearance] = useState(args.appearance ?? defaultDictationAppearance)
  const [config, setConfig] = useState(() => args.config ?? getDefaultConfig())
  const [showLatestMessage, setShowLatestMessage] = useState(args.showLatestMessage ?? false)
  const [words, setWords] = useState(args.controller.data?.settings.custom_words ?? [])
  const [threshold, setThreshold] = useState(args.controller.data?.settings.word_correction_threshold ?? .8)
  const [processing, setProcessing] = useState(Boolean(args.controller.data?.settings.post_process_enabled))
  const c = args.controller
  const editable = c.data && (args.page === 'dictionary' || args.page === 'processing') ? {
    ...c,
    data: { ...c.data, settings: { ...c.data.settings, custom_words: words, word_correction_threshold: threshold, post_process_enabled: processing } },
    api: {
      ...c.api,
      changeWordCorrectionThresholdSetting: async (value: number) => { setThreshold(value); return null },
      updateCustomWords: async (value: string[]) => { setWords(value); return null },
      changePostProcessEnabledSetting: async (value: boolean) => { setProcessing(value); return null },
    },
  } : c
  return <div className="settings-panel" data-reduced-motion={args.reducedMotion || undefined} style={{ padding: 'var(--space-6-5)', background: 'var(--surface-canvas)' }}><DictationSettings {...args} controller={editable}
    config={config} onConfigChange={setConfig}
    appearance={appearance} onAppearanceChange={next => {
      setAppearance(next)
      setConfig(current => withUiPrefs(current, { dictationAppearance: next }))
    }}
    showLatestMessage={showLatestMessage} onShowLatestMessage={args.onShowLatestMessage ? (checked) => { setShowLatestMessage(checked); args.onShowLatestMessage?.(checked) } : undefined} /></div>
}
const controller: DictationController = { enabled: true, api: dictationApi, busy: null, error: null, progress: {}, enable: fn(async () => {}), disable: fn(async () => {}), loadMoreHistory: fn(async () => {}), refresh: fn(async () => {}), run: fn(async (_id, action) => { await action() }), data: { settings: dictationSettings, models: [gigaamRnnt, parakeetEnglish, gigaamV4, gigaamV4Compact, ...tinyAsrPacks, ...dictationModels], history: [], microphones: [{ index: '0', name: 'Microphone (USB Audio)', is_default: true }], path: 'C:\\Users\\User\\AppData\\Roaming\\Music Island\\dictation' } }
const meta = {
  title: 'Screens/Dictation', component: DictationSettings,
  args: { controller, page: 'models', locale: 'ru', onEnable: fn(async () => {}), onPage: fn() },
  parameters: { settingsPreviewScene: true, workshop: { width: 720, note: 'Каталог Handy 0.9.7. Здесь загрузки и запись заменены локальными примерами.' } },
  render: (args, context) => <DictationWorkshop key={context.id} args={args} />,
} satisfies Meta<typeof DictationSettings>
export default meta
type Story = StoryObj<typeof meta>
export const Models: Story = { name: 'Модели · русский язык' }
const detectionGroup = { name: 'Языки автоопределения' }
async function prepareTinyAsr() {
  resetDictationPreview(tinyAsrPacks.map(pack => ({ ...pack, is_downloaded: pack.id === tinyAsr.id })), tinyAsr.id)
  await dictationApi.setActiveModel(tinyAsr.id)
}
function InteractiveSettings(args: ComponentProps<typeof DictationSettings>) {
  const controller = useDictationController(true, true)
  return <DictationWorkshop args={{ ...args, controller }} />
}
async function keepEnglishAndRussian(container: HTMLElement) {
  const languages = within(await within(container).findByRole('group', detectionGroup))
  const english = languages.getByRole('checkbox', { name: /английский/i })
  const russian = languages.getByRole('checkbox', { name: /русский/i })
  const ukrainian = languages.getByRole('checkbox', { name: /украинский/i })
  await expect(russian).toBeChecked()
  await expect(english).toBeChecked()
  await expect(ukrainian).toBeChecked()
  await userEvent.click(ukrainian)
  await waitFor(() => expect(ukrainian).not.toBeChecked())
  await waitFor(() => expect(english).toBeEnabled())
  await userEvent.click(english)
  await waitFor(() => expect(english).not.toBeChecked())
  await waitFor(() => expect(english).toBeEnabled())
  await expect(russian).toBeDisabled()
  await userEvent.click(english)
  await waitFor(() => expect(russian).toBeEnabled())
  await expect(english).toBeChecked()
  await expect((await dictationApi.getAppSettings()).tinyasr_excluded_languages?.[tinyAsr.id]).toEqual(['uk'])
}
export const TinyAsrCardLanguages: Story = {
  name: 'TinyASR · выбор языков в карточке установленной модели',
  parameters: { workshop: { width: 666 } },
  beforeEach: prepareTinyAsr,
  render: InteractiveSettings,
  play: async ({ canvasElement }) => {
    const card = await within(canvasElement).findByRole('article', { name: tinyAsr.name })
    await expect(card).toHaveTextContent('В памяти')
    await keepEnglishAndRussian(card)
    await expect(within(card).getByRole('button', { name: 'Другие языки TinyASR' })).toBeEnabled()
    await expect(card).toHaveTextContent('Выбрана')
  },
}
export const TinyAsrCardNarrow: Story = {
  name: 'TinyASR · возврат к автоопределению в узкой карточке',
  parameters: { workshop: { width: 420 } },
  beforeEach: async () => {
    await prepareTinyAsr()
    await dictationApi.changeTinyasrExcludedLanguages(tinyAsr.id, ['uk'])
    await dictationApi.changeSelectedLanguageSetting('ru')
  },
  render: InteractiveSettings,
  play: async ({ canvasElement }) => {
    const card = await within(canvasElement).findByRole('article', { name: tinyAsr.name })
    const enable = within(card).getByRole('button', { name: 'Включить автоопределение' })
    await expect(within(card).getByRole('checkbox', { name: /русский/i })).toBeDisabled()
    await userEvent.click(enable)
    await waitFor(() => expect(enable).not.toBeInTheDocument())
    await expect((await dictationApi.getAppSettings()).selected_language).toBe('auto')
    const languages = within(await within(card).findByRole('group', detectionGroup))
    await waitFor(() => expect(languages.getByRole('checkbox', { name: /русский/i })).toBeEnabled())
    await expect(languages.getByRole('checkbox', { name: /украинский/i })).not.toBeChecked()
    await canvasElement.ownerDocument.fonts.ready
    for (const box of languages.getAllByRole('checkbox')) {
      await expect(box).toBeVisible()
      await expect(box.getBoundingClientRect().right).toBeLessThanOrEqual(card.getBoundingClientRect().right + 1)
    }
  },
}
export const TinyAsrAutoLanguages: Story = {
  name: 'TinyASR · автоопределение русского и английского',
  args: { page: 'general' },
  parameters: { workshop: { width: 420 } },
  beforeEach: prepareTinyAsr,
  render: InteractiveSettings,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await keepEnglishAndRussian(canvasElement)

    const picker = canvas.getByRole('button', { name: 'Язык речи' })
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(picker)
    await userEvent.click(await body.findByRole('option', { name: /русский/i }))
    await waitFor(() => expect(canvas.queryByRole('group', detectionGroup)).not.toBeInTheDocument())
    await waitFor(() => expect(picker).toBeEnabled())
    await userEvent.click(picker)
    await userEvent.click(await body.findByRole('option', { name: 'Определять' }))
    const restored = within(await canvas.findByRole('group', detectionGroup))
    await expect(restored.getByRole('checkbox', { name: /украинский/i })).not.toBeChecked()
  },
}
const chinese = tinyAsrPacks.find(pack => pack.id === 'tinyasr-zh')!
export const TinyAsrScripts: Story = {
  name: 'TinyASR · выбор китайской письменности',
  args: {
    page: 'general',
    controller: {
      ...controller,
      data: {
        ...controller.data!,
        models: [{ ...chinese, is_downloaded: true }],
        settings: { ...dictationSettings, selected_model: chinese.id, selected_language: 'zh-Hant' },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const picker = await within(canvasElement).findByRole('button', { name: 'Язык речи' })
    await expect(picker).toHaveTextContent(new Intl.DisplayNames(['ru'], { type: 'language' }).of('zh-Hant')!)
  },
}
const downloadTinyAsr = fn(dictationApi.downloadModel)
export const TinyAsrDownload: Story = {
  name: 'TinyASR · выбор и скачивание языкового пакета',
  args: {
    controller: {
      ...controller,
      api: { ...dictationApi, downloadModel: downloadTinyAsr },
      data: { ...controller.data!, models: [gigaamV4, gigaamV4Compact, parakeetEnglish, ...tinyAsrPacks] },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const pack = await canvas.findByRole('article', { name: tinyAsr.name })
    await expect(canvas.getAllByRole('article')[0]).toBe(pack)
    await expect(canvas.getAllByRole('article', { name: /TinyASR/ })).toHaveLength(1)
    await expect(pack).toHaveTextContent('Рекомендовано для русского')
    await expect(pack).toHaveTextContent('33 МБ')
    await expect(within(pack).queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(within(pack).getByRole('button', { name: 'Языковой пакет TinyASR' }))
    await expect(body.getAllByRole('option')).toHaveLength(tinyAsrPacks.length)
    await userEvent.click(body.getByRole('option', { name: 'Французский, немецкий' }))
    const french = await canvas.findByRole('article', { name: tinyAsrFrench.name })
    await expect(french).toHaveTextContent('Рекомендовано · Французский')
    await userEvent.click(within(french).getByRole('button', { name: 'Скачать' }))
    const dialog = await body.findByRole('dialog', { name: 'Скачать модель?' })
    await expect(dialog).toHaveTextContent('Французский, немецкий')
    await expect(dialog).toHaveTextContent('32 МБ')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Условия модели · Apache-2.0' })).toBeVisible())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Скачать' }))
    await expect(downloadTinyAsr).toHaveBeenCalledWith(tinyAsrFrench.id)
  },
}
export const TinyAsrAnotherPack: Story = {
  name: 'TinyASR · добавить язык к установленной модели',
  args: {
    controller: {
      ...controller,
      data: {
        ...controller.data!,
        models: tinyAsrPacks.map(pack => ({ ...pack, is_downloaded: pack.id === tinyAsr.id })),
        settings: { ...dictationSettings, selected_model: tinyAsr.id },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const installed = await canvas.findByRole('article', { name: tinyAsr.name })
    await userEvent.click(within(installed).getByRole('button', { name: 'Другие языки TinyASR' }))
    await expect(body.getAllByRole('option')).toHaveLength(tinyAsrPacks.length - 1)
    await userEvent.click(body.getByRole('option', { name: 'Французский, немецкий' }))
    const dialog = await body.findByRole('dialog', { name: 'Скачать модель?' })
    await expect(dialog).toHaveTextContent(tinyAsrFrench.name)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Скачать' }))
    await waitFor(() => expect(canvas.getByRole('article', { name: tinyAsrFrench.name })).toBeVisible())
    await expect(installed).toHaveTextContent('Выбрана')
  },
}
const selectTinyAsr = fn(dictationApi.setActiveModel)
export const TinyAsrInstalled: Story = {
  name: 'TinyASR · два пакета установлены, выбрана другая модель',
  args: {
    locale: 'en',
    controller: {
      ...controller,
      api: { ...dictationApi, setActiveModel: selectTinyAsr },
      data: {
        ...controller.data!,
        models: [tinyAsr, tinyAsrFrench, gigaamV4Compact].map(model => ({ ...model, is_downloaded: true })),
        settings: { ...dictationSettings, selected_model: gigaamV4Compact.id },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const cards = await canvas.findAllByRole('article')
    await expect(cards[0]).toHaveTextContent('Selected')
    await expect(cards[0]).toHaveAccessibleName(gigaamV4Compact.name)
    await expect(cards[1]).toHaveTextContent('Recommended for English')
    const french = within(canvas.getByRole('article', { name: tinyAsrFrench.name }))
    await expect(french.getByRole('checkbox', { name: /French/i })).toBeChecked()
    await expect(french.getByRole('checkbox', { name: /German/i })).toBeChecked()
    await userEvent.click(french.getByRole('button', { name: 'Use model' }))
    await expect(selectTinyAsr).toHaveBeenCalledWith(tinyAsrFrench.id)
  },
}
const downloadGigaam = fn(dictationApi.downloadModel)
export const GigaAMDownload: Story = {
  name: 'Потоковая модель GigaAM-v4 в каталоге',
  args: {
    controller: {
      ...controller,
      api: { ...dictationApi, downloadModel: downloadGigaam },
      data: {
        ...controller.data!,
        models: [gigaamRnnt, parakeetEnglish, gigaamV4, gigaamV4Compact],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const card = await canvas.findByRole('article', { name: gigaamV4.name })
    await expect(canvas.getAllByRole('article')[0]).toBe(card)
    await expect(within(card).queryByText(/Рекомендовано/)).not.toBeInTheDocument()
    await expect(within(canvas.getByRole('article', { name: gigaamRnnt.name })).queryByText('Рекомендовано для русского')).not.toBeInTheDocument()
    const live = within(card).getByRole('switch', { name: 'Версия с текстом во время записи' })
    await expect(live).not.toBeChecked()
    await expect(card).toHaveTextContent('255 МБ')
    await expect(live).toHaveAccessibleDescription(/966 МБ/)
    await userEvent.click(within(card).getByRole('button', { name: 'Скачать' }))
    const dialogs = within(canvasElement.ownerDocument.body)
    const compactDialog = await dialogs.findByRole('dialog', { name: 'Скачать модель?' })
    await expect(compactDialog).toHaveTextContent('Компактная · 255 МБ')
    await userEvent.click(within(compactDialog).getByRole('button', { name: 'Скачать' }))
    await expect(downloadGigaam).toHaveBeenCalledWith(gigaamV4Compact.id)
    await userEvent.click(live)
    await expect(live).toBeChecked()
    await expect(card).toHaveTextContent('1,22 ГБ')
    await userEvent.click(within(card).getByRole('button', { name: 'Скачать' }))
    const confirm = await dialogs.findByRole('dialog', { name: 'Скачать модель?' })
    await expect(confirm).toHaveTextContent('С текстом во время записи · 1,22 ГБ')
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Условия модели · MIT' })).toBeVisible())
    await userEvent.click(within(confirm).getByRole('button', { name: 'Скачать' }))
    await expect(downloadGigaam).toHaveBeenCalledWith(gigaamV4.id)
  },
}
const selectGigaam = fn(dictationApi.setActiveModel)
const deleteGigaam = fn(dictationApi.deleteModel)
export const GigaAMReuse: Story = {
  name: 'GigaAM-v4 · компактная из скачанной потоковой',
  args: { controller: { ...controller, data: { ...controller.data!, models: [gigaamV4Compact, { ...gigaamV4, is_downloaded: true }] } } },
  play: async ({ canvasElement }) => {
    const card = within(await within(canvasElement).findByRole('article', { name: gigaamV4.name }))
    const live = card.getByRole('switch', { name: 'Версия с текстом во время записи' })
    await expect(live).toBeChecked()
    await userEvent.click(live)
    await userEvent.click(card.getByRole('button', { name: 'Скачать' }))
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Скачать модель?' })
    await expect(dialog).toHaveTextContent('Компактная · 255 МБ')
    await expect(dialog).toHaveTextContent('Дополнительная загрузка · 0 Б')
    await userEvent.keyboard('{Escape}')
  },
}

export const GigaAMInstalled: Story = {
  name: 'GigaAM-v4 · обе версии скачаны',
  args: {
    controller: {
      ...controller,
      api: { ...dictationApi, setActiveModel: selectGigaam, deleteModel: deleteGigaam },
      data: {
        ...controller.data!,
        models: [gigaamV4Compact, gigaamV4].map(model => ({ ...model, is_downloaded: true })),
        settings: { ...dictationSettings, selected_model: gigaamV4.id },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(await within(canvasElement).findByRole('article', { name: gigaamV4.name }))
    const live = card.getByRole('switch', { name: 'Версия с текстом во время записи' })
    await expect(live).toBeChecked()
    await waitFor(() => expect(card.getByText('Выбрана')).toBeVisible())
    await userEvent.click(live)
    await expect(card.queryByText('Выбрана')).not.toBeInTheDocument()
    await userEvent.click(card.getByRole('button', { name: 'Использовать' }))
    await expect(selectGigaam).toHaveBeenCalledWith(gigaamV4Compact.id)
    await userEvent.click(card.getByRole('button', { name: /Удалить модель/ }))
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Удалить модель?' })
    await expect(dialog).toHaveTextContent('Компактная · 255 МБ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    await expect(deleteGigaam).toHaveBeenCalledWith(gigaamV4Compact.id)
  },
}
export const FloatingCatalog: Story = {
  ...Models,
  name: 'карточки моделей',
  globals: { interfaceTheme: 'glass', locale: 'ru' },
  play: async ({ canvasElement }) => {
    const models = await within(canvasElement).findAllByRole('article')
    await expect(models.length).toBeGreaterThan(1)
    for (const card of models) {
      const style = getComputedStyle(card)
      await expect(style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
      await expect(parseFloat(style.paddingInlineStart)).toBeGreaterThan(12)
      await expect(within(card).getByRole('heading')).toHaveTextContent(card.getAttribute('aria-label')!)
      await expect(within(card).getAllByRole('button').length).toBeGreaterThan(0)
    }
    const catalog = within(canvasElement).getByRole('region', { name: 'Каталог' })
    await expect(catalog).toContainElement(models[models.length - 1])
  },
}

export const CatalogCardsNarrow: Story = {
  ...FloatingCatalog,
  name: 'Карточки моделей · узкое окно',
  parameters: { workshop: { width: 420 } },
}

export const TinyAsrNarrow: Story = {
  name: 'TinyASR · длинный список языков в узком окне',
  parameters: { workshop: { width: 420 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const checkDownload = async (name: string) => {
      const card = await canvas.findByRole('article', { name })
      const button = within(card).getByRole('button', { name: 'Скачать' })
      await expect(button).toBeVisible()
      const padding = parseFloat(getComputedStyle(card).paddingRight)
      await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(card.getBoundingClientRect().right - padding + 1)
      return card
    }
    await canvas.findByRole('article', { name: tinyAsr.name })
    await canvasElement.ownerDocument.fonts.ready
    const card = await checkDownload(tinyAsr.name)
    await userEvent.click(within(card).getByRole('button', { name: 'Языковой пакет TinyASR' }))
    await userEvent.click(body.getByRole('option', { name: /нидерландский/i }))
    await checkDownload('TinyASR NL / SV / NO / DA / IS / AF')
  },
}

export const ModelSearch: Story = {
  ...Models,
  name: 'однотонный поиск моделей',
  globals: { interfaceTheme: 'glass', locale: 'ru' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const input = canvas.getByRole('searchbox', { name: 'Найти модель' })
    const field = input.closest('.ui-search')!
    await expect(getComputedStyle(field).backgroundImage).toBe('none')
    await expect(getComputedStyle(field).backdropFilter).toBe('none')
    await userEvent.type(input, 'Whisper')
    await expect(input).toHaveValue('Whisper')
    await expect(getComputedStyle(field).outlineStyle).toBe('solid')
    await expect(getComputedStyle(field, '::before').content).toBe('none')
    await userEvent.click(canvas.getByRole('button', { name: 'Очистить поиск' }))
    await expect(input).toHaveValue('')
    await expect(input).toHaveFocus()
  },
}
export const ModelsNarrow: Story = { name: 'Модели · узкое окно', parameters: { workshop: { width: 420 } } }
export const LanguageFilter: Story = { name: 'Модели · фильтр по языкам', play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const trigger = canvas.getByRole('button', { name: 'Фильтр по языкам каталога' })
  await expect(canvas.queryByRole('switch', { name: 'Показать все языки' })).not.toBeInTheDocument()
  await userEvent.click(trigger)
  const body = within(document.body)
  const options = body.getAllByRole('menuitemcheckbox')
  await expect(options[0]).toHaveTextContent('Английский')
  await expect(options[1]).toHaveTextContent('Русский')
  await userEvent.click(body.getByRole('menuitemcheckbox', { name: 'Английский' }))
  await expect(canvas.getByRole('article', { name: parakeetEnglish.name })).toBeVisible()
  await userEvent.click(body.getByRole('menuitemcheckbox', { name: 'Русский' }))
  await expect(canvas.queryByRole('article', { name: gigaamRnnt.name })).not.toBeInTheDocument()
  await expect(canvas.getByRole('article', { name: 'Whisper Small' })).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect(body.queryByRole('menu')).not.toBeInTheDocument()
  await expect(trigger).toHaveFocus()
  await userEvent.click(trigger)
} }
const readyController: DictationController = {
  ...controller,
  data: { ...controller.data!, models: [{ ...gigaamRnnt, is_downloaded: true }, ...dictationModels],
    settings: { ...dictationSettings, selected_model: gigaamRnnt.id } },
}
export const General: Story = { name: 'Микрофон и сочетание', args: { page: 'general', controller: readyController } }
export const PinnedRecorderPreview: Story = {
  name: 'Капсула при прокрутке · узкое окно',
  args: { ...General.args, config: withUiPrefs(getDefaultConfig(), { interfaceTheme: 'classic' }) },
  parameters: { workshop: { width: 420 } },
  render: (args) => <div data-settings-scroll style={{ overflowY: 'auto', height: 380 }}>
    <DictationWorkshop args={args} />
  </div>,
  play: async ({ canvasElement }) => {
    const scroll = canvasElement.querySelector<HTMLElement>('[data-settings-scroll]')!
    const dock = canvasElement.querySelector<HTMLElement>('.dictation-preview__dock')!
    const capsule = dock.querySelector<HTMLElement>('.dictation-overlay')!
    const renderer = dock.querySelector('canvas')
    const glass = within(canvasElement).getByRole('radio', { name: 'Стекло' })
    scroll.scrollTop += glass.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 90
    await waitFor(() => expect(dock).toHaveAttribute('data-pinned'))
    const top = scroll.getBoundingClientRect().top
    await expect(capsule.getBoundingClientRect().top).toBeGreaterThanOrEqual(top)
    await expect(capsule.getBoundingClientRect().bottom).toBeLessThanOrEqual(top + 72)
    await expect(getComputedStyle(dock).pointerEvents).toBe('none')
    const control = glass.getBoundingClientRect()
    await expect(glass.contains(document.elementFromPoint(control.x + control.width / 2, control.y + control.height / 2))).toBe(true)
    await userEvent.click(glass)
    await expect(capsule).toHaveAttribute('data-material', 'glass')
    await expect(dock.querySelector('canvas')).toBe(renderer)
    scroll.scrollTop = 0
    await waitFor(() => expect(dock).not.toHaveAttribute('data-pinned'))
    await expect(dock.querySelector('.dictation-overlay')).toBe(capsule)
  },
}
export const AdvancedCapsuleSurface: Story = {
  name: 'Капсула · покомпонентная настройка',
  args: { ...General.args, config: withUiPrefs(getDefaultConfig(), {
    developerMode: true, glassAdvancedEnabled: true, interfaceTheme: 'glass',
  }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('switch', { name: 'Продвинутые настройки' })).toBeChecked()
    await expect(canvas.queryByText('Заливка прогресса')).toBeNull()
    await userEvent.click(canvas.getByText('Кнопки капсулы'))
    const controls = within(await canvas.findByRole('group', { name: 'Кнопки капсулы' }))
    const frost = controls.getByRole('slider', { name: 'Размытие' })
    await fireEvent.change(frost, { target: { value: '9.5' } })
    await expect(frost).toHaveValue('9.5')
    await userEvent.click(controls.getByRole('button', { name: 'Сбросить «Размытие»' }))
    await expect(frost).toHaveValue('6.4')
    await userEvent.click(canvas.getByText('Корпус капсулы'))
    const body = within(await canvas.findByRole('group', { name: 'Корпус капсулы' }))
    await expect(body.queryByRole('slider', { name: 'Толщина кромки' })).toBeNull()
    body.getByRole('slider', { name: 'Размытие' }).scrollIntoView({ block: 'center' })
  },
}
export const IndependentCapsuleMaterial: Story = {
  name: 'Лиса · независимое стекло капсулы',
  args: { ...General.args, reducedMotion: true, config: withUiPrefs(getDefaultConfig(), { interfaceTheme: 'classic', glassMaterial: { frost: 62 } }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const modes = within(canvas.getByRole('group', { name: 'Материал капсулы' }))
    const capsule = canvasElement.querySelector<HTMLElement>('.dictation-preview .dictation-overlay')!
    const match = modes.getByRole('radio', { name: 'Как у островка' })
    const glass = modes.getByRole('radio', { name: 'Стекло' })
    await expect(match).toBeChecked()
    await expect(capsule).toHaveAttribute('data-material', 'classic')
    await userEvent.click(glass)
    await expect(capsule).toHaveAttribute('data-material', 'glass')
    await userEvent.click(canvas.getByText('Параметры стекла'))
    const frost = canvas.getByRole('slider', { name: 'Размытие фона' })
    await expect(frost).toHaveValue('62')
    await fireEvent.change(frost, { target: { value: '17' } })
    await expect(capsule.style.getPropertyValue('--glass-frost-strength')).toBe('0.17')
    await userEvent.click(match)
    await expect(capsule).toHaveAttribute('data-material', 'classic')
    await expect(canvas.queryByRole('slider', { name: 'Размытие фона' })).toBeNull()
    await userEvent.click(glass)
    await expect(capsule.style.getPropertyValue('--glass-frost-strength')).toBe('0.17')
  },
}
export const GeneralNeedsModel: Story = { name: 'Основное · требуется модель', args: { page: 'general' } }
export const WaveTheme: Story = { name: 'Тема · волны и оптический материал', args: { page: 'general', appearance: { ...defaultDictationAppearance, theme: 'wave', palette: 'prism' } } }
export const WaveWhite: Story = { name: 'Волны · белый цвет', args: { page: 'general', appearance: { ...defaultDictationAppearance, theme: 'wave', palette: 'white' } } }
export const PixelTheme: Story = { name: 'Лиса · акцент приложения', args: { page: 'general', appearance: { ...defaultDictationAppearance, theme: 'pixels' } } }
export const FoxTheme: Story = { name: 'Тема · пиксельная лиса', args: { page: 'general', appearance: { ...defaultDictationAppearance, theme: 'pixels', palette: 'ember' } } }
export const FoxWhite: Story = { ...FoxTheme, name: 'Лиса · белый цвет', args: { ...FoxTheme.args, appearance: { ...defaultDictationAppearance, theme: 'pixels', palette: 'white' } } }
export const HoldPreview: Story = { ...FoxTheme, name: 'Удержание · превью без кнопок', args: { ...FoxTheme.args, controller: { ...controller, data: { ...controller.data!, settings: { ...dictationSettings, shortcut_activation: 'push_to_talk' } } } } }
export const ThemesNarrow: Story = { ...FoxTheme, name: 'Выбор тем · узкое окно', parameters: { workshop: { width: 420 } } }
export const ThemesReducedMotion: Story = { ...FoxTheme, name: 'Выбор тем · без движения', args: { ...FoxTheme.args, reducedMotion: true } }
export const ThemeSwitching: Story = { name: 'Темы · переключение и настройки', args: { page: 'general', reducedMotion: true }, play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(canvas.queryByRole('heading', { name: 'Тема диктовки' })).not.toBeInTheDocument()
  await expect(canvas.getByRole('radiogroup', { name: 'Тема диктовки' })).toBeVisible()
  await userEvent.click(canvas.getByRole('radio', { name: 'Лиса' }))
  await expect(canvasElement.querySelector('.dictation-preview [data-character="fox"]')).not.toBeNull()
  await expect(canvas.queryByRole('button', { name: 'Персонаж' })).not.toBeInTheDocument()
  await expect(canvas.queryAllByRole('slider')).toHaveLength(0)
  await expect(canvas.queryByRole('radio', { name: 'Спектр' })).not.toBeInTheDocument()
  await userEvent.click(canvas.getByRole('radio', { name: 'Белый' }))
  await expect(canvas.getByRole('radio', { name: 'Белый' })).toBeChecked()
  await userEvent.click(canvas.getByRole('radio', { name: 'Сакура' }))
  await expect(canvas.getByRole('radio', { name: 'Сакура' })).toBeChecked()
  await userEvent.click(canvas.getByRole('radio', { name: 'Волны' }))
  await expect(canvas.getByRole('switch', { name: 'Цветные края волн' })).toBeVisible()
  await userEvent.click(canvas.getByRole('radio', { name: 'Лиса' }))
  await expect(canvas.getByRole('radio', { name: 'Сакура' })).toBeChecked()
  const artwork = within(canvas.getByRole('radiogroup', { name: 'Тема диктовки' }))
  await userEvent.click(artwork.getByRole('radio', { name: 'Классическая' }))
  await expect(canvas.queryByRole('radiogroup', { name: 'Цвет диктовки' })).not.toBeInTheDocument()
} }
export const History: Story = { name: 'История · пустое состояние', args: { page: 'history' } }
const historyExamples = [
  'Сверьте макеты с требованиями и подготовьте короткие итоги для команды.',
  'Обновить прототип перед встречей.',
  'Посмотреть, как работает новая настройка на узком экране.',
].map((transcription_text, index) => ({
  id: 100 - index, file_name: `preview-${index}.wav`, timestamp: 1794149400 - index * 1200, title: '',
  transcription_text, saved: index === 1, post_processed_text: null, post_process_prompt: null, post_process_requested: false,
}))
export const HistoryPopulated: Story = {
  name: 'История · карточки записей',
  args: { page: 'history', controller: { ...readyController, data: { ...readyController.data!, history: historyExamples } }, onShowLatestMessage: fn() },
}
const retryPreview = fn(async (_id: number) => null)
export const HistoryActions: Story = {
  ...HistoryPopulated,
  name: 'История · действия с записью',
  args: { ...HistoryPopulated.args, controller: { ...HistoryPopulated.args!.controller!,
    api: { ...readyController.api, retryHistoryEntryTranscription: retryPreview } } },
  play: async ({ canvasElement }) => {
    const first = within(canvasElement).getAllByRole('article')[0]
    await expect(first).toHaveTextContent(historyExamples[0].transcription_text)
    await userEvent.click(within(first).getByRole('button', { name: 'Распознать снова' }))
    await expect(retryPreview).toHaveBeenCalledWith(historyExamples[0].id)
  },
}
export const HistoryDeleteConfirmation: Story = {
  ...HistoryPopulated, name: 'История · подтверждение удаления записи',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getAllByRole('button', { name: 'Удалить запись' })[0]
    await userEvent.click(trigger)
    const dialog = await canvas.findByRole('dialog', { name: 'Удалить запись?' })
    await expect(within(dialog).getByRole('button', { name: 'Отмена' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    await expect(trigger).toHaveFocus()
    await expect(canvas.getAllByRole('article')).toHaveLength(historyExamples.length)
  },
}
export const HistoryLatestMessage: Story = {
  ...HistoryPopulated,
  name: 'История · настройка островка',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole('article')[0]).toHaveTextContent(historyExamples[0].transcription_text)
    const setting = canvas.getByRole('switch', { name: 'Последняя запись в островке' })
    await expect(setting).toHaveAccessibleDescription('Только при раскрытом островке.')
    await expect(setting).not.toBeChecked()
    await userEvent.click(setting)
    await expect(setting).toBeChecked()
    await expect(args.onShowLatestMessage).toHaveBeenCalledWith(true)
  },
}
export const Welcome: Story = { name: 'Первое включение', args: { controller: { ...controller, data: null } } }
export const Downloading: Story = { name: 'Загрузка · 48%', args: { controller: { ...controller, busy: `download:${dictationModels[0].id}`, progress: { [dictationModels[0].id]: 48 } } } }
export const DownloadError: Story = { name: 'Загрузка · ошибка сети', args: { controller: { ...controller, error: 'Нет соединения с сервером. Проверьте подключение.' } } }
export const English: Story = { name: 'Models · English', args: { locale: 'en' } }
export const Dictionary: Story = { name: 'Словарь', args: { page: 'dictionary' } }
export const DictionaryFields: Story = {
  ...Dictionary, name: 'поля и порог коррекции', globals: { interfaceTheme: 'glass', locale: 'ru' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: /^Свои слова$/ })
    const fillers = canvas.getByRole('textbox', { name: 'Свои слова-паразиты' })
    const threshold = canvas.getByRole<HTMLInputElement>('slider', { name: 'Порог коррекции' })
    await expect(getComputedStyle(field).backgroundImage).toBe('none')
    await expect(getComputedStyle(fillers).backgroundImage).toBe('none')
    await expect(getComputedStyle(field).backdropFilter).toBe('none')
    await expect(threshold).toHaveClass('range-slider')
    await expect(getComputedStyle(threshold).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    threshold.focus()
    await expect(threshold).toHaveFocus()
    fireEvent.change(threshold, { target: { value: '0.05' } })
    await expect(threshold.valueAsNumber).toBe(0.05)
    await expect(getComputedStyle(threshold).getPropertyValue('--range-fill')).toBe('5%')
  },
}
export const DictionaryAddWord: Story = {
  name: 'Словарь · редактирование списка',
  args: { page: 'dictionary' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: 'Свои слова' })
    await userEvent.clear(field)
    await userEvent.type(field, 'Вебвью{Enter}Гигаам{Enter}')
    await userEvent.tab()
    await expect(field).toHaveValue('Вебвью\nГигаам')
  },
}
export const PostProcessing: Story = { name: 'Обработка текста · выключена', args: { page: 'processing' } }
export const PostProcessingSetup: Story = {
  name: 'Обработка текста · раскрытие настроек',
  args: { page: 'processing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByText('Подключение', { exact: true })).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('switch', { name: 'Обработка с ИИ' }))
    await expect(canvas.getByText('Подключение', { exact: true })).toBeVisible()
    await expect(canvas.getByRole('group', { name: 'Диктовка с ИИ' })).toBeVisible()
  },
}
const changePreviewKey = fn(async (_id: string, _key: string) => null)
const changePreviewModel = fn(async (_id: string, _model: string) => null)
export const PostProcessingProvider: Story = {
  name: 'Обработка текста · подключение',
  args: { page: 'processing', controller: { ...readyController,
    api: { ...readyController.api, changePostProcessApiKeySetting: changePreviewKey,
      fetchPostProcessModels: async () => ['preview-model', 'another-model'], changePostProcessModelSetting: changePreviewModel },
    data: { ...readyController.data!, settings: { ...readyController.data!.settings, post_process_enabled: true,
      post_process_provider_id: 'preview', post_process_providers: [
        { id: 'preview', label: 'Preview', base_url: 'https://api.example.com/v1', models_endpoint: '/models' },
        { id: 'custom', label: 'Свой сервер', base_url: '', allow_base_url_edit: true },
      ],
      post_process_prompts: [{ id: 'clean', name: 'Очистить текст', prompt: '${output}' }, { id: 'summary', name: 'Краткий итог', prompt: '${output}' }],
      post_process_selected_prompt_id: 'clean' } },
  } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Очистить текст' })).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByRole('button', { name: 'Краткий итог' })).toHaveAttribute('aria-pressed', 'false')
    const configure = canvas.getByRole('button', { name: 'Настроить' })
    await userEvent.click(configure)
    const dialog = within(canvas.getByRole('dialog', { name: 'Подключение' }))
    await expect(dialog.getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-pressed', 'true')
    await expect(dialog.getByRole('button', { name: 'Свой сервер' })).toBeVisible()
    await expect(dialog.queryByRole('combobox')).not.toBeInTheDocument()
    await expect(dialog.getByLabelText('Ключ API', { selector: 'input' })).toHaveValue('')
    await userEvent.click(dialog.getByRole('button', { name: 'Удалить ключ' }))
    await expect(changePreviewKey).toHaveBeenCalledWith('preview', '')
    await userEvent.click(dialog.getByRole('button', { name: 'Загрузить список моделей' }))
    await userEvent.type(await dialog.findByRole('searchbox', { name: 'Найти модель ИИ' }), 'preview')
    await expect(dialog.queryByRole('button', { name: 'another-model' })).not.toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'preview-model' }))
    await expect(changePreviewModel).toHaveBeenCalledWith('preview', 'preview-model')
    await userEvent.click(dialog.getByRole('button', { name: 'Готово' }))
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument()
    await expect(configure).toHaveFocus()
  },
}
export const Advanced: Story = { name: 'Дополнительные параметры', args: { page: 'advanced' } }
export const FastMicrophoneStart: Story = {
  name: 'Запись · быстрый старт и режимы открытого микрофона',
  args: { page: 'advanced' },
  render: InteractiveSettings,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const fast = await canvas.findByRole('switch', { name: 'Быстрый старт' })
    const always = canvas.getByRole('switch', { name: 'Держать микрофон открытым' })
    const delayed = canvas.getByRole('switch', { name: 'Закрывать микрофон с задержкой' })
    await expect(fast).not.toBeChecked()
    await expect(fast).toHaveAccessibleDescription(/системный микрофон/)
    await userEvent.click(fast)
    await waitFor(() => expect(fast).toBeChecked())
    for (const other of [always, delayed]) {
      await waitFor(() => expect(other).toBeEnabled())
      await userEvent.click(other)
      await waitFor(() => expect(other).toBeChecked())
      await expect(fast).not.toBeChecked()
      await waitFor(() => expect(fast).toBeEnabled())
      await userEvent.click(fast)
      await waitFor(() => expect(fast).toBeChecked())
      await expect(other).not.toBeChecked()
    }
    await waitFor(() => expect(fast).toBeEnabled())
    await userEvent.click(fast)
    await waitFor(() => expect(fast).not.toBeChecked())
    await expect(always).not.toBeChecked()
    await expect(delayed).not.toBeChecked()
    await waitFor(() => expect(fast).toBeEnabled())
    await userEvent.click(fast)
    await waitFor(() => expect(fast).toBeChecked())
    fast.scrollIntoView({ block: 'center' })
  },
}
export const FastMicrophoneManualInput: Story = {
  name: 'Запись · запуск с выбранным вручную микрофоном',
  args: { page: 'advanced', controller: { ...controller, data: { ...controller.data!,
    settings: { ...dictationSettings, selected_microphone: 'Microphone (USB Audio)' },
  } } },
  parameters: { workshop: { width: 420 } },
  play: async ({ canvasElement }) => {
    const fast = within(canvasElement).getByRole('switch', { name: 'Быстрый старт' })
    await expect(fast).toBeDisabled()
    await expect(fast).toHaveAccessibleDescription(/Основное → Микрофон → Системный/)
    fast.scrollIntoView({ block: 'center' })
  },
}
const changeComputeBackend = fn(dictationApi.changeTranscribeAcceleratorSetting)
const vulkanController: DictationController = {
  ...controller,
  api: { ...dictationApi, getAvailableAccelerators: dictationApi.getAvailableAccelerators, getAvailableOutputDevices: dictationApi.getAvailableOutputDevices, changeTranscribeAcceleratorSetting: changeComputeBackend },
  data: {
    ...controller.data!,
    settings: { ...dictationSettings, transcribe_accelerator: 'vulkan' },
    modelStatus: { is_loaded: true, current_model: gigaamRnnt.id, backend: 'Vulkan0' },
  },
}
export const AdvancedVulkan: Story = {
  name: 'Вычисления · Vulkan и видеокарта',
  args: { page: 'advanced', controller: vulkanController },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('button', { name: 'Видеокарта' })).toBeVisible()
    await expect(canvas.getByText('Движок в работе')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Движок GGML / GGUF' }))
    await userEvent.click(within(document.body).getByRole('option', { name: 'CPU' }))
    await expect(changeComputeBackend).toHaveBeenCalledWith('cpu')
  },
}
export const AdvancedVulkanUnavailable: Story = {
  name: 'Вычисления · Vulkan недоступен',
  args: {
    page: 'advanced',
    controller: {
      ...vulkanController,
      api: { ...vulkanController.api, getAvailableAccelerators: async () => ({ transcribe: ['auto', 'cpu'], ort: ['cpu'], gpu_devices: [] }) },
      data: { ...vulkanController.data!, modelStatus: { is_loaded: true, current_model: gigaamRnnt.id, backend: 'CPU' } },
    },
  },
}
export const DownloadConsent: Story = { name: 'Перед загрузкой · путь и размер', play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const trigger = canvas.getAllByRole('button', { name: 'Скачать' })[0]
  await userEvent.click(trigger)
  await expect(canvas.getByRole('dialog')).toHaveTextContent('AppData')
  await expect(canvas.getByRole('dialog')).toHaveTextContent(/МБ|ГБ|MB|GB/)
  // Synthetic keys do not trigger the browser's native dialog default action.
  // Exercise the same cancel event here; real Escape is covered in browser QA.
  fireEvent(canvas.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument()
  await expect(trigger).toHaveFocus()
  await userEvent.click(trigger)
} }
export const CustomModelFile: Story = {
  name: 'Локальная модель · выбор файла',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Добавить модель' }))
    await userEvent.click(within(document.body).getByRole('menuitem', { name: 'Добавить файл модели' }))
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Выбрать файл…' }))
    await expect(dialog.getByRole('textbox', { name: 'Путь к модели' })).toHaveValue('C:\\Models\\Russian.gguf')
    await expect(dialog.getByRole('button', { name: 'Скопировать' })).toBeEnabled()
  },
}
export const ImportPreview: Story = { name: 'Импорт · выбор файлов', play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await userEvent.click(canvas.getByRole('button', { name: 'Добавить модель' }))
  await userEvent.click(within(document.body).getByRole('menuitem', { name: 'Импорт из Handy' }))
  const dialog = await canvas.findByRole('dialog')
  await expect(dialog).toHaveTextContent('История и ключи сервисов не переносятся')
  await expect(within(dialog).getByRole('button', { name: /Скопировать/ })).toBeDisabled()
} }

const rnnt = { ...gigaamRnnt, is_downloaded: true }
export const ImportedRnnt: Story = { name: 'Импортирована GigaAM · выбрана и выгружена', args: { controller: { ...controller, data: { ...controller.data!, models: [rnnt, ...dictationModels], settings: { ...dictationSettings, selected_model: rnnt.id }, modelStatus: { is_loaded: false, current_model: null } } } }, play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const installed = canvas.getByRole('article', { name: rnnt.name })
  await expect(canvas.queryByRole('heading', { name: 'На компьютере' })).not.toBeInTheDocument()
  await expect(installed).toHaveTextContent('Скачано')
  await expect(installed).toHaveTextContent('Выбрана')
  await expect(installed).not.toHaveTextContent('В памяти')
} }
export const Disabled: Story = { name: 'Диктовка выключена · настройки доступны', args: { page: 'general', controller: { ...controller, enabled: false } } }
export const Recording: Story = { name: 'Идёт запись', args: { page: 'general', controller: { ...readyController, data: { ...readyController.data!, status: { revision: 1, operationId: 1, phase: 'recording', ready: true, text: '', error: null } } } } }
export const AdvancedEnglish: Story = { name: 'Дополнительно · английский', args: { page: 'advanced', locale: 'en' } }
export const AdvancedNarrow: Story = { name: 'Дополнительно · узкое окно', args: { page: 'advanced' }, parameters: { workshop: { width: 420 } } }
export const AdvancedLoadError: Story = { name: 'Дополнительно · устройства недоступны', args: { page: 'advanced', controller: { ...controller, api: { ...dictationApi, getAvailableOutputDevices: fn(async () => { throw new Error('Unavailable') }), getAvailableAccelerators: fn(async () => { throw new Error('Unavailable') }) } } } }
export const AdvancedLoadErrorNarrow: Story = {
  ...AdvancedLoadError,
  name: 'не удалось загрузить устройства',
  globals: { interfaceTheme: 'glass' },
  parameters: { workshop: { width: 420 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Не удалось загрузить устройства.')
    await expect(canvas.getByRole('button', { name: 'Повторить' })).toBeEnabled()
  },
}
export const AdvancedLoading: Story = { name: 'Дополнительно · загрузка устройств', args: { page: 'advanced', controller: { ...controller, api: { ...dictationApi, getAvailableOutputDevices: fn(async () => { await new Promise(() => {}); return dictationApi.getAvailableOutputDevices() }), getAvailableAccelerators: fn(async () => { await new Promise(() => {}); return dictationApi.getAvailableAccelerators() }) } } } }
export const MicrophoneDiagnostic: Story = { name: 'Диагностика · микрофон доступен', args: { page: 'advanced' }, play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await userEvent.click(canvas.getByRole('button', { name: 'Проверить микрофон' }))
  await expect(await canvas.findByText('Доступ к микрофону разрешён')).toBeVisible()
  await userEvent.click(canvas.getByText('Технические данные'))
  await expect(canvas.getByText(/"overall_access": "allowed"/)).toBeVisible()
} }
