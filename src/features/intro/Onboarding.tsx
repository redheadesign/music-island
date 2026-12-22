import { useSystemReducedTransparency } from '../../shared/ui/useSystemReducedTransparency'
import { useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Button, Notice } from '../../shared/ui/SettingsControls'
import { IslandFeedback } from '../../shared/ui/PressFeedback'
import { normalizeIslandShader } from '../../shared/lib/shaderTuning'
import { WARP_SPEED } from '../../shared/ui/warpPreset'
import { WarpMaterial } from '../../shared/ui/WarpMaterial'
import { ArrowLeft, ArrowRight, Mouse } from '../../shared/ui/SettingsIcons'
import { IslandLayoutEditor } from '../settings/IslandLayoutEditor'
import { MusicModule } from '../music/MusicModule'
import { getPreviewArtworkStyle, APPEARANCE_PREVIEW_MEDIA } from '../settings/previewMedia'
import { DictationOverlayView } from '../dictation/DictationOverlay'
import { getUiPrefs, getInterfacePalette, getInterfacePaletteStyle, getInterfaceTheme, getIslandSnowEnabled, getPlaybackWaveEnabled, usesGlassMaterial } from '../../shared/lib/uiPrefs'
import { useAdvancedGlass } from '../../shared/ui/useAdvancedGlass'
import { getGlassMaterial, glassMaterialStyle } from '../../shared/lib/glassMaterial'
import { getDictationAppearance } from '../../shared/lib/dictationAppearance'
import type { AppConfig } from '../../shared/lib/types'
import { AppLogo } from '../../shared/ui/AppLogo'
import './Onboarding.css'

export interface OnboardingProps {
  config: AppConfig
  onFinish: (enableAutostart?: boolean) => Promise<void> | void
  exePath?: string | null
  dictationShortcut?: [string, string] | null
  /** Also lets the workshop review each real step directly. */
  initialStep?: number
}

