import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState, type ComponentProps } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { DictationOverlayView } from '../../features/dictation/DictationOverlay'
import { defaultDictationAppearance } from '../../shared/lib/dictationAppearance'
import { buildInterfacePaletteStyle } from '../../shared/lib/interfacePalette'
import { Button } from '../../shared/ui/SettingsControls'
const meta = { title: 'Molecules/DictationOverlay', component: DictationOverlayView,
  args: { appearance: { ...defaultDictationAppearance, theme: 'classic' }, visible: true, status: {revision: 1, operationId: 1, phase: 'recording', ready: true, text: '', error: null}, levels: [.3,.5,.7,.9,.4,.6,.3,.2], text: {committed: '', tentative: ''}, locale: 'ru', finish: fn(async () => {}), cancel: fn(async () => {}), copy: fn(async () => {}) },
  parameters: {workshop: {width: 550, height: 200}},
} satisfies Meta<typeof DictationOverlayView>
export default meta
type Story = StoryObj<typeof meta>
export const Recording: Story = {name: 'Запись'}
export const GlassClassic: Story = {
  name: 'Стекло · классическая капсула',
  args: { interfaceTheme: 'glass', interfacePalette: 'silver-glass', paletteStyle: buildInterfacePaletteStyle('silver-glass', '#f76100') },
}
export const GlassWaves: Story = {
  ...GlassClassic, name: 'Стекло · волны',
  args: { ...GlassClassic.args, appearance: { ...defaultDictationAppearance, theme: 'wave', palette: 'lagoon' } },
  play: async ({ canvasElement }) => {
    const overlay = canvasElement.querySelector('.dictation-overlay')!
    const art = overlay.querySelector('.dictation-cloud-surface')!
    const lens = overlay.querySelector('.island-glass-optic')!
    await expect(Number(getComputedStyle(art).zIndex)).toBeGreaterThan(Number(getComputedStyle(lens).zIndex))
    await expect(getComputedStyle(art).pointerEvents).toBe('none')
    if (matchMedia('(forced-colors: active)').matches) return
    await waitFor(() => {
      const fallback = overlay.querySelector('.dictation-wave-fallback, .dictation-cloud__fallback')
      return expect(art.hasAttribute('data-fallback') ? fallback : art).toBeVisible()
    })
  },
}
export const GlassWaveAccents: Story = {
  name: 'Стекло · акцент волн с обычными и цветными краями',
  args: { interfaceTheme: 'glass', interfacePalette: 'custom', reducedMotion: true },
  render: args => <div className="sample-column">
    {[false, true].map(chromatic => <div key={String(chromatic)} className="sample-row">
      {['#f76100', '#247cff'].map(accent => <DictationOverlayView key={accent} {...args}
        appearance={{ ...defaultDictationAppearance, theme: 'wave', palette: 'accent', chromatic }}
        paletteStyle={buildInterfacePaletteStyle('custom', accent)} />)}
    </div>)}
  </div>,
}
export const GlassFox: Story = {
  ...GlassClassic, name: 'Стекло · лиса',
  args: { ...GlassClassic.args, appearance: { ...defaultDictationAppearance, theme: 'pixels', palette: 'ember' } },
  play: async ({ canvasElement }) => {
    const core = canvasElement.querySelector<HTMLElement>('.dictation-cloud__core')!
    const rim = core.querySelector('.lg-glass')!
    await expect(getComputedStyle(canvasElement.querySelector('.dictation-cloud-surface')!).visibility).toBe('hidden')
    await expect(rim).toBeInTheDocument()
    await expect(core.querySelector('feDisplacementMap, .lg-glass[data-rim]')).toBeNull()
    await expect(getComputedStyle(rim).backgroundImage).toBe('none')
    await expect(getComputedStyle(rim).borderRadius).toBe(getComputedStyle(core).borderRadius)
    if (matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches) return
    const paint = getComputedStyle(rim)
    await expect(core).toHaveAttribute('data-island-surface', 'capsule')
    await expect(paint.getPropertyValue('--island-optic-fill')).toBe(paint.getPropertyValue('--island-plate-fill'))
    const move = (target: HTMLElement) => {
      const { right, top, height } = target.getBoundingClientRect()
      target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: right - 1, clientY: top + height / 2 }))
    }
    move(core)
    await new Promise(requestAnimationFrame)
    await expect(core).not.toHaveAttribute('data-glass-light')
    const control = core.closest('.dictation-overlay')!.querySelector<HTMLButtonElement>('button:enabled')
    if (!control) return
    try {
      control.style.setProperty('--glass-parallax-strength', '1')
      move(control)
      await waitFor(() => expect(control).toHaveAttribute('data-glass-light'))
      await expect(parseFloat(control.style.getPropertyValue('--glass-light-x'))).toBeGreaterThan(90)
      control.style.setProperty('--glass-parallax-strength', '0')
      move(control)
      await waitFor(() => expect(control).not.toHaveAttribute('data-glass-light'))
    } finally {
      control.style.removeProperty('--glass-parallax-strength')
    }
  },
}
export const GlassPreparing: Story = { ...GlassFox, name: 'Стекло · подготовка', args: { ...GlassFox.args, status: { ...meta.args.status, phase: 'preparing', ready: false } } }
export const GlassTranscribing: Story = { ...GlassFox, name: 'Стекло · распознавание', args: { ...GlassFox.args, status: { ...meta.args.status, phase: 'transcribing' } } }
export const GlassProcessing: Story = { ...GlassWaves, name: 'Стекло · обработка текста', args: { ...GlassWaves.args, status: { ...meta.args.status, phase: 'processing' } } }
export const GlassCompleted: Story = { ...GlassFox, name: 'Стекло · готово', args: { ...GlassFox.args, status: { ...meta.args.status, phase: 'completed' } } }
export const GlassCancelled: Story = { ...GlassWaves, name: 'Стекло · отмена', args: { ...GlassWaves.args, status: { ...meta.args.status, phase: 'cancelled' } } }
export const GlassError: Story = {
  ...GlassFox, name: 'Стекло · ошибка вставки',
  args: { ...GlassFox.args, status: { ...meta.args.status, phase: 'error', text: 'Тестовая запись.', error: 'Target closed' } },
  parameters: { workshop: { width: 256, height: 100 } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('Не удалось вставить')
    await userEvent.click(canvas.getByRole('button', { name: 'Скопировать текст' }))
    await expect(args.copy).toHaveBeenCalledOnce()
    await expect(canvas.getByRole('button', { name: 'Закрыть' })).toBeEnabled()
  },
}
export const GlassProgress: Story = {
  ...GlassFox, name: 'Стекло · обработанная длительность',
  args: { ...GlassFox.args, status: { ...meta.args.status, phase: 'transcribing', progress: { completedAudioMs: 80000, totalAudioMs: 360000 } } },
}
export const GlassLiveText: Story = {
  ...GlassWaves, name: 'Стекло · потоковый текст на английском',
  args: { ...GlassWaves.args, locale: 'en', status: { ...meta.args.status, phase: 'streaming' }, text: { committed: 'The next meeting starts ', tentative: 'at ten' } },
}
export const LightGlassLiveText: Story = {
  ...GlassLiveText, name: 'Светлое стекло · потоковый текст',
  args: { ...GlassLiveText.args, interfaceTheme: 'glass-light' },
}

