import type { ModelInfo } from '../../shared/lib/dictationTypes'
import { dictationModelNotices } from '../../shared/lib/dictationModelNotices'

export const gigaamCompactId = 'gigaam-v4-rnnt-compact'
export const gigaamStreamingId = 'gigaam-v4-rnnt'
const defaultTinyAsrId = 'tinyasr-en-ru-uk'

// Script variants can be selected explicitly, but do not compete in detection.
export function detectionLanguages(model: ModelInfo) {
  return model.engine_type === 'TinyAsr' && model.supports_language_detection
    ? model.supported_languages.filter(code => !code.includes('-')) : []
}

function gigaamV4Variants(models: ModelInfo[], selected: string | undefined) {
  const compact = models.find(model => model.id === gigaamCompactId)
  const streaming = models.find(model => model.id === gigaamStreamingId)
  if (!compact || !streaming) return null
  const representative = streaming.is_downloaded && (streaming.id === selected || !compact.is_downloaded) ? streaming : compact
  return { compact, streaming, representative }
}

function russianModelRank(model: ModelInfo) {
  if (model.id === gigaamStreamingId || model.id === gigaamCompactId) return 3
  if (/gigaam-v3-e2e-rnnt.*Q8_0/i.test(model.id)) return 2
  return /gigaam-v3-(?:e2e-)?ctc/i.test(model.id) ? 1 : 0
}

// Whisper exposes generic Norwegian, while TinyASR separates Bokmål and Nynorsk.
function supportsLanguage(model: ModelInfo, language: string) {
  const code = model.engine_type === 'TinyAsr' && language === 'no' ? 'nb' : language
  return model.supported_languages.includes(code)
}

function recommendationRank(model: ModelInfo, language: string) {
  if (!supportsLanguage(model, language)) return 0
  if (model.engine_type === 'TinyAsr') return model.id === defaultTinyAsrId ? 5 : 4
  if (language === 'ru') return russianModelRank(model)
  if (language !== 'en') return 0
  return /parakeet-unified-en-0\.6b.*Q8_0/i.test(model.id) ? 3 : model.is_recommended ? 1 : 0
}

const names = {
  ru: new Intl.DisplayNames(['ru'], { type: 'language' }),
  en: new Intl.DisplayNames(['en'], { type: 'language' }),
}

function languageName(code: string, locale: 'ru' | 'en') {
  try { return names[locale].of(code) ?? code } catch { return code }
}

function capitalize(text: string, locale: 'ru' | 'en') {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
}

export function modelRecommendation(model: ModelInfo, locale: 'ru' | 'en', language: string = locale) {
  if (model.engine_type !== 'TinyAsr' || !model.supported_languages.length) return null
  if (model.is_downloaded && !supportsLanguage(model, language)) return null
  const code = supportsLanguage(model, language) ? language : model.supported_languages[0]
  if (locale === 'en') return `Recommended for ${languageName(code, locale)}`
  if (code === 'ru') return 'Рекомендовано для русского'
  if (code === 'en') return 'Рекомендовано для английского'
  return `Рекомендовано · ${capitalize(languageName(code, locale), locale)}`
}

export function catalogLanguages(models: ModelInfo[], locale: 'ru' | 'en') {
  const label = (code: string) => capitalize(languageName(code, locale), locale)
  const rest = [...new Set(models.flatMap(model => model.supported_languages))].filter(code => code !== 'en' && code !== 'ru')
    .map(code => ({ code, label: label(code) })).sort((a, b) => a.label.localeCompare(b.label, locale))
  return [...['en', 'ru'].map(code => ({ code, label: label(code) })), ...rest]
}

