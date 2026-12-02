import { createTranslator, type MessageKey } from '../../shared/i18n/messages'
import { DEFAULT_GLASS_MATERIAL, type GlassMaterial } from '../../shared/lib/glassMaterialTokens'
import type { Locale } from '../../shared/lib/types'
import { RangeSlider } from '../../shared/ui/RangeSlider'
import { Button } from '../../shared/ui/SettingsControls'
import { SettingsDisclosure } from '../../shared/ui/SettingsDisclosure'
import './GlassMaterialSettings.css'

const controls = [
  ['transparency', 'settings.glassTransparency'],
  ['frost', 'settings.glassFrost'],
  ['parallax', 'settings.glassParallax'],
  ['highlight', 'settings.glassHighlight'],
  ['lightAngle', 'settings.glassLightAngle'],
  ['lightSpread', 'settings.glassLightSpread'],
  ['edge', 'settings.glassEdge'],
] as const satisfies ReadonlyArray<readonly [keyof GlassMaterial, MessageKey]>

interface GlassMaterialSettingsProps {
  locale: Locale
  material: GlassMaterial
  onChange: (material: GlassMaterial, key: keyof GlassMaterial) => void
  onReset?: () => void
  defaults?: Readonly<GlassMaterial>
}

export function GlassMaterialSettings({ locale, material, onChange, onReset, defaults = DEFAULT_GLASS_MATERIAL }: GlassMaterialSettingsProps) {
  const t = createTranslator(locale)
  const custom = controls.some(([key]) => material[key] !== defaults[key])
  const title = t('settings.glassMaterial')
  return <SettingsDisclosure title={title} summary={t(custom ? 'settings.glassCustom' : 'settings.glassDefault')}>
    <div className="glass-material-settings" role="group" aria-label={title}>
      {controls.map(([key, label]) => <label key={key} className="glass-material-settings__row">
        <span>{t(label)}</span>
        <RangeSlider aria-label={t(label)} aria-valuetext={`${material[key]}${key === 'lightAngle' ? '°' : '%'}`} min={0} max={key === 'lightAngle' ? 360 : 100} step={1}
          value={material[key]} onChange={event => onChange({ ...material, [key]: event.currentTarget.valueAsNumber }, key)} />
        <output aria-hidden="true">{material[key]}{key === 'lightAngle' ? '°' : '%'}</output>
      </label>)}
      <Button variant="ghost" size="compact" aria-label={t('settings.glassReset')} disabled={!custom}
        onClick={onReset ?? (() => onChange(defaults, 'frost'))}>{t('settings.reset')}</Button>
    </div>
  </SettingsDisclosure>
}