function MaterialSwitchPreview(args: ComponentProps<typeof DictationOverlayView>) {
  const [glass, setGlass] = useState(false)
  return <>
    <Button onClick={() => setGlass(value => !value)}>{glass ? 'Классический материал' : 'Стеклянный материал'}</Button>
    <DictationOverlayView {...args} interfaceTheme={glass ? 'glass' : 'classic'} interfacePalette="ocean" paletteStyle={buildInterfacePaletteStyle('ocean', '#f76100')} />
  </>
}
export const LiveMaterialSwitch: Story = {
  ...GlassWaves, name: 'Смена материала во время записи',
  render: args => <MaterialSwitchPreview {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const overlay = canvasElement.querySelector('.dictation-overlay')!
    const renderer = overlay.querySelector('.dictation-cloud-surface')
    const finish = canvas.getByRole('button', { name: 'Завершить запись' })
    await userEvent.click(canvas.getByRole('button', { name: 'Стеклянный материал' }))
    await expect(overlay).toHaveAttribute('data-material', 'glass')
    await expect(overlay).toHaveAttribute('data-theme', 'wave')
    await expect(overlay.querySelector('.dictation-cloud-surface')).toBe(renderer)
    await expect(finish).toBeEnabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Классический материал' }))
    await expect(overlay).toHaveAttribute('data-material', 'classic')
    await expect(overlay.querySelector('.dictation-cloud-surface')).toBe(renderer)
    await expect(args.finish).not.toHaveBeenCalled()
    await expect(args.cancel).not.toHaveBeenCalled()
  },
}
export const Preparing: Story = {name: 'Подготовка', args: {status: {...meta.args.status, phase: 'preparing', ready: false}}}
export const Transcribing: Story = {name: 'Распознавание', args: {status: {...meta.args.status, phase: 'transcribing'}}}
export const LongTranscription: Story = {
  name: 'Длинная запись · обработанная длительность',
  args: { ...meta.args, appearance: { ...defaultDictationAppearance, theme: 'wave' }, reducedMotion: true,
    status: { ...meta.args.status, phase: 'transcribing', progress: { completedAudioMs: 80000, totalAudioMs: 360000 } } },
  parameters: { workshop: { width: 256, height: 50 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toHaveTextContent(/^Распознаю…$/)
    await expect(canvas.getByRole('progressbar', { name: 'Распознано аудио' })).toHaveAttribute('aria-valuetext', '1:20 из 6:00')
    await expect(canvas.getByRole('button', { name: 'Отменить обработку' })).toBeEnabled()
  },
}
export const ClassicProgress: Story = {
  ...LongTranscription,
  name: 'Классическая · прогресс распознавания',
  args: { ...LongTranscription.args, appearance: { ...defaultDictationAppearance, theme: 'classic' } },
}
export const FoxProgress: Story = {
  ...LongTranscription,
  name: 'Лиса · длительность внутри капсулы',
  args: { ...LongTranscription.args, appearance: { ...defaultDictationAppearance, theme: 'pixels' } },
  play: async ({ canvasElement }) => {
    const core = canvasElement.querySelector('.dictation-cloud__core')!
    const digits = within(core as HTMLElement).getByRole('progressbar', { name: 'Распознано аудио' })
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(/^Распознаю…$/)
    await expect(digits).toHaveTextContent('1:20 / 6:00')
    const box = core.getBoundingClientRect()
    const time = digits.getBoundingClientRect()
    await expect(time.left).toBeGreaterThan(box.left)
    await expect(time.right).toBeLessThan(box.right)
    await expect(within(core as HTMLElement).getByRole('button')).toBeEnabled()
  },
}
export const Processing: Story = {name: 'Обработка текста', args: {status: {...meta.args.status, phase: 'processing'}}}
export const Completed: Story = {name: 'Готово', args: {status: {...meta.args.status, phase: 'completed', text: 'Тестовая запись.'}}}
export const Cancelled: Story = {name: 'Отменено', args: {status: {...meta.args.status, phase: 'cancelled'}}}
export const Error: Story = {name: 'Ошибка вставки · копирование', args: {status: {...meta.args.status, phase: 'error', text: 'Тестовая запись.', error: 'Target window closed'}}, play: async ({ canvasElement, args }) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Скопировать текст' }))
  await expect(args.copy).toHaveBeenCalledOnce()
}}
export const LiveText: Story = {name: 'Потоковый текст', args: {text: {committed: 'Отправьте, пожалуйста, ', tentative: 'последнюю версию'}}}
export const ReducedMotion: Story = {name: 'Без движения · English', args: {reducedMotion: true, locale: 'en'}}
export const Waves: Story = { name: 'Волны · запись', args: { appearance: { ...defaultDictationAppearance, theme: 'wave', palette: 'prism' }, demo: true } }
export const WaveProcessing: Story = { ...Waves, name: 'Волны · светящиеся частицы при распознавании', args: { ...Waves.args, status: { ...meta.args.status, phase: 'transcribing' } } }
export const WaveCompleted: Story = { ...Waves, name: 'Волны · частицы собираются в галочку', args: { ...Waves.args, status: { ...meta.args.status, phase: 'completed' } } }
export const WaveStill: Story = { ...Waves, name: 'Волны · без движения', args: { ...Waves.args, reducedMotion: true } }
export const CloudActions: Story = { ...Waves, name: 'Волны · одна кнопка завершения', play: async ({ canvasElement, args }) => {
  const canvas = within(canvasElement)
  await expect(canvas.queryByRole('button', { name: /^Отменить запись$/ })).not.toBeInTheDocument()
  await expect(canvas.queryAllByRole('button', { name: /Завершить/ })).toHaveLength(1)
  await userEvent.click(canvas.getByRole('button', { name: /^Завершить запись$/ }))
  await expect(args.finish).toHaveBeenCalledOnce()
  await expect(args.cancel).not.toHaveBeenCalled()
} }
export const WaveHold: Story = { ...Waves, name: 'Волны · удержание без кнопок', args: { ...Waves.args, status: { ...meta.args.status, shortcutActivation: 'push_to_talk' } }, play: async ({ canvasElement }) => {
  await expect(canvasElement.querySelectorAll('.dictation-overlay button')).toHaveLength(0)
} }
export const ClassicHold: Story = { name: 'Классическая · удержание без кнопок', args: { status: { ...meta.args.status, shortcutActivation: 'push_to_talk' } }, play: async ({ canvasElement }) => {
  // Measure after the classic capsule's arrival scale has settled.
  await waitFor(() => {
    const pill = canvasElement.querySelector('.dictation-overlay')!.getBoundingClientRect()
    const mic = canvasElement.querySelector('.dictation-overlay__art')!.getBoundingClientRect()
    const label = canvasElement.querySelector('.dictation-overlay__label')!.getBoundingClientRect()
    const levels = canvasElement.querySelector('.dictation-overlay__levels')!.getBoundingClientRect()
    expect(mic.left - pill.left).toBeCloseTo(14, 0)
    expect(pill.right - levels.right).toBeCloseTo(mic.left - pill.left, 0)
    expect(label.left - mic.right).toBeCloseTo(9, 0)
    expect(levels.left - label.right).toBeCloseTo(label.left - mic.right, 0)
    expect(pill.width).toBeLessThan(190)
  })
  await expect(canvasElement.querySelectorAll('.dictation-overlay button')).toHaveLength(0)
} }
export const SlowModelLoad: Story = { name: 'Холодный запуск · загрузка модели', args: { status: { ...meta.args.status, phase: 'transcribing', modelLoading: true } } }
export const SlowLiveModelLoad: Story = { ...Waves, name: 'Потоковая запись · долгая загрузка модели', args: { ...Waves.args, status: { ...meta.args.status, phase: 'streaming', modelLoading: true, shortcutActivation: 'push_to_talk' } } }
export const FoxQuiet: Story = { name: 'Лиса · тишина и глазки', args: { appearance: { ...defaultDictationAppearance, theme: 'pixels' }, levels: [] } }
export const PixelFox: Story = { name: 'Лиса · речь и ушки', args: { appearance: { ...defaultDictationAppearance, theme: 'pixels', palette: 'ember' }, demo: true } }
export const FoxHold: Story = { ...PixelFox, name: 'Лиса · удержание без кнопок', args: { ...PixelFox.args, status: { ...meta.args.status, shortcutActivation: 'push_to_talk' } }, play: WaveHold.play }
export const FoxSingleAction: Story = { ...PixelFox, name: 'Лиса · одна кнопка завершения', play: async ({ canvasElement, args }) => {
  const canvas = within(canvasElement)
  await expect(canvas.queryByRole('button', { name: 'Отменить запись' })).not.toBeInTheDocument()
  await expect(canvas.queryAllByRole('button', { name: /Завершить/ })).toHaveLength(1)
  await expect(canvasElement.querySelectorAll('.dictation-cloud__satellite')).toHaveLength(1)
  await userEvent.click(canvas.getByRole('button', { name: /^Завершить запись$/ }))
  await expect(args.finish).toHaveBeenCalledOnce()
  await expect(args.cancel).not.toHaveBeenCalled()
} }
export const FoxLiveText: Story = { ...PixelFox, name: 'Лиса · потоковый текст', args: { ...PixelFox.args, ...LiveText.args } }
export const FoxPreparing: Story = { ...PixelFox, name: 'Лиса · подготовка', args: { ...PixelFox.args, status: { ...meta.args.status, phase: 'preparing' } } }
export const FoxProcessing: Story = { ...PixelFox, name: 'Распознавание · мини-игры без ушек', args: { ...PixelFox.args, status: { ...meta.args.status, phase: 'transcribing' } } }
export const FoxSnake: Story = { ...FoxProcessing, name: 'Змейка · без ушек', args: { ...FoxProcessing.args, status: { ...meta.args.status, phase: 'transcribing', operationId: 2 }, reducedMotion: true } }
export const FoxCompleted: Story = { ...PixelFox, name: 'Лиса · готово', args: { ...PixelFox.args, status: { ...meta.args.status, phase: 'completed' } } }
export const FoxError: Story = {
  ...PixelFox,
  name: 'Лиса · ошибка вставки · копирование',
  args: { ...PixelFox.args, status: { ...meta.args.status, phase: 'error', text: 'Тестовая запись.' } },
  parameters: { workshop: { width: 256 } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const overlay = canvasElement.querySelector('.dictation-overlay')!
    const alert = canvas.getByRole('alert')
    const copy = canvas.getByRole('button', { name: 'Скопировать текст' })
    const close = canvas.getByRole('button', { name: 'Закрыть' })
    await expect(alert).toBeVisible()
    await expect(alert).toHaveTextContent('Не удалось вставить')
    const bounds = overlay.getBoundingClientRect()
    await expect(bounds.width).toBeLessThanOrEqual(248)
    await expect(bounds.height).toBeLessThanOrEqual(50)
    for (const item of [alert, copy, close]) {
      await expect(item.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right)
    }
    await userEvent.click(copy)
    await expect(args.copy).toHaveBeenCalledOnce()
    await userEvent.click(close)
    await expect(args.cancel).toHaveBeenCalledOnce()
  },
}
export const FoxCopyError: Story = {
  ...FoxError,
  name: 'Лиса · не удалось скопировать текст',
  args: { ...FoxError.args, copy: fn(async () => { throw new globalThis.Error('Clipboard unavailable') }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Скопировать текст' }))
    await expect(canvas.getByRole('alert')).toHaveTextContent('Не удалось скопировать')
    await expect(canvas.getByRole('button', { name: 'Скопировать текст' })).toBeEnabled()
  },
}
export const WaveError: Story = {
  ...Waves,
  name: 'Волны · не удалось распознать',
  args: { ...Waves.args, status: { ...meta.args.status, phase: 'error' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('Не удалось распознать')
    await expect(canvas.queryByRole('button', { name: 'Скопировать текст' })).not.toBeInTheDocument()
    await expect(canvas.getByRole('button', { name: 'Закрыть' })).toBeVisible()
  },
}
export const VoiceDetectorStartupError: Story = {
  ...Waves,
  name: 'Волны · не загрузился детектор речи',
  args: { ...Waves.args, status: { ...meta.args.status, phase: 'error', ready: false, error: 'VAD initialization failed', startError: 'vad_unavailable' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Не загрузился детектор речи')
  },
}
export const SilentMicrophone: Story = {
  name: 'Микрофон передаёт тишину',
  args: { ...Waves.args, status: { ...meta.args.status, phase: 'error', error: 'microphone-silent' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Нет сигнала с микрофона')
  },
}
export const ElevatedTarget: Story = {
  name: 'Вставка в окно администратора',
  args: { ...Waves.args, status: { ...meta.args.status, phase: 'error', error: 'target-elevated', text: 'Текст записи' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('Окно запущено от администратора')
    await expect(canvas.getByRole('button', { name: 'Скопировать текст' })).toBeVisible()
  },
}
export const FoxStill: Story = { ...PixelFox, name: 'Лиса · без движения', args: { ...PixelFox.args, reducedMotion: true } }

function RestartPreview(args: ComponentProps<typeof DictationOverlayView>) {
  const [visible, setVisible] = useState(true)
  return <><button onClick={() => setVisible(value => !value)}>{visible ? 'Скрыть запись' : 'Показать запись'}</button><DictationOverlayView {...args} visible={visible} /></>
}
export const FoxRestart: Story = { ...PixelFox, name: 'Лиса · повторный запуск сохраняет графику', render: args => <RestartPreview {...args} />, play: async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const surface = canvasElement.querySelector('.dictation-cloud-surface')!
  await waitFor(() => expect(surface.getAttribute('data-fallback')).toBeNull(), { timeout: 5000 })
  await userEvent.click(canvas.getByRole('button', { name: 'Скрыть запись' }))
  await expect(canvasElement.querySelector('.dictation-overlay')).not.toBeVisible()
  await expect(canvasElement.querySelector('.dictation-visual--pixels')).toBeNull()
  await userEvent.click(canvas.getByRole('button', { name: 'Показать запись' }))
  await expect(canvasElement.querySelector('.dictation-cloud-surface')).toBe(surface)
  await expect(canvasElement.querySelector('.dictation-overlay')).toBeVisible()
  await expect(canvasElement.querySelector('.dictation-visual--pixels')).not.toBeNull()
} }