export function groupModels(models: ModelInfo[], selected: string | undefined, query: string, languages: readonly string[], locale: 'ru' | 'en' = 'ru') {
  const variants = gigaamV4Variants(models, selected)
  const hiddenVariant = variants && (variants.representative === variants.compact ? variants.streaming : variants.compact)
  const visible = hiddenVariant ? models.filter(model => model !== hiddenVariant) : models
  const catalogLanguage = languages.at(-1) ?? locale
  const search = query.trim().toLocaleLowerCase(locale)
  const matches = (model: ModelInfo) => !search || `${model.name} ${model.description}`.toLocaleLowerCase(locale).includes(search)
    || (model.engine_type === 'TinyAsr' && modelLanguages(model, locale).toLocaleLowerCase(locale).includes(search))
  const installed = visible.filter((model) => (model.is_downloaded || model.id === selected) && (model.id === selected || matches(model)))
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || recommendationRank(b, locale) - recommendationRank(a, locale) || a.name.localeCompare(b.name, locale))
  // Stable sort preserves the pinned native catalog's editorial order for ties.
  const available = visible.filter(model => !model.is_downloaded && model.id !== selected && matches(model))
    .sort((a, b) => recommendationRank(b, catalogLanguage) - recommendationRank(a, catalogLanguage) || Number(b.is_recommended) - Number(a.is_recommended))
  const matching = available.filter(model => !languages.length || languages.some(language => supportsLanguage(model, language)) || model.is_custom)
  // The filter picks the initial language pack. Keep every other available pack in
  // the same card's selector, and every installed pack independently manageable.
  const tinyAsr = matching.find(model => model.engine_type === 'TinyAsr')
  const packs = available.filter(model => model.engine_type === 'TinyAsr')
  const offerMorePacks = !tinyAsr && packs.length ? installed.find(model => model.engine_type === 'TinyAsr') : undefined
  const catalog = matching.filter(model => model.engine_type !== 'TinyAsr' || model === tinyAsr)
  return { installed, catalog, variants, tinyAsr, packs, offerMorePacks, catalogLanguage }
}

export function modelNotice(model: ModelInfo) {
  if (model.engine_type === 'TinyAsr') return dictationModelNotices['TelegramMessenger/TinyASR']
  if (model.source === 'GigaAMFiles') return dictationModelNotices[model.id === gigaamCompactId ? gigaamStreamingId : model.id] ?? null
  if (typeof model.source !== 'object' || !('HuggingFace' in model.source)) return null
  return dictationModelNotices[model.source.HuggingFace.repo_id] ?? null
}

export function modelLanguages(model: ModelInfo, locale: 'ru' | 'en') {
  const languages = model.supported_languages
  if (!languages.length) return locale === 'ru' ? 'Языки зависят от модели' : 'Languages depend on the model'
  const ordered = [...languages].sort((a, b) => Number(b === locale) - Number(a === locale))
  const count = model.engine_type === 'TinyAsr' || languages.length <= 3 ? languages.length : 2
  const text = ordered.slice(0, count).map(code => languageName(code, locale)).join(', ')
  return capitalize(text, locale) + (languages.length > count ? ` +${languages.length - count}` : '')
}

export function formatModelSize(mb: number, locale: string) {
  const ru = locale === 'ru'
  return mb >= 1024 ? `${(mb / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} ${ru ? 'ГБ' : 'GB'}` : `${mb.toLocaleString(locale, { maximumFractionDigits: 0 })} ${ru ? 'МБ' : 'MB'}`
}

export function formatDownloadBytes(bytes: number, locale: string) {
  const gb = bytes >= 1_000_000_000
  const value = bytes / (gb ? 1_000_000_000 : 1_000_000)
  const unit = locale === 'ru' ? (gb ? 'ГБ' : 'МБ') : (gb ? 'GB' : 'MB')
  return `${value.toLocaleString(locale, { maximumFractionDigits: gb ? 2 : 0 })} ${unit}`
}

export const modelDownloadSize = (model: ModelInfo, locale: string) => model.size_bytes
  ? formatDownloadBytes(model.size_bytes, locale)
  : formatModelSize(model.size_mb, locale)
