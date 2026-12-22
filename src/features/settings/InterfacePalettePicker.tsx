import { createTranslator } from '../../shared/i18n/messages'
import { INTERFACE_PALETTES, INTERFACE_PALETTE_IDS, type InterfacePaletteId } from '../../shared/lib/interfacePalette'
import type { Locale } from '../../shared/lib/types'
import { AppearanceChoices } from './AppearanceChoices'
import { AccentColorPicker } from './AccentColorPicker'

export function InterfacePalettePicker({ value, onChange, customAccent, onAccentChange, locale }: {
  value: InterfacePaletteId
  onChange: (value: InterfacePaletteId) => void
  customAccent: string
  locale: Locale
  onAccentChange: (hex: string) => void
}) {
  const t = createTranslator(locale)
  const options = INTERFACE_PALETTE_IDS.map(id => {
    const preset = INTERFACE_PALETTES[id]
    const background = `linear-gradient(135deg, ${preset.primary} 50%, ${preset.secondary} 50%)`
    return { value: id, label: preset.label[locale],
      swatch: <span className="appearance-choices__swatch" aria-hidden="true" style={{ background }} /> }
  })
  return <AppearanceChoices label={t('settings.interfacePalette')} value={value} onChange={onChange} options={options}
    hint={locale === 'ru' ? 'Используется, пока не определён цвет обложки.' : 'Used until a cover color is available.'}>
    <AccentColorPicker label={t('settings.accentCustom')} value={customAccent} onChange={onAccentChange}
      selected={value === 'custom'} onSelect={() => onChange('custom')} />
  </AppearanceChoices>
}
