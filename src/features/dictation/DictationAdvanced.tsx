import { DictationVolume } from './DictationVolume'
import { Select } from '../../shared/ui/Select'
import { Button, Notice } from '../../shared/ui/SettingsControls'
import { useEffect, useState } from 'react'
import type { DictationController } from '../../app/useIslandApp'
import type { AppSettings, AudioDevice, AvailableAccelerators, WindowsMicrophonePermissionStatus } from '../../shared/lib/dictationTypes'
import { CommitInput, DictationField, DictationToggle } from './DictationFields'

export function DictationAdvanced({ controller: c, locale }: { controller: DictationController; locale: 'ru' | 'en' }) {
  const [devices, setDevices] = useState<AudioDevice[]>([])
  const [compute, setCompute] = useState<AvailableAccelerators | null>(null)
  const [diagnostic, setDiagnostic] = useState<WindowsMicrophonePermissionStatus | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const t = (ru: string, en: string) => locale === 'ru' ? ru : en
  const { api, data } = c
  useEffect(() => {
    let alive = true
    setLoading(true); setLoadError(false)
    void Promise.allSettled([api.getAvailableOutputDevices(), api.getAvailableAccelerators()]).then(([outputs, accelerators]) => {
      if (!alive) return
      if (outputs.status === 'fulfilled') setDevices(outputs.value)
      if (accelerators.status === 'fulfilled') setCompute(accelerators.value)
      setLoadError(outputs.status === 'rejected' || accelerators.status === 'rejected'); setLoading(false)
    })
    return () => { alive = false }
  }, [api, retry])
  if (!data) return null
  const s = data.settings
  const restorePauseMinimum = s.clipboard_handling === 'copy_to_clipboard' ? 0 : 400
  const backendLabels = { auto: t('Автоматически', 'Automatic'), cpu: 'CPU', vulkan: 'Vulkan' }
  const backend = s.transcribe_accelerator === 'gpu' ? 'vulkan' : s.transcribe_accelerator ?? 'auto'
  const gpuDevices = compute?.gpu_devices ?? []
  const selectedGpu = gpuDevices.find((device) => device.id === s.transcribe_gpu_device)?.id ?? ''
  const selectedModel = data.models.find(model => model.id === s.selected_model)
  const loadedBackend = data.modelStatus?.backend
  const activeBackend = loadedBackend?.toLowerCase().startsWith('vulkan')
    ? 'Vulkan'
    : loadedBackend === 'onnx' ? 'CPU' : loadedBackend
  const supportsVulkan = compute?.transcribe.includes('vulkan')
  const manualInput = Boolean(s.selected_microphone && s.selected_microphone !== 'default')
  const fastStart = s.fast_microphone_start ?? !(manualInput || s.clamshell_microphone || s.always_on_microphone || s.lazy_stream_close)
  const changingInput = c.busy === 'fast_microphone_start' || c.busy === 'always_on_microphone' || c.busy === 'lazy_stream_close'
  const inputBusy = changingInput || data.status?.phase === 'preparing' || data.status?.phase === 'recording' || data.status?.phase === 'streaming'
  const fastStartHint = manualInput
    ? t('С выбранным микрофоном запуск обычный. Для быстрого старта выберите «Основное → Микрофон → Системный».',
        'This microphone starts normally. For fast start, choose General → Microphone → System default.')
    : t('Готовит системный микрофон заранее и останавливает захват звука между записями. Заменяет оба режима открытого микрофона.',
        'Prepares the default microphone in advance and stops capture between recordings. Replaces both keep-open modes.')
  const run = (id: string, action: () => Promise<unknown>, after: Parameters<typeof c.run>[2] = 'settings') => { void c.run(id, action, after).catch(() => {}) }
  const toggle = (label: string, field: keyof AppSettings, action: (value: boolean) => Promise<unknown>, hint?: string, disabled = false) => <DictationToggle label={label} hint={hint} checked={Boolean(s[field])} disabled={disabled} onChange={(value) => run(String(field), () => action(value))} />
  const select = (label: string, value: string, options: [string, string][], action: (value: string) => Promise<unknown>) => <DictationField label={label}><Select ariaLabel={label} value={value} onChange={(next) => run(label, () => action(next))} options={options.map(([value, label]) => ({ value, label }))} /></DictationField>
  const number = (label: string, value: number, min: number, max: number, action: (value: number) => Promise<unknown>) => <DictationField label={label}><div className="dictation-number"><CommitInput aria-label={label} type="number" min={min} max={max} step={1} value={String(value)} onSave={next => run(label, () => action(Number(next)))} /><span>{t('мс', 'ms')}</span></div></DictationField>
  return <>
    {loading ? <Notice>{t('Загружаем устройства…', 'Loading devices…')}</Notice> : null}
    {loadError ? <Notice tone="danger" action={<Button size="compact" onClick={() => setRetry(value => value + 1)}>{t('Повторить', 'Retry')}</Button>}>{t('Не удалось загрузить устройства.', 'Could not load devices.')}</Notice> : null}
    <section className="dictation-card"><h3>{t('Звуковые сигналы', 'Sound feedback')}</h3>{toggle(t('Звуки начала и конца', 'Start and stop sounds'), 'audio_feedback', api.changeAudioFeedbackSetting)}
      {select(t('Устройство вывода', 'Output device'), s.selected_output_device ?? 'default', [['default', t('Системное', 'System default')], ...devices.map((d): [string, string] => [d.name, d.name])], api.setSelectedOutputDevice)}
      {select(t('Звуки', 'Sounds'), s.sound_theme ?? 'marimba', [['marimba', 'Marimba'], ['pop', 'Pop'], ['custom', t('Свои звуки', 'Custom sounds')]], api.changeSoundThemeSetting)}
      <DictationField label={t('Громкость', 'Volume')}><DictationVolume locale={locale} value={Math.round((s.audio_feedback_volume ?? 1) * 100)} onSave={value => c.run('sound-volume', () => api.changeAudioFeedbackVolumeSetting(value / 100))} onTest={() => c.run('sound-test', () => api.playTestSound('start'), 'none')} busy={Boolean(c.busy)} /></DictationField>
      {s.sound_theme === 'custom' ? <p>{t('Добавьте custom_start.wav и custom_stop.wav в папку диктовки.', 'Put custom_start.wav and custom_stop.wav in the dictation folder.')}</p> : null}
    </section>
    <section className="dictation-card"><h3>{t('Запись', 'Recording')}</h3>
      <DictationToggle label={t('Быстрый старт', 'Fast start')} hint={fastStartHint} checked={fastStart}
        disabled={inputBusy || (manualInput && !fastStart)}
        onChange={enabled => run('fast_microphone_start', () => api.changeFastMicrophoneStartSetting(enabled))} />
      {toggle(t('Держать микрофон открытым', 'Keep microphone open'), 'always_on_microphone', api.updateMicrophoneMode,
        t('Микрофон активен, пока включена диктовка. Звук в паузах не сохраняется.',
          'The microphone stays active while dictation is on. Audio between recordings is discarded.'), inputBusy)}
      {toggle(t('Закрывать микрофон с задержкой', 'Delay microphone close'), 'lazy_stream_close', api.changeLazyStreamCloseSetting,
        s.always_on_microphone
          ? t('Задержка действует только при выключенном постоянном захвате.', 'The delay only applies when Keep microphone open is off.')
          : t('После записи микрофон остаётся активным ещё 30 секунд. Звук в паузах не сохраняется.',
              'The microphone stays active for 30 seconds after recording. Audio between recordings is discarded.'), inputBusy)}
      {toggle(t('Определять речь', 'Detect speech'), 'vad_enabled', api.changeVadEnabledSetting)}
      {toggle(t('Приглушать звук при записи', 'Mute playback while recording'), 'mute_while_recording', api.changeMuteWhileRecordingSetting)}
      {select(t('Выгружать модель через', 'Unload model after'), s.model_unload_timeout ?? 'min5', [['immediately', t('Сразу', 'Immediately')], ['min2', t('2 минуты', '2 minutes')], ['min5', t('5 минут', '5 minutes')], ['min10', t('10 минут', '10 minutes')], ['min15', t('15 минут', '15 minutes')], ['hour1', t('1 час', '1 hour')], ['never', t('Не выгружать', 'Never')]], (value) => api.setModelUnloadTimeout(value as NonNullable<AppSettings['model_unload_timeout']>))}
      {(s.shortcut_activation ?? 'hold_or_toggle') === 'hold_or_toggle' ? number(t('Порог удержания', 'Hold threshold'), s.hold_threshold_ms ?? 200, 100, 2000, api.changeHoldThresholdMsSetting) : null}
      {number(t('Буфер после отпускания', 'Recording tail'), s.extra_recording_buffer_ms ?? 0, 0, 2000, api.changeExtraRecordingBufferSetting)}
    </section>
      <section className="dictation-card"><h3>{t('Вставка текста', 'Text insertion')}</h3>{select(t('Способ вставки', 'Paste method'), s.paste_method ?? 'ctrl_v', [['ctrl_v', 'Ctrl+V'], ['shift_insert', 'Shift+Insert'], ['ctrl_shift_v', 'Ctrl+Shift+V'], ['direct', t('Набор текста', 'Type text')], ['none', t('Только история', 'History only')], ['external_script', t('Внешняя программа', 'External program')]], api.changePasteMethodSetting)}{s.paste_method === 'external_script' ? <DictationField label={t('Путь к программе', 'Program path')} hint={t('Программа получает текст как аргумент.', 'The program receives text as an argument.')}><CommitInput value={s.external_script_path ?? ''} onSave={(path) => run('external-script', () => api.changeExternalScriptPathSetting(path || null))} /></DictationField> : null}{select(t('Буфер обмена', 'Clipboard'), s.clipboard_handling ?? 'dont_modify', [['dont_modify', t('Восстанавливать', 'Restore')], ['copy_to_clipboard', t('Оставлять результат', 'Keep result')]], api.changeClipboardHandlingSetting)}{toggle(t('Убирать точку в конце', 'Remove trailing period'), 'remove_trailing_period', api.changeRemoveTrailingPeriodSetting, t('Остальная пунктуация сохраняется.', 'Other punctuation stays unchanged.'))}{toggle(t('Пробел после текста', 'Trailing space'), 'append_trailing_space', api.changeAppendTrailingSpaceSetting)}{toggle(t('Отправлять после вставки', 'Submit after pasting'), 'auto_submit', api.changeAutoSubmitSetting, t('Нажимает Enter.', 'Presses Enter.'))}</section>
    <section className="dictation-card"><h3>{t('Вычисления', 'Compute')}</h3>
      {compute ? (
        <DictationField label={t('Движок GGML / GGUF', 'GGML / GGUF engine')}
          hint={supportsVulkan
            ? t('Vulkan: видеокарта с резервом на CPU. ONNX: CPU.', 'Vulkan: GPU with CPU fallback. ONNX: CPU.')
            : t('Vulkan недоступен: используется CPU.', 'Vulkan unavailable. Using CPU.')}>
          <Select ariaLabel={t('Движок GGML / GGUF', 'GGML / GGUF engine')} value={backend} placeholder={backendLabels[backend]}
            options={compute.transcribe.map((value) => ({ value, label: backendLabels[value] }))}
            onChange={(value) => run('compute-backend', () => api.changeTranscribeAcceleratorSetting(value as keyof typeof backendLabels))} />
        </DictationField>
      ) : null}
      {backend === 'vulkan' && gpuDevices.length > 0 ? select(t('Видеокарта', 'Graphics card'), selectedGpu, [
        ['', backendLabels.auto],
        ...gpuDevices.map((device): [string, string] => [device.id, `${device.name} · ${device.total_vram_mb.toLocaleString(locale)} ${t('МБ', 'MB')}`]),
      ], (value) => api.changeTranscribeGpuDevice(value || null)) : null}
      {selectedModel?.supports_background_recognition && toggle(
        t('Фоновое распознавание GigaAM', 'GigaAM background recognition'), 'gigaam_background_recognition',
        api.changeGigaamBackgroundRecognition,
        t('Со следующей записи GigaAM начнёт разбирать речь в паузах. Текст появится после остановки.',
          'Starting with the next recording, GigaAM processes speech during pauses. Text appears after you stop.'),
      )}
      {data.modelStatus?.is_loaded && activeBackend ? (
        <DictationField label={t('Движок в работе', 'Active engine')}><span>{activeBackend}</span></DictationField>
      ) : null}
    </section>
    <section className="dictation-card"><h3>{t('Совместимость Windows', 'Windows compatibility')}</h3>
      <p>{t(
        'Вставился старый текст? Увеличьте паузу или выберите «Оставлять результат».',
        'Pasted old text? Increase the pause or choose Keep result.',
      )}</p>
      {select(t('Обработчик сочетаний', 'Shortcut implementation'), s.keyboard_implementation ?? 'handy_keys', [
        ['handy_keys', 'Handy Keys'],
        ['tauri', 'Tauri'],
      ], api.changeKeyboardImplementationSetting)}
      {number(t('Задержка перед вставкой', 'Delay before paste'), s.paste_delay_ms ?? 0, 0, 5000, api.changePasteDelayMsSetting)}
      {number(t('Пауза после команды вставки', 'Pause after sending paste'), Math.max(s.paste_delay_after_ms ?? 0, restorePauseMinimum),
        restorePauseMinimum, 5000, api.changePasteDelayAfterMsSetting)}
      {s.experimental_enabled ? select(t('Детектор речи · эксперимент', 'Speech detector · experimental'), s.vad_backend ?? 'silero', [['silero', 'Silero'], ['earshot', 'Earshot']], (value) => api.changeVadBackendSetting(value as NonNullable<AppSettings['vad_backend']>)) : null}

    </section>
      <section className="dictation-card"><h3>{t('Диагностика', 'Diagnostics')}</h3>{toggle(t('Экспериментальные функции', 'Experimental features'), 'experimental_enabled', api.changeExperimentalEnabledSetting)}      {toggle(t('Отладочные сообщения', 'Debug logging'), 'debug_mode', api.changeDebugModeSetting)}
      {select(t('Уровень журналов', 'Log level'), s.log_level ?? 'warn', ['error', 'warn', 'info', 'debug', 'trace'].map((level) => [level, level]), (value) => api.setLogLevel(value as NonNullable<AppSettings['log_level']>))}
      <div className="ui-action-row"><Button type="button" onClick={() => run('mic-privacy', () => api.openMicrophonePrivacySettings(), 'none')}>{t('Доступ к микрофону в Windows', 'Windows microphone access')}</Button><Button type="button" disabled={!data.modelStatus?.is_loaded} onClick={() => run('unload', () => api.unloadModelManually(), 'runtime')}>{t('Выгрузить модель', 'Unload model')}</Button><Button type="button" onClick={() => run('logs', () => api.openLogDir(), 'none')}>{t('Открыть журналы', 'Open logs')}</Button>
      <Button type="button" onClick={() => run('diagnose-mic', async () => { const result = await api.getWindowsMicrophonePermissionStatus(); setDiagnostic(result) }, 'none')}>{t('Проверить микрофон', 'Check microphone')}</Button></div>
      {diagnostic ? <Notice tone={diagnostic.overall_access === 'allowed' ? 'success' : 'warning'} title={diagnostic.overall_access === 'allowed' ? t('Доступ к микрофону разрешён', 'Microphone access is allowed') : diagnostic.overall_access === 'denied' ? t('Windows запрещает доступ к микрофону', 'Windows is blocking microphone access') : t('Не удалось определить доступ к микрофону', 'Could not determine microphone access')}><details><summary>{t('Технические данные', 'Technical details')}</summary><pre>{JSON.stringify(diagnostic, null, 2)}</pre></details></Notice> : null}</section>
  </>
}