export function Onboarding({ config, onFinish, exePath, dictationShortcut, initialStep = 0 }: OnboardingProps) {
  const [step, setStep] = useState(initialStep)
  const [demoConfig, setDemoConfig] = useState(config)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const ru = config.appearance.locale !== 'en'
  const locale = ru ? 'ru' : 'en'
  const systemReduced = useReducedMotion()
  const reduced = Boolean(config.appearance.reducedMotion || systemReduced)
  const reducedTransparency = useSystemReducedTransparency()
  const interfaceTheme = getInterfaceTheme(config)
  const shader = normalizeIslandShader(getUiPrefs(demoConfig).islandShader)
  const playbackWave = getPlaybackWaveEnabled(demoConfig)
  const material = {
    'data-interface-theme': interfaceTheme,
    'data-interface-palette': getInterfacePalette(config),
    'data-reduced-transparency': reducedTransparency || undefined,
  }
  const glass = usesGlassMaterial(config)
  const { advancedGlass, desktopGlassMode, desktopLens } = getUiPrefs(config)
  const advanced = useAdvancedGlass(glass ? advancedGlass : null, getGlassMaterial(config), false, desktopGlassMode === 'system' ? false : desktopLens)
  const islandStyle = { ...getInterfacePaletteStyle(config), ...glassMaterialStyle(getGlassMaterial(config)) }
  const autostart = config.behavior.launchAtStartup
  const titles = ru ? ['Музыка', 'Настройка островка', 'Диктовка', 'Запуск вместе с Windows'] : ['Music', 'Customize the island', 'Dictation', 'Launch with Windows']
  const [binding, activation] = dictationShortcut ?? ['Ctrl+Space', 'hold_or_toggle']
  const descriptions = ru ? [
    'Наведите курсор на верхний край, чтобы открыть плеер.',
    'Перетащите кнопки в островок.',
    !binding ? 'Задайте сочетание в настройках диктовки.' : activation === 'push_to_talk' ? 'Удерживайте сочетание, пока говорите. Отпустите, чтобы вставить текст.' : 'Нажмите сочетание, говорите и нажмите его ещё раз, чтобы вставить текст.',
  ] : [
    'Move to the top edge to open the player.',
    'Drag controls into the island.',
    !binding ? 'Set a shortcut in Dictation settings.' : activation === 'push_to_talk' ? 'Hold the shortcut while speaking. Release to insert the text.' : 'Press the shortcut, speak, and press it again to insert the text.',
  ]
  const finish = async (enableAutostart?: boolean) => {
    if (busy) return
    setBusy(true); setError(false)
    try { await onFinish(enableAutostart) } catch { setError(true); setBusy(false) }
  }
  return <main className="onboarding" data-color-scheme="dark" data-interface-theme="classic" data-reduced-motion={reduced || undefined}>
    <section className="onboarding__card" aria-label={ru ? 'Знакомство с Music Island' : 'Meet Music Island'} aria-busy={busy}>
      <header className="onboarding__header"><span><AppLogo size={24} />Music Island</span>{step < 3 ? <Button variant="ghost" size="compact" disabled={busy} onClick={() => setStep(3)}>{ru ? 'Пропустить' : 'Skip'}</Button> : <span />}</header>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} className="onboarding__page" initial={{ opacity: 0, y: reduced ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .18 }}>
          <div className={`onboarding__visual onboarding__visual--${step}`}>
            {step < 2 ? <WarpMaterial speed={WARP_SPEED.resting * shader.foxSpeed} style={{ opacity: shader.foxOpacity / 100 }} reducedMotion={reduced} /> : null}
            {step === 0 ? <>
              <div
                className="onboarding__music island-root"
                {...material}
                {...advanced.attributes}
                data-cover-art="true"
                style={{ ...islandStyle, ...getPreviewArtworkStyle(glass) } as CSSProperties}
              >
                {advanced.layers}
                <IslandFeedback useArtworkColors shaderTuning={shader} className="island-card island-surface" glassOptic={glass} particles={getIslandSnowEnabled(demoConfig)} playbackWave={playbackWave} playbackMotion={playing}>
                  <MusicModule media={{ ...APPEARANCE_PREVIEW_MEDIA, playbackStatus: playing ? 'playing' : 'paused' }} progressMs={APPEARANCE_PREVIEW_MEDIA.positionMs} progressPercent={34} density="balanced" showArtwork showTitle showArtist showProgress showSource={false} showPreviousNext locale={locale} reducedMotion={reduced} onCommand={command => setPlaying(command === 'play-pause' ? !playing : true)} />
                </IslandFeedback>
              </div>
              <Mouse className="onboarding__mouse" size={27} aria-hidden="true" />
            </> : null}
            {step === 1 ? <div className="onboarding__layout settings-panel"><IslandLayoutEditor config={demoConfig} onChange={setDemoConfig} active={false} showHeading={false} /></div> : null}
            {step === 2 ? <div className="onboarding__dictation"><div className="onboarding__note"><span>{ru ? 'Новая заметка' : 'New note'}</span><p>{ru ? 'Встреча в четверг в десять.' : 'Meeting on Thursday at ten.'}</p></div><div inert aria-hidden="true"><DictationOverlayView demo advancedGlass={advancedGlass} appearance={getDictationAppearance(config)} interfaceTheme={interfaceTheme} interfacePalette={getInterfacePalette(config)} paletteStyle={getInterfacePaletteStyle(config)} glassMaterial={getGlassMaterial(config)} status={{ revision: 1, operationId: 1, phase: 'recording', ready: true, text: '', error: null, shortcutActivation: activation === 'push_to_talk' || activation === 'toggle' ? activation : 'hold_or_toggle' }} visible levels={[.2,.6,.4,.8,.9,.5,.35,.65]} text={{ committed: '', tentative: '' }} locale={locale} reducedMotion={reduced} cancel={async () => {}} copy={async () => {}} /></div>{binding ? <kbd>{binding.split('+').join(' + ')}</kbd> : null}</div> : null}
            {step === 3 ? <div className="onboarding__startup"><AppLogo size={112} alt="Music Island" /></div> : null}
          </div>
          <h1>{titles[step]}</h1>{descriptions[step] ? <p>{descriptions[step]}</p> : null}
          {step === 3 ? <div className="onboarding__detail"><small>{autostart ? ru ? 'Автозапуск включён' : 'Autostart is on' : ru ? 'Не перемещайте файл после настройки.' : 'Keep the app in this folder.'}</small>{exePath ? <details><summary>{ru ? 'Путь к приложению' : 'Application location'}</summary><code>{exePath}</code></details> : null}</div> : null}
        </motion.div>
      </AnimatePresence>
      <div className="onboarding__message">{error ? <Notice tone="danger" compact>{ru ? 'Не удалось сохранить. Повторите или выберите «Не сейчас».' : 'Could not save. Try again or choose “Not now”.'}</Notice> : null}</div>
      <footer className="onboarding__footer"><Button variant="ghost" className="onboarding__back" disabled={step === 0 || busy} aria-label={ru ? 'Назад' : 'Back'} onClick={() => setStep(step - 1)}><ArrowLeft size={18} /></Button><div className="onboarding__steps" role="group" aria-label={`${step + 1} / 4`}>{titles.map((title, index) => <button type="button" key={title} disabled={busy} aria-label={title} aria-current={step === index ? 'step' : undefined} onClick={() => setStep(index)} />)}</div><div className="onboarding__actions">{step === 3 && !autostart ? <Button variant="ghost" disabled={busy} onClick={() => void finish()}>{ru ? 'Не сейчас' : 'Not now'}</Button> : null}<Button variant="primary" disabled={busy} onClick={() => step < 3 ? setStep(step + 1) : void finish(autostart ? undefined : true)}>{busy ? ru ? 'Сохранение…' : 'Saving…' : step < 3 ? ru ? 'Далее' : 'Next' : autostart ? ru ? 'Начать' : 'Start' : ru ? 'Включить и начать' : 'Enable and start'}{step < 3 ? <ArrowRight size={17} /> : null}</Button></div></footer>
    </section>
  </main>
}
