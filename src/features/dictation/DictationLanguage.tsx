import { useMemo, useRef } from 'react'
import type { DictationController } from '../../app/useIslandApp'
import type { ModelInfo } from '../../shared/lib/dictationTypes'
import { Button, SettingRow } from '../../shared/ui/SettingsControls'
import { Check } from '../../shared/ui/SettingsIcons'
import { Select } from '../../shared/ui/Select'
import { detectionLanguages } from './modelCatalog'

export function DictationLanguage({ controller: c, model, locale, inModelCard = false }: {
  controller: DictationController; model: ModelInfo; locale: 'ru' | 'en'; inModelCard?: boolean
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
  const automatic = language === 'auto'
  const codes = detectionLanguages(model)
  const candidates = options.filter(o => codes.includes(o.value))
  const excluded = settings.tinyasr_excluded_languages?.[model.id] ?? []
  const enabledCount = candidates.filter(o => !excluded.includes(o.value)).length
  const busy = c.busy === 'tinyasr-languages' || c.busy === 'speech-language'
    || c.busy === 'select-model' || c.busy === `delete:${model.id}`
  const fixed = !automatic && inModelCard && settings.selected_model === model.id
  const fixedLanguage = options.find(o => o.value === language)?.label
  const minimumHint = ru ? 'Оставьте хотя бы один язык.' : 'Keep at least one language enabled.'
  const fixedHint = ru ? `Язык речи выбран вручную (${fixedLanguage}).` : `Speech language is set to ${fixedLanguage}.`
  const save = (id: string, action: () => Promise<unknown>) => {
    // Each change is based on the last persisted set. Wait for its refresh.
    if (saving.current) return
    saving.current = true
    void c.run(id, action, 'settings').catch(() => {}).finally(() => { saving.current = false })
  }
  const toggle = (code: string) => {
    const next = codes.filter(value => value === code ? !excluded.includes(value) : excluded.includes(value))
    if (next.length === candidates.length) return
    save('tinyasr-languages', () => c.api.changeTinyasrExcludedLanguages(model.id, next))
  }
  const setLanguage = (next: string) => save('speech-language', () => c.api.changeSelectedLanguageSetting(next))

  return <>
    {!inModelCard && <SettingRow label={label}>
      <Select ariaLabel={label} value={language} disabled={busy}
        options={model.supports_language_detection ? [detect, ...options] : options}
        onChange={setLanguage} />
    </SettingRow>}
    {(inModelCard || automatic) && candidates.length > 1 && <SettingRow className="dictation-auto-languages"
      label={ru ? 'Языки автоопределения' : 'Languages for auto-detection'}
      hint={!automatic ? fixedHint : enabledCount <= 1 ? minimumHint : undefined}>
      {candidates.map(({ value, label }) => {
        const checked = !excluded.includes(value)
        return <Button key={value} size="compact" role="checkbox" aria-checked={checked}
          disabled={busy || fixed || (checked && enabledCount === 1)} onClick={() => toggle(value)}>
          <span className="dictation-auto-languages__box" aria-hidden="true">{checked && <Check size={12} weight="bold" />}</span>
          {label}
        </Button>
      })}
      {fixed && <Button size="compact" disabled={busy} onClick={() => setLanguage('auto')}>
        {ru ? 'Включить автоопределение' : 'Enable auto-detection'}
      </Button>}
    </SettingRow>}
  </>
}
