import { useMemo, useRef } from 'react'
import type { DictationController } from '../../app/useIslandApp'
import type { ModelInfo } from '../../shared/lib/dictationTypes'
import { Button, SettingRow } from '../../shared/ui/SettingsControls'
import { Check, Square } from '../../shared/ui/SettingsIcons'
import { Select } from '../../shared/ui/Select'

export function DictationLanguage({ controller: c, model, locale }: {
  controller: DictationController; model: ModelInfo; locale: 'ru' | 'en'
}) {
  const saving = useRef(false)
  const options = useMemo(() => {
    // The catalog groups both Chinese scripts under a single language.
    const codes = model.id === 'tinyasr-zh' ? ['zh-Hans', 'zh-Hant']
      : model.supports_language_selection ? model.supported_languages : []
    const names = new Intl.DisplayNames([locale], { type: 'language' })
    return codes.map(value => ({ value, label: names.of(value) ?? value }))
  }, [model, locale])
  if (!options.length || !c.data) return null

  const ru = locale === 'ru'
  const label = ru ? 'Язык речи' : 'Speech language'
  const detect = { value: 'auto', label: ru ? 'Определять' : 'Detect' }
  const tinyAsr = model.engine_type === 'TinyAsr'
  const settings = c.data.settings
  const saved = settings.selected_language ?? 'auto'
  // Reflect the decoder's fallback without erasing a preference for another pack.
  const language = tinyAsr
    ? options.find(o => o.value === saved)?.value
      ?? options.find(o => o.value === saved.split(/[-_]/)[0] || (o.value === 'nb' && saved === 'no'))?.value
      ?? (model.supports_language_detection ? 'auto' : options[0].value)
    : saved
  // Script variants can be selected explicitly, but do not compete in detection.
  const candidates = tinyAsr && model.supports_language_detection && language === 'auto'
    ? options.filter(o => !o.value.includes('-')) : []
  const excluded = settings.tinyasr_excluded_languages?.[model.id] ?? []
  const enabledCount = candidates.filter(o => !excluded.includes(o.value)).length
  const busy = c.busy === 'tinyasr-languages' || c.busy === 'speech-language'
  const save = (id: string, action: () => Promise<unknown>) => {
    // Each change is based on the last persisted set. Wait for its refresh.
    if (saving.current) return
    saving.current = true
    void c.run(id, action, 'settings').catch(() => {}).finally(() => { saving.current = false })
  }
  const toggle = (code: string) => {
    const next = candidates.map(o => o.value).filter(value => value === code ? !excluded.includes(value) : excluded.includes(value))
    if (next.length === candidates.length) return
    save('tinyasr-languages', () => c.api.changeTinyasrExcludedLanguages(model.id, next))
  }

  return <>
    <SettingRow label={label}>
      <Select ariaLabel={label} value={language} disabled={busy}
        options={model.supports_language_detection ? [detect, ...options] : options}
        onChange={next => save('speech-language', () => c.api.changeSelectedLanguageSetting(next))} />
    </SettingRow>
    {candidates.length > 1 && <SettingRow className="dictation-auto-languages"
      label={ru ? 'Языки автоопределения' : 'Languages for auto-detection'}
      hint={enabledCount <= 1 ? ru ? 'Оставьте хотя бы один язык.' : 'Keep at least one language enabled.' : undefined}>
      {candidates.map(({ value, label }) => {
        const checked = !excluded.includes(value)
        const Icon = checked ? Check : Square
        return <Button key={value} size="compact" role="checkbox" aria-checked={checked}
          disabled={busy || (checked && enabledCount === 1)} onClick={() => toggle(value)}>
          <Icon size={15} aria-hidden="true" />{label}
        </Button>
      })}
    </SettingRow>}
  </>
}
