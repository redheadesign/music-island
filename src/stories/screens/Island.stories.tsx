import type { Meta, StoryObj } from '@storybook/react-vite'
import { useEffect, useState } from 'react'
import { expect, fireEvent, fn, userEvent, waitFor, within } from 'storybook/test'
import seaStack from '../../assets/preview-sea-stack.webp'
import { OverlayShell } from '../../features/overlay/OverlayShell'
import type { IslandAppState, OverlayMode } from '../../app/useIslandApp'
import type { MediaSnapshot } from '../../shared/lib/types'
import type { LocalServer } from '../../shared/lib/localServerTypes'
import { normalizeDesktopLens, type AdvancedGlassOverrides } from '../../shared/lib/advancedGlass'
import { normalizeInterfaceTheme, type InterfaceThemeId } from '../../shared/lib/interfaceTheme'
import { getIslandLayout, moveIslandElement, withIslandLayout, zoneForIslandElement } from '../../shared/lib/islandLayout'
import { getUiPrefs } from '../../shared/lib/uiPrefs'
import { media, health } from '../fixtures'
import { emitPreviewPlaybackBass, getPreviewPlaybackBassRequest, setPreviewOpeningGate } from '../mocks/tauriApi'
import { previewReducedTransparency } from '../mocks/reducedTransparency'
import { useWorkshopConfig } from '../useWorkshopConfig'
import { useUsageController } from '../../app/usage/useUsageController'

function IslandPreview({
  locale,
  accent,
  empty = false,
  recovery = false,
  restarting = false,
  unavailable = false,
  width = 100,
  scale = 100,
  update = false,
  longTrack = false,
  assistantLimits = false,
  claudeLimits = false,
  localServersMode,
  localServersWidgetScale,
  latestMessageMode,
  interfaceTheme,
  artwork = 'warm',
  reducedMotion = false,
  startCollapsed = false,
  playbackWaveEnabled = true,
  activeWave = false,
  advancedGlass,
  desktopBend,
  factoryAppearance = false,
  allControls = false,
}: {
  locale: 'ru' | 'en'
  accent: string
  empty?: boolean
  recovery?: boolean
  restarting?: boolean
  unavailable?: boolean
  width?: number
  scale?: number
  update?: boolean
  longTrack?: boolean
  assistantLimits?: boolean
  claudeLimits?: boolean
  localServersMode?: 'expanded' | 'collapsed' | 'empty' | 'stoppable' | 'delayed'
  localServersWidgetScale?: number
  latestMessageMode?: 'expanded' | 'collapsed'
  interfaceTheme?: InterfaceThemeId
  artwork?: 'warm' | 'cool' | 'mixed' | 'missing'
  reducedMotion?: boolean
  startCollapsed?: boolean
  playbackWaveEnabled?: boolean
  activeWave?: boolean
  advancedGlass?: AdvancedGlassOverrides
  desktopBend?: number
  factoryAppearance?: boolean
  allControls?: boolean
}) {
  const [config, setConfig] = useWorkshopConfig(locale, accent, !startCollapsed && localServersMode !== 'collapsed' && latestMessageMode !== 'collapsed', interfaceTheme, factoryAppearance)
  const [localServers, setLocalServers] = useState(() => {
    if (localServersMode === 'empty') return []
    if (localServersMode === 'stoppable') return demoLocalServers.map((server) => ({ ...server, canStop: true }))
    return demoLocalServers
  })
  const [initialScanPending, setInitialScanPending] = useState(localServersMode === 'delayed')
  useEffect(() => {
    if (localServersMode !== 'delayed') return
    const complete = () => setInitialScanPending(false)
    delayedServerScan.addEventListener('complete', complete)
    return () => delayedServerScan.removeEventListener('complete', complete)
  }, [localServersMode])
  const usage = useUsageController(assistantLimits || claudeLimits)
  const connectUsage = usage.connect
  useEffect(() => { if (assistantLimits) void connectUsage('codex') }, [assistantLimits, connectUsage])
  useEffect(() => { if (claudeLimits) void connectUsage('claude') }, [claudeLimits, connectUsage])
  const [mode, setMode] = useState<OverlayMode>(startCollapsed ? 'compact' : 'expanded')
  const [waveSelected, setWaveSelected] = useState(activeWave)
  const firstCover = artwork === 'missing' ? null : artwork === 'warm' ? media.thumbnailDataUrl : alternateCovers[artwork]
  const [track, setTrack] = useState<MediaSnapshot>({
    ...media,
    hasSession: !empty,
    thumbnailDataUrl: firstCover,
  })
  const controls = allControls ? withIslandLayout(config,
    (['seekBack', 'seekForward', 'volume', 'shuffle', 'repeat', 'microphone'] as const).reduce(
      (layout, control) => moveIslandElement(layout, control, zoneForIslandElement(control)),
      localServersMode ? moveIslandElement(getIslandLayout(config), 'localServers', 'bottom') : getIslandLayout(config))) : config
  const composition = factoryAppearance && claudeLimits
    ? withIslandLayout(controls, moveIslandElement(getIslandLayout(controls), 'claude', 'right'))
    : controls
  const ui = getUiPrefs(composition)
  const app: IslandAppState = {
    config: {
      ...config,
      appearance: { ...config.appearance, reducedMotion },
      layout: { ...config.layout, width, scale },
      media: { ...config.media, protocol: unavailable ? 'smtc' : 'yandex-direct', directYandexConsent: !unavailable },
      plugins: {
        ...config.plugins,
        enabled: latestMessageMode ? ['dictation'] : config.plugins.enabled,
        settings: {
          ...config.plugins.settings,
          ui: { ...ui, ...(advancedGlass && { advancedGlass }),
            ...(desktopBend !== undefined && { desktopLens: { ...normalizeDesktopLens(ui.desktopLens), bend: desktopBend } }),
            playbackWaveEnabled, localServersEnabled: ui.localServersEnabled ?? Boolean(localServersMode), localServersWidgetScale: localServersWidgetScale ?? ui.localServersWidgetScale, showLatestDictationMessage: Boolean(latestMessageMode), forceIslandUpdateBanner: update && !ui.islandUpdateSnoozedUntil },
          usage: { codexEnabled: assistantLimits, claudeEnabled: claudeLimits },
        },
      },
    },
    media: {
      ...track,
      ...(unavailable ? { provider: 'smtc', smtcHealth: 'unavailable' } as const : {}),
      ...(longTrack ? { title: 'Очень длинное название композиции — концертная версия с оркестром', artist: 'Первый исполнитель, второй исполнитель и симфонический оркестр' } : {}),
    },
    mode,
    setMode,
    progressMs: track.positionMs,
    progressPercent: ((track.positionMs ?? 0) / (track.durationMs || 1)) * 100,
    smtcHealth: health,
    mediaSessions: [],
    waveContext: activeWave ? {
      supported: true,
      isMyWave: true,
      active: waveSelected ? { id: 'preview-wave', label: 'Энергичная', removable: true, iconUrl: null } : null,
      presets: [],
    } : null,
    autostartError: null,
    configLoaded: true, configLoadFailed: false, retryConfigLoad: () => {},
    autostartStatus: null,
    updateConfig: async (next) => {
      setConfig(next)
    },
    sendCommand: async (command) => {
      onCommand(command)
      setTrack((value) => {
        if (command === 'play-pause')
          return {
            ...value,
            playbackStatus:
              value.playbackStatus === 'playing' ? 'paused' : 'playing',
          }
        if (command === 'next' || command === 'previous') {
          const second = value.trackId === media.trackId
          return { ...value, trackId: second ? 'workshop-track-two' : media.trackId, title: second ? 'Night Walk' : media.title,
            thumbnailDataUrl: second ? alternateCovers.mixed : firstCover, positionMs: 0 }
        }
        if (command === 'like') return { ...value, isLiked: !value.isLiked }
        if (command === 'dislike') return { ...value, isDisliked: !value.isDisliked }
        if (command === 'toggle-shuffle') return { ...value, isShuffleActive: !value.isShuffleActive }
        if (command === 'cycle-repeat') return { ...value, repeatMode: value.repeatMode === 'off' ? 'one' : 'off' }
        if (typeof command === 'object' && 'seek' in command)
          return { ...value, positionMs: command.seek.positionMs }
        return value
      })
    },
    refreshMediaSessions: noop,
    refreshWaveContext: noop,
    selectWavePreset: noop,
    clearWaveSelection: async () => { setWaveSelected(false) },
    resetPosition: noop,
    openSettingsWindow: openSettings,
    directNeedsRecovery: recovery,
    directReloadBusy: restarting,
    restartDirect: async () => ({
      state: 'connected',
      message: 'Preview',
      port: null,
      executablePath: null,
    }),
  }
  return <OverlayShell app={app} usage={usage} latestDictation={latestMessageMode ? { message: demoDictationMessage, copy: copyHistoryMessage } : undefined} localServers={localServersMode ? {
    initialScanPending,
    servers: initialScanPending ? [] : localServers,
    open: openLocalServer,
    stop: async (server) => {
      stopLocalServer(server)
      setLocalServers((current) => current.filter((row) => row.pid !== server.pid))
    },
    stopAll: async (servers) => {
      stopAllLocalServers(servers)
      const pids = new Set(servers.map((server) => server.pid))
      setLocalServers((current) => current.filter((row) => !pids.has(row.pid)))
    },
  } : undefined} />
}
const delayedServerScan = new EventTarget()
const demoLocalServers: LocalServer[] = [
  { id: 'vite-5173', pid: 12684, processName: 'node.exe', host: '127.0.0.1', port: 5173, canStop: true },
  { id: 'vite-4173', pid: 12684, processName: 'node.exe', host: '127.0.0.1', port: 4173, canStop: true },
  { id: 'python-8000', pid: 4780, processName: 'python.exe', host: '[::1]', port: 8000, canStop: false },
]
const noop = async () => {}
const alternateCovers = {
  cool: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#1885d4"/><circle cx="112" cy="90" r="58" fill="#19afbb"/></svg>')}`,
  mixed: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#cfaa0f"/><rect x="127" width="73" height="200" fill="#9124be"/></svg>')}`,
}
const demoDictationMessage = {
  id: 42, timestamp: 1784465200,
  text: 'На встрече обсудим макеты, согласуем следующий шаг и разошлём короткие итоги команде.',
}
const copyHistoryMessage = fn(async (_id: number) => {}).mockName('dictation.copyHistoryMessage')
const onCommand = fn().mockName('island.command')
const openSettings = fn(async () => {}).mockName('island.openSettings')
const openLocalServer = fn(async (_server: LocalServer) => {}).mockName('localServers.open')
const stopLocalServer = fn<(server: LocalServer) => void>().mockName('localServers.stop')
const stopAllLocalServers = fn<(servers: readonly LocalServer[]) => void>().mockName('localServers.stopAll')
const meta = {
  title: 'Screens/Island',
  component: IslandPreview,
  args: { locale: 'ru', accent: '#f76100', empty: false },
  argTypes: {
    locale: { table: { disable: true } },
    accent: { table: { disable: true } },
  },
  parameters: {
    handlesInterfaceTheme: true,
    workshop: {
      width: 850,
      height: 500,
      note: 'Настоящая оболочка островка, закреплённая для просмотра. Нативные зоны наведения и DPI проверяются отдельно в Windows.',
    },
  },
  globals: { surface: 'desktop' },
  render: (args, context) => (
    <IslandPreview
      {...args}
      key={`${context.id}-${args.empty}-${args.artwork}`}
      locale={context.globals.locale}
      accent={context.globals.accent}
      interfaceTheme={normalizeInterfaceTheme(context.globals.interfaceTheme)}
    />
  ),
} satisfies Meta<typeof IslandPreview>
export default meta
export const Pinned: StoryObj<typeof meta> = { name: 'Закреплённый островок' }
export const Glass: StoryObj<typeof meta> = { name: 'Стеклянный островок', globals: { interfaceTheme: 'glass' } }
export const FactoryGlass: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · заводской пресет', args: { factoryAppearance: true, width: 117, scale: 82, localServersMode: 'expanded' },
  play: async ({ canvasElement }) => {
    const surface = await waitFor(() => {
      const node = canvasElement.querySelector<HTMLElement>('.island-root[data-interface-palette="grove"]')
      expect(node).toBeInTheDocument()
      return node!
    })
    await expect(surface.style.getPropertyValue('--glass-frost-strength')).toBe('0.2')
    await waitFor(() => expect(canvasElement.querySelector('.island-local-servers')).toBeInTheDocument())
    await waitFor(() => expect(canvasElement.querySelector('.island-feedback__ambient')).toHaveAttribute('data-bass-gain', '3'))
    if (matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches) return
    const track = within(canvasElement).getByRole('slider', { name: /Позиция трека|Seek track/ })
    const card = track.closest('.island-card')!
    const edge = () => getComputedStyle(track, '::before')
    await expect(getComputedStyle(track).backdropFilter).toContain('blur(16px)')
    await expect(edge().backgroundImage).toContain('linear-gradient')
    await expect(edge().maskImage).toContain('linear-gradient')
    await expect(edge().pointerEvents).toBe('none')
    for (const x of [.15, .85]) {
      const rect = track.getBoundingClientRect()
      track.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse',
        clientX: rect.left + rect.width * x, clientY: rect.top + rect.height / 2 }))
      await waitFor(() => expect(edge().backgroundImage).toContain(`at ${x * 100}% `))
      await expect(card).not.toHaveAttribute('data-glass-light')
    }
    card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }))
    await expect(track).not.toHaveAttribute('data-glass-light')
  },
}
async function checkPlayerGlyphs(root: HTMLElement) {
  const modes = root.querySelectorAll<HTMLButtonElement>('.playback-mode-button')
  await expect(modes).toHaveLength(2)
  await expect(root.querySelectorAll('.seek-step-button')).toHaveLength(2)
  await expect(root.querySelector('.system-volume__button')).toBeInTheDocument()
  await expect(root.querySelectorAll('[data-island-action]')).toHaveLength(3)
  const pin = root.querySelector('[data-island-action="pin"]')!
  const settings = root.querySelector('[data-island-action="settings"]')!
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(getComputedStyle(pin).color).not.toBe(getComputedStyle(settings).color)
  for (const mode of modes) {
    await userEvent.click(mode)
    await expect(mode).toHaveAttribute('aria-pressed', 'true')
    await expect(mode.querySelector('.playback-mode-button__dot')).toBeVisible()
  }
  for (const button of root.querySelectorAll('.player-row button:not(.progress-track), [data-island-action]')) {
    await expect(button).toHaveAttribute('data-island-control', 'glyph')
    await expect(getComputedStyle(button).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    await expect(getComputedStyle(button).backgroundImage).toBe('none')
    await expect(getComputedStyle(button).boxShadow).toBe('none')
    await expect(getComputedStyle(button).backdropFilter).toBe('none')
    await expect(getComputedStyle(button, '::before').content).toBe('none')
  }
}
export const ClassicControls: StoryObj<typeof meta> = {
  name: 'Классика · все кнопки без подложек',
  globals: { interfaceTheme: 'classic' },
  args: { allControls: true },
  play: async ({ canvasElement }) => {
    if (matchMedia('(forced-colors: active)').matches) return
    const root = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>('.island-root--open[data-interface-theme="classic"]')
      expect(element).toBeInTheDocument()
      return element!
    })
    await checkPlayerGlyphs(root)
  },
}
export const AdvancedGlassSurfaces: StoryObj<typeof meta> = {
  ...Glass,
  name: 'Стекло · независимые поверхности',
  args: {
    allControls: true,
    advancedGlass: {
      body: { transparency: 75, background: '#242c2c', bend: .45, dispersion: .4, frost: 6.5 },
      transport: { rim: .23, bend: .45, dispersion: .4, frost: 1, background: '#ff00ff', text: '#ffecce' },
      buttons: { bend: .45, dispersion: .4, frost: 7.5, rim: .3, background: '#ff00ff' },
      progressTrack: { radius: 14, height: 48, text: '#fff0d0', textSize: 15, frost: 12 },
      progressFill: { radius: 6, brightness: 135 },
    },
  },
  play: async ({ canvasElement }) => {
    const root = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>('.island-root--open[data-glass-scope]:has(.progress-track .progress-fill)')
      expect(element).toBeInTheDocument()
      return element!
    })
    if (matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches) return
    const track = root.querySelector<HTMLElement>('.progress-track')!
    const fill = track.querySelector<HTMLElement>('.progress-fill')!
    const card = root.querySelector<HTMLElement>('.island-card')!
    const lens = root.querySelector<HTMLElement>('.island-card .lg-glass')!
    const bodyField = getComputedStyle(lens).backdropFilter.match(/url\(["']?#([^"')]+)/)?.[1]
    await expect(bodyField && root.ownerDocument.getElementById(bodyField)).toHaveAttribute('primitiveUnits', 'objectBoundingBox')
    await expect(getComputedStyle(lens).boxShadow).toBe('none')
    await expect(getComputedStyle(lens).backdropFilter).toContain('blur(6.5px)')
    await expect(parseFloat(getComputedStyle(card).getPropertyValue('--glass-region-blur'))).toBeCloseTo(4.875)
    // Older profiles contained player-only optics. They must not recreate the
    // diagonal reflection on the desktop after an upgrade.
    root.dataset.nativeBackdrop = 'active'
    await expect(getComputedStyle(lens, '::after').backgroundImage).toBe('none')
    await expect(getComputedStyle(lens).backdropFilter).toBe('none')
    await checkPlayerGlyphs(root)
    await expect(getComputedStyle(card.querySelector('.play-button')!).color).toBe('rgb(255, 236, 206)')
    await expect(getComputedStyle(track).backdropFilter).toContain('blur(12px)')
    await expect(getComputedStyle(fill).userSelect).toBe('none')
    delete root.dataset.nativeBackdrop
    await expect(getComputedStyle(track).backdropFilter).toContain('blur(12px)')
    await expect(getComputedStyle(track).height).toBe('48px')
    for (const button of track.parentElement!.querySelectorAll('.reaction-button')) {
      await expect(getComputedStyle(button).height).toBe('36px')
    }
    await expect(getComputedStyle(track).borderRadius).toBe('14px')
    await expect(getComputedStyle(track.querySelector('.progress-content')!).color).toBe('rgb(255, 240, 208)')
    await expect(getComputedStyle(fill).borderRadius).toBe('6px')
    await expect(getComputedStyle(fill).getPropertyValue('--progress-fill-tone-weight').trim()).toBe('35%')
  },
}
export const GlassOpticalSurface: StoryObj<typeof meta> = {
  ...Glass,
  name: 'Стекло · оптический край островка',
  parameters: { workshop: { backdrop: seaStack } },
  args: { artwork: 'cool' },
  play: async ({ canvasElement }) => {
    const card = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>('.island-card[data-island-optical]')
      expect(element).toBeInTheDocument()
      return element!
    })
    const frame = card.querySelector<HTMLElement>(':scope > .island-glass-optic')!
    await expect(frame).toHaveAttribute('aria-hidden', 'true')
    await expect(getComputedStyle(frame).pointerEvents).toBe('none')
    await expect(getComputedStyle(frame).overflow).toBe('hidden')
    await expect(frame.querySelector('button, a, input')).toBeNull()
    const button = card.querySelector('button')!
    await expect(getComputedStyle(button).filter).toBe('none')
    const lens = frame.querySelector(':scope > .lg-glass')!
    if (matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more)').matches) {
      await expect(lens).not.toBeVisible()
      return
    }
    const radius = parseFloat(getComputedStyle(card).borderBottomLeftRadius)
    await expect(radius).toBeGreaterThan(0)
    await expect(parseFloat(getComputedStyle(lens).borderTopLeftRadius)).toBe(radius)
    await expect(parseFloat(getComputedStyle(lens).top)).toBe(-radius)
    // The browser samples one shared optical field on each visible plate.
    if (/Chrom(?:e|ium)\//.test(navigator.userAgent)) {
      const field = getComputedStyle(lens).backdropFilter.match(/url\(["']?#([^"')]+)/)?.[1]
      const definition = field && card.ownerDocument.getElementById(field)
      await expect(definition).toHaveAttribute('primitiveUnits','objectBoundingBox')
      await expect(definition && definition.querySelectorAll('feDisplacementMap[in2="bezel"]')).toHaveLength(3)
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const move = (target: Element, x: number, y: number) => target.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }),
    )
    const edge = card.getBoundingClientRect()
    const restingSheen = getComputedStyle(frame, '::after').backgroundImage
    await expect(restingSheen).toBe('none')
    card.style.setProperty('--glass-parallax-strength', '1')
    for (const x of [.1, .9]) {
      move(card, edge.left + edge.width * x, edge.top + edge.height / 2)
      await new Promise(requestAnimationFrame)
      await expect(getComputedStyle(frame, '::after').backgroundImage).toBe(restingSheen)
      await expect(frame.style.getPropertyValue('--glass-light-x')).toBe('')
    }
    card.style.removeProperty('--glass-parallax-strength')
    await expect(card).not.toHaveAttribute('data-glass-light')
    await expect(getComputedStyle(lens).boxShadow).toBe('none')
    await expect(getComputedStyle(lens, '::before').content).toBe('none')
    for (const control of card.querySelectorAll<HTMLButtonElement>('button:enabled:not([data-island-control="glyph"])')) {
      const { left, top, width, height } = control.getBoundingClientRect()
      move(control.querySelector('svg, span') ?? control, left + width / 2, top + height / 2)
      await waitFor(() => expect(control).toHaveAttribute('data-glass-light'))
      await expect(card).not.toHaveAttribute('data-glass-light')
      await expect(getComputedStyle(frame, '::after').backgroundImage).toBe(restingSheen)
      const idle = getComputedStyle(lens, '::after')
      await expect(idle.opacity).toBe('0')
      await expect(idle.backgroundImage).toBe('none')
      await expect(idle.transitionDuration).toBe('0s')
    }
    move(card, edge.left + edge.width / 2, edge.top + edge.height / 2)
    await new Promise(requestAnimationFrame)
    await expect(card.querySelector('[data-glass-light]')).toBeNull()
    await expect(card).not.toHaveAttribute('data-glass-light')
  },
}
export const GlassControlLenses: StoryObj<typeof meta> = {
  ...Glass,
  name: 'Стекло · кнопки плеера рядом с виджетом Codex',
  args: { artwork: 'cool', assistantLimits: true },
  globals: { ...Glass.globals, locale: 'en', accent: '#f76100' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const previous = await canvas.findByRole('button', { name: /^(?:Previous|Предыдущий трек)$/ })
    const pause = canvas.getByRole('button', { name: /^(?:Pause|Пауза)$/ })
    const next = canvas.getByRole('button', { name: /^(?:Next|Следующий трек)$/ })
    const like = canvas.getByRole('button', { name: 'Like' })
    const dislike = canvas.getByRole('button', { name: 'Dislike' })
    const settings = canvas.getByRole('button', { name: 'Open settings' })
    const seek = canvas.getByRole('slider', { name: /Позиция трека|Seek track/ })
    const documentView = canvasElement.ownerDocument.defaultView!
    const forcedColors = documentView.matchMedia('(forced-colors: active)').matches
    if (!forcedColors && !documentView.matchMedia('(prefers-reduced-transparency: reduce)').matches) {
      for (const button of [previous, next, pause, seek, like, dislike, settings]) {
        await expect(documentView.getComputedStyle(button).backdropFilter).toBe('none')
      }
      for (const button of [previous, next, pause, settings]) {
        await expect(documentView.getComputedStyle(button).backgroundColor).toBe('rgba(0, 0, 0, 0)')
        await expect(documentView.getComputedStyle(button).backgroundImage).toBe('none')
        await expect(documentView.getComputedStyle(button).boxShadow).toBe('none')
        await expect(documentView.getComputedStyle(button, '::before').content).toBe('none')
      }
      for (const button of [previous, next]) {
        await expect(button.querySelector('svg')!.getBoundingClientRect().width).toBeGreaterThan(22)
      }
      for (const reaction of [like, dislike]) {
        await expect(documentView.getComputedStyle(reaction).backgroundColor).toBe('rgba(0, 0, 0, 0)')
        await expect(documentView.getComputedStyle(reaction).backgroundImage).toBe('none')
        await expect(documentView.getComputedStyle(reaction, '::before').content).toBe('none')
        await expect(reaction.getBoundingClientRect().height / seek.getBoundingClientRect().height).toBeCloseTo(.75)
      }
      const codex = canvasElement.querySelector('.usage-chip__compact-provider[data-usage-provider="codex"]')!
      await expect(documentView.getComputedStyle(codex).boxShadow).toContain('inset')
    }
    await userEvent.click(previous)
    await expect(onCommand).toHaveBeenLastCalledWith('previous')
    await userEvent.tab()
    await expect(pause).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByRole('button', { name: /^(?:Play|Воспроизвести)$/ })).toHaveFocus()
    await userEvent.click(next)
    await expect(onCommand).toHaveBeenLastCalledWith('next')
    // Changing the track remounts the reaction glyphs to reset their animations.
    const currentDislike = canvas.getByRole('button', { name: 'Dislike' })
    const currentLike = canvas.getByRole('button', { name: 'Like' })
    await userEvent.click(currentDislike)
    await expect(currentDislike).toHaveAttribute('aria-pressed', 'true')
    await expect(currentDislike.querySelector('svg')).toHaveAttribute('fill', 'currentColor')
    if (!forcedColors) await expect(documentView.getComputedStyle(currentDislike).boxShadow).toBe('none')
    await userEvent.click(currentDislike)
    await userEvent.click(currentLike)
    await expect(currentLike).toHaveAttribute('aria-pressed', 'true')
    await expect(currentLike.querySelector('svg')).toHaveAttribute('fill', 'currentColor')
    if (!forcedColors) {
      await expect(documentView.getComputedStyle(currentLike).boxShadow).toBe('none')
      await expect(documentView.getComputedStyle(currentLike).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    }
    await userEvent.tab()
    await expect(settings).toHaveFocus()
    await expect(documentView.getComputedStyle(settings).outlineStyle).not.toBe('none')
    await userEvent.click(settings)
    await expect(openSettings).toHaveBeenCalled()
  },
}
export const GlassControlLensesReducedTransparency: StoryObj<typeof meta> = {
  ...GlassControlLenses,
  name: 'Стекло · кнопки с пониженной прозрачностью',
  beforeEach: previewReducedTransparency,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const settings = await canvas.findByRole('button', { name: 'Open settings' })
    const seek = canvas.getByRole('slider', { name: /Позиция трека|Seek track/ })
    await expect(settings.closest('.island-root')).toHaveAttribute('data-reduced-transparency', 'true')
    await expect(canvasElement.querySelector('.island-glass-optic .lg-glass')).not.toBeVisible()
    await expect(canvasElement.querySelector('.island-glass-optic feDisplacementMap')).toBeNull()
    await expect(canvasElement.ownerDocument.defaultView!.getComputedStyle(settings).backdropFilter).toBe('none')
    await expect(canvasElement.ownerDocument.defaultView!.getComputedStyle(seek).backdropFilter).toBe('none')
  },
}
export const LightGlassControlLensesReducedTransparency: StoryObj<typeof meta> = {
  ...GlassControlLensesReducedTransparency,
  name: 'Светлое стекло · кнопки без прозрачности',
  globals: { ...GlassControlLensesReducedTransparency.globals, interfaceTheme: 'glass-light' },
}
export const CoverMatchedActions: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · смена цвета прогресса, лайка и Моей волны',
  args: { artwork: 'cool', activeWave: true, reducedMotion: true },
  globals: { ...Glass.globals, locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const heart = await canvas.findByRole('button', { name: 'Like' })
    const clear = await canvas.findByRole('button', { name: /Выключить подборку/ })
    const track = await canvas.findByRole('slider', { name: /Seek track/ })
    const root = track.closest<HTMLElement>('.island-root')!
    await waitFor(() => expect(root.style.getPropertyValue('--artwork-progress-color')).toBeTruthy())
    const coverHue = () => root.style.getPropertyValue('--artwork-progress-color').trim()
    const playbackHue = () => getComputedStyle(root).getPropertyValue('--island-playback-hue').trim()
    const firstHue = coverHue()
    await expect(playbackHue()).toBe(firstHue)
    await fireEvent.click(heart)
    await expect(heart).toHaveAttribute('aria-pressed', 'true')
    if (matchMedia('(forced-colors: active), (prefers-contrast: more), (prefers-reduced-transparency: reduce)').matches) return
    const firstInk = getComputedStyle(heart).color
    const firstWash = getComputedStyle(track).backgroundImage
    const fill = () => getComputedStyle(root.querySelector('.progress-fill')!).backgroundImage
    const firstFill = fill()
    await expect(getComputedStyle(clear).color).toBe(firstInk)
    await fireEvent.click(canvas.getByRole('button', { name: 'Next' }))
    await waitFor(async () => {
      await expect(coverHue()).toBeTruthy()
      await expect(coverHue()).not.toBe(firstHue)
      await expect(playbackHue()).toBe(coverHue())
      await expect(fill()).not.toBe(firstFill)
      const current = canvas.getByRole('button', { name: 'Remove like' })
      await expect(getComputedStyle(current).color).not.toBe(firstInk)
      await expect(getComputedStyle(current).color).toBe(getComputedStyle(clear).color)
      await expect(getComputedStyle(canvas.getByRole('slider', { name: /Seek track/ })).backgroundImage).not.toBe(firstWash)
    })
  },
}
export const LightCoverMatchedActions: StoryObj<typeof meta> = {
  ...CoverMatchedActions, name: 'Светлое стекло · смена цвета прогресса, лайка и Моей волны',
  args: { ...CoverMatchedActions.args, advancedGlass: { progressTrack: { background: '#29455a' } } },
  globals: { ...CoverMatchedActions.globals, interfaceTheme: 'glass-light' },
  play: async context => {
    await CoverMatchedActions.play!(context)
    if (matchMedia('(forced-colors: active), (prefers-contrast: more), (prefers-reduced-transparency: reduce)').matches) return
    const track = within(context.canvasElement).getByRole('slider', { name: 'Seek track' })
    const paint = getComputedStyle(track)
    const pigmentWeight = parseFloat(paint.getPropertyValue('--island-track-pigment-weight')) / 100
    const sample = context.canvasElement.ownerDocument.createElement('canvas').getContext('2d')!
    sample.fillStyle = paint.backgroundColor
    sample.fillRect(0, 0, 1, 1)
    const alpha = sample.getImageData(0, 0, 1, 1).data[3]
    await expect(alpha).toBe(Math.round(pigmentWeight * 255))
  },
}
export const GlassCoolCover: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · рябь в цветах обложки и акцент на прогрессе', args: { artwork: 'cool' },
  play: async ({ canvasElement }) => {
    const forcedColors = matchMedia('(forced-colors: active)').matches
    const island = canvasElement.querySelector<HTMLElement>('.island-root')!
    await waitFor(() => expect(island).toHaveAttribute('data-cover-art', 'true'))
    const blue = Number(island.style.getPropertyValue('--artwork-primary').split(',')[2])
    await expect(blue).toBeGreaterThan(190)
    await waitFor(async () => {
      const progress = canvasElement.querySelector('.progress-fill')
      await expect(progress).toBeInTheDocument()
      const style = getComputedStyle(progress!)
      if (forcedColors) {
        await expect(style.backgroundImage).toBe('none')
        await expect(style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
      } else {
        await expect(style.backgroundImage).toContain('linear-gradient')
      }
    })
    const fill = canvasElement.querySelector('.progress-fill')!
    const frame = canvasElement.querySelector('.progress-visual')!
    const backdrop = canvasElement.querySelector('.island-card .island-feedback__rings')!
    const layer = backdrop.closest('.island-feedback__layer')!
    await expect(layer.previousElementSibling).toHaveClass('island-glass-optic')
    await expect(fill.getBoundingClientRect().height).toBeCloseTo(frame.getBoundingClientRect().height)
    await expect(getComputedStyle(frame, '::before').content).toBe('none')
    await expect(getComputedStyle(frame, '::after').content).toBe('none')
    if (!forcedColors && !matchMedia('(prefers-reduced-transparency: reduce)').matches) {
      await expect(getComputedStyle(backdrop, '::before').backgroundImage).toContain('radial-gradient')
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const front = getComputedStyle(backdrop, '::before')
        const following = getComputedStyle(backdrop, '::after')
        await expect(front.animationName).toBe('island-glass-wave-out')
        await expect(following.transformOrigin).toBe(front.transformOrigin)
        await expect(Number.parseFloat(following.animationDelay)).toBeLessThan(Number.parseFloat(front.animationDelay))
        await expect(Number.parseFloat(front.animationDelay)).toBeLessThan(0)
      }
    }
    if (!forcedColors && !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia('(prefers-reduced-transparency: reduce)').matches) {
      const particles = [...canvasElement.querySelectorAll('.island-particles > i')]
      await expect(particles.length).toBeGreaterThan(2)
      await expect(new Set(particles.map(particle => getComputedStyle(particle).animationDelay)).size).toBe(particles.length)
      await expect(getComputedStyle(particles[0]).animationName).toBe('island-particle-fall')
    }
  },
}
export const GlassWithoutCover: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · цвета островка без обложки', args: { artwork: 'missing' },
  globals: { ...Glass.globals, locale: 'en', accent: '#d932aa' },
  play: async ({ canvasElement }) => {
    const rings = await waitFor(() => {
      const element = canvasElement.querySelector('.island-feedback__rings')
      expect(element).toBeInTheDocument()
      return element!
    })
    const style = getComputedStyle(rings)
    await expect(style.getPropertyValue('--island-wave-primary').trim()).toBe(style.getPropertyValue('--accent').trim())
    const root = rings.closest<HTMLElement>('.island-root')!
    const hue = () => getComputedStyle(root).getPropertyValue('--island-playback-hue').trim()
    const fallback = root.style.getPropertyValue('--island-progress-primary').trim()
    await expect(root.style.getPropertyValue('--accent')).toBe('#d932aa')
    await expect(fallback).toBeTruthy()
    await expect(hue()).toBe(fallback)
    const canvas = within(canvasElement)
    // The animation layer mounts before the opening handshake enables input.
    await fireEvent.click(await canvas.findByRole('button', { name: /^(Next|Следующий трек)$/ }))
    await waitFor(() => expect(root).toHaveAttribute('data-cover-art', 'true'))
    await expect(hue()).toBe(root.style.getPropertyValue('--artwork-progress-color').trim())
    await fireEvent.click(await canvas.findByRole('button', { name: /^(Previous|Предыдущий трек)$/ }))
    await waitFor(() => expect(root).not.toHaveAttribute('data-cover-art'))
    await expect(hue()).toBe(fallback)
  },
}
export const GlassReactiveWave: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · волна реагирует на бас', args: { artwork: 'cool' },
  globals: { ...Glass.globals, locale: 'en' },
  play: async ({ canvasElement }) => {
    if (matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)').matches) return
    const layer = await waitFor(() => {
      const node = canvasElement.querySelector<HTMLElement>('.island-card .island-feedback__ambient')
      expect(node).toBeInTheDocument()
      return node!
    })
    const nextRequest = (previous?: number) => waitFor(() => {
      const request = getPreviewPlaybackBassRequest()
      expect(request).toBeDefined()
      expect(request).not.toBe(previous)
      return request!
    }, { timeout: 4000 })
    const initial = await nextRequest()
    const canvas = within(canvasElement)
    const rings = layer.querySelector<HTMLElement>('.island-feedback__rings')!
    const fronts = () => rings.getAnimations({ subtree: true }).filter(
      animation => animation instanceof CSSAnimation && animation.animationName === 'island-glass-wave-out',
    )
    async function checkMotion(request: number) {
      const waves = await waitFor(() => { const items = fronts(); expect(items).toHaveLength(2); return items })
      const peaks = () => waves.map(wave => Math.max(
        ...(wave.effect as KeyframeEffect).getKeyframes().map(frame => Number(frame.opacity)),
      ))
      const restingPeaks = peaks()
      emitPreviewPlaybackBass(1, request)
      await expect(waves.every(wave => wave.playbackRate > 1 && wave.playbackRate <= 1.141)).toBe(true)
      for (const [index, peak] of peaks().entries()) {
        await expect(restingPeaks[index]).toBeCloseTo(.32)
        await expect(peak).toBeGreaterThan(restingPeaks[index] * 1.6)
      }
    }

    const particles = [...layer.querySelectorAll('.island-particles > i')]
    await checkMotion(initial)
    await userEvent.click(canvas.getByRole('button', { name: /^(?:Next|Следующий)$/ }))
    const skipped = await nextRequest(initial)
    emitPreviewPlaybackBass(1, initial)
    await expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('')
    await checkMotion(skipped)

    const seek = canvas.getByRole('slider', { name: /^(?:Seek track|Позиция трека)$/ })
    seek.focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(Number(seek.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    // The Direct stream briefly ends during seek; the displayed transport remains Playing.
    const recovered = await nextRequest(skipped)
    await checkMotion(recovered)

    await userEvent.click(canvas.getByRole('button', { name: /^(?:Pause|Пауза)$/ }))
    await waitFor(() => expect(getPreviewPlaybackBassRequest()).toBeUndefined())
    await expect(layer).toHaveAttribute('data-playback-motion', 'paused')
    await expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('')
    await expect(getComputedStyle(rings, '::before').animationName).toBe('island-glass-wave-in')
    await expect(getComputedStyle(layer.querySelector('.island-particles')!).display).toBe('block')
    await userEvent.click(canvas.getByRole('button', { name: /^(?:Play|Воспроизвести)$/ }))
    const resumed = await nextRequest(recovered)
    emitPreviewPlaybackBass(1, recovered)
    await expect(rings.style.getPropertyValue('--island-wave-drive')).toBe('')
    await checkMotion(resumed)
    await expect([...layer.querySelectorAll('.island-particles > i')]).toEqual(particles)
  },
}
export const GlassBackgroundOff: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · фон отключён', args: { artwork: 'cool', playbackWaveEnabled: false },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.island-card')).toBeVisible())
    const ambient = canvasElement.querySelector<HTMLElement>('.island-feedback__ambient')!
    await expect(ambient).not.toHaveAttribute('data-playback-wave')
    await expect(ambient.querySelector('.island-feedback__rings')).toBeNull()
    await expect(ambient.querySelector('.island-particles')).toBeInTheDocument()
    await expect(getPreviewPlaybackBassRequest()).toBeUndefined()
    await waitFor(() => expect(canvasElement.querySelector('.island-root')).toHaveAttribute('data-cover-art', 'true'))
  },
}
export const GlassEdge: StoryObj<typeof meta> = {
  ...Glass,
  name: 'Стекло · верхняя кромка при наведении',
  args: { startCollapsed: true },
  parameters: { workshop: { width: 850, height: 400, note: 'Подведите указатель к полосе, затем к её верхней границе, чтобы раскрыть плеер.' } },
}
export const GlassEdgeGesture: StoryObj<typeof meta> = {
  ...GlassEdge, name: 'Стекло · отклик и раскрытие от верхней кромки',
  play: async ({ args, canvasElement }) => {
    const trigger = canvasElement.querySelector<HTMLElement>('.edge-trigger')!
    const cue = trigger.querySelector('.edge-peek')!
    const island = canvasElement.querySelector('.island-root')!
    const rect = trigger.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    const approach = { clientX: center, clientY: rect.top + 9, pointerType: 'mouse' }
    const contact = { ...approach, clientY: rect.top + 1 }

    await expect(document.elementFromPoint(approach.clientX, approach.clientY)).toBe(trigger)
    await expect(island).toHaveClass('island-root--collapsed')
    await expect(cue).not.toBeVisible()
    fireEvent.pointerOver(trigger, approach)
    fireEvent.pointerMove(trigger, approach)
    await waitFor(() => expect(cue).toBeVisible())
    await expect(island).toHaveClass('island-root--collapsed')
    if (args.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await expect(getComputedStyle(cue).transitionDuration).toBe('0s')
    }

    fireEvent.pointerOut(trigger, { ...approach, clientY: rect.bottom + 20, relatedTarget: canvasElement })
    await waitFor(() => expect(trigger).not.toHaveClass('edge-trigger--peeking'))
    await waitFor(() => expect(cue).not.toBeVisible())
    await expect(island).toHaveClass('island-root--collapsed')

    let acknowledge!: () => void
    setPreviewOpeningGate(new Promise<void>(resolve => { acknowledge = resolve }))
    try {
      fireEvent.pointerOver(trigger, contact)
      fireEvent.pointerMove(trigger, contact)
      await waitFor(() => expect(island).toHaveClass('island-root--opening'), { timeout: 2000 })
      await expect(cue).toBeVisible()
      await expect(trigger).toHaveClass('edge-trigger--peeking')
      await expect(Number(trigger.style.getPropertyValue('--peek-progress'))).toBe(1)
      // The same fully inflated cue must survive a delayed native acknowledgment.
      await new Promise(requestAnimationFrame)
      await expect(cue).toBeVisible()
    } finally {
      acknowledge()
      setPreviewOpeningGate()
    }
    await waitFor(() => expect(island).toHaveClass('island-root--open'), { timeout: 2000 })
    const pause = within(canvasElement).getByRole('button', { name: /^(?:Pause|Пауза)$/ })
    await expect(pause.closest('[inert]')).toBeNull()
    await expect(island.querySelector('.island-feedback__ambient')).toHaveAttribute('data-wave-phase', 'steady')
    await expect(island.querySelector('.island-feedback__launch')).toBeNull()
    fireEvent.click(pause)
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: /^(?:Play|Воспроизвести)$/ })).toBeInTheDocument())
  },
}
export const GlassEdgeReducedMotion: StoryObj<typeof meta> = {
  ...GlassEdgeGesture, name: 'Стекло · верхняя кромка без движения', args: { startCollapsed: true, reducedMotion: true },
}
export const GlassWidgetReveal: StoryObj<typeof meta> = {
  ...GlassEdgeGesture,
  name: 'Раскрытие островка · виджеты после первого сканирования',
  args: { startCollapsed: true, localServersMode: 'delayed', latestMessageMode: 'expanded', activeWave: true },
  parameters: { workshop: { width: 850, height: 640 } },
  play: async (context) => {
    // The first player click completes while native discovery is still outstanding.
    await GlassEdgeGesture.play!(context)
    const { canvasElement } = context
    const card = canvasElement.querySelector('.island-card')!
    const settings = within(canvasElement).getByRole('button', { name: 'Open settings' })
    const before = settings.getBoundingClientRect()
    await expect(canvasElement.querySelector('.wave-selection-chip')).toBeVisible()
    await expect(canvasElement.querySelector('.island-latest-dictation')).toBeNull()
    delayedServerScan.dispatchEvent(new Event('complete'))
    const latest = await within(canvasElement).findByRole('region', { name: /Последняя запись|Latest transcript/ })
    const servers = canvasElement.querySelector('.island-local-servers')!
    await expect(servers.getBoundingClientRect().top).toBeGreaterThan(card.getBoundingClientRect().bottom)
    await expect(latest.getBoundingClientRect().top).toBeGreaterThan(servers.getBoundingClientRect().bottom)
    await expect(settings.getBoundingClientRect().top).toBeCloseTo(before.top, 1)
  },
}
export const GlassSlowServerReveal: StoryObj<typeof meta> = {
  ...GlassWidgetReveal,
  name: 'Раскрытие островка · медленный ответ локальных серверов',
  play: async (context) => {
    await GlassEdgeGesture.play!(context)
    const canvas = within(context.canvasElement)
    const latest = await canvas.findByRole('region', { name: /Последняя запись|Latest transcript/ }, { timeout: 3000 })
    const before = latest.getBoundingClientRect().top
    delayedServerScan.dispatchEvent(new Event('complete'))
    const servers = await canvas.findByRole('region', { name: /Локальные серверы|Local servers/ })
    await expect(servers.parentElement).toHaveAttribute('data-late')
    await waitFor(() => expect(latest.getBoundingClientRect().top).toBeGreaterThan(before + 32))
    await waitFor(() => expect(latest.getBoundingClientRect().top).toBeGreaterThan(servers.getBoundingClientRect().bottom))
  },
}
export const GlassReducedMotion: StoryObj<typeof meta> = {
  ...Glass, name: 'Стекло · фон без движения', args: { reducedMotion: true },
  play: async ({ canvasElement }) => {
    const backdrop = await waitFor(() => {
      const node = canvasElement.querySelector('.island-card .island-feedback__ambient')
      expect(node).toBeInTheDocument()
      return node!
    })
    await expect(backdrop.querySelector('.island-particles')).not.toBeVisible()
    const rings = backdrop.querySelector('.island-feedback__rings')!
    await expect(getComputedStyle(rings, '::before').animationName).toBe('none')
    await expect(getComputedStyle(rings, '::after').content).toBe('none')
  },
}
export const GlassPlayback: StoryObj<typeof meta> = {
  ...Glass,
  globals: { ...Glass.globals, locale: 'en' },
  name: 'Стекло · воспроизведение и пауза на обложке',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = await canvas.findByRole('button', { name: /^(?:Pause|Пауза)$/ })
    await waitFor(() => expect(button).toBeVisible())
    const artwork = canvasElement.querySelector('.artwork-shell')!
    const buttonRect = button.getBoundingClientRect()
    const artworkRect = artwork.getBoundingClientRect()
    await expect(getComputedStyle(button).position).toBe('absolute')
    const center = { x: buttonRect.left + buttonRect.width / 2, y: buttonRect.top + buttonRect.height / 2 }
    await expect(center.x).toBeCloseTo(artworkRect.left + artworkRect.width / 2, 0)
    await expect(center.y).toBeCloseTo(artworkRect.top + artworkRect.height / 2, 0)
    await expect(button.contains(canvasElement.ownerDocument.elementFromPoint(center.x, center.y))).toBe(true)
    const glyph = button.querySelector('svg')!
    await expect(glyph.getBoundingClientRect().width).toBeGreaterThan(18)
    await userEvent.hover(button)
    await expect(getComputedStyle(button).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    await expect(getComputedStyle(button).backgroundImage).toBe('none')
    await expect(getComputedStyle(button).boxShadow).toBe('none')
    await expect(getComputedStyle(button, '::before').content).toBe('none')
    if (!matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)').matches) {
      await expect(getComputedStyle(glyph).fill).toContain('url(')
    }
    const ambient = canvasElement.querySelector<HTMLElement>('.island-card .island-feedback__ambient')!
    const rings = ambient.querySelector('.island-feedback__rings')!
    const quiet = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)').matches
    const playingOpacity = matchMedia('(prefers-contrast: more)').matches ? '0.42' : '1'
    const animations = () => ambient.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSAnimation)
    const loops = () => animations().filter(animation => animation.animationName === 'island-glass-wave-out')
    if (!quiet) {
      await waitFor(() => expect(getComputedStyle(ambient).opacity).toBe(playingOpacity))
      await expect(animations().length).toBeGreaterThan(2)
    }
    await userEvent.click(button)
    await waitFor(() => expect(canvas.getByRole('button', { name: /^(?:Play|Воспроизвести)$/ })).toBeVisible())
    if (!quiet) {
      await expect(getComputedStyle(rings, '::before').animationName).toBe('island-glass-wave-in')
      const returning = animations().filter(a => a instanceof CSSAnimation && a.animationName === 'island-glass-wave-in')
      await expect(returning).toHaveLength(2)
      await Promise.all(returning.map(animation => animation.finished))
      await expect(getComputedStyle(rings, '::before').opacity).toBe('0')
      await expect(getComputedStyle(rings, '::after').opacity).toBe('0')
      await expect(getComputedStyle(ambient.querySelector('.island-particles')!).display).toBe('block')
    }
    await userEvent.keyboard(' ')
    await waitFor(() => expect(canvas.getByRole('button', { name: /^(?:Pause|Пауза)$/ })).toBeVisible())
    if (!quiet) {
      await expect(ambient).toHaveAttribute('data-wave-phase', 'launch')
      const launch = ambient.querySelector('.island-feedback__launch')!
      await expect(getComputedStyle(launch, '::before').animationName).toBe('island-glass-wave-launch')
      const running = loops()
      await expect(running).toHaveLength(2)
      await waitFor(() => expect(ambient).toHaveAttribute('data-wave-phase', 'steady'), { timeout: 2000 })
      await expect(ambient.querySelector('.island-feedback__launch')).toBeNull()
      await expect(loops()).toEqual(running)
      const before = getComputedStyle(rings, '::before').transform
      await waitFor(() => expect(getComputedStyle(rings, '::before').transform).not.toBe(before))
    }
  },
}
export const AssistantLimits: StoryObj<typeof meta> = { name: 'Лимиты Codex рядом с островком', args: { assistantLimits: true } }
export const VolumeAboveWidgets: StoryObj<typeof meta> = {
  ...Glass, name: 'Громкость над виджетом серверов',
  args: { allControls: true, localServersMode: 'expanded', width: 80, scale: 90 },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.island-root--open .system-volume__button')).toBeEnabled())
    await waitFor(() => expect(canvasElement.querySelector('.island-local-servers')).toBeVisible())
    await expect(canvasElement.querySelector('.system-volume__range')).toBeNull()
  },
}
export const LocalServersExpanded: StoryObj<typeof meta> = {
  name: 'Локальные серверы под раскрытым островком',
  args: { localServersMode: 'stoppable', width: 100, scale: 90, localServersWidgetScale: 110 },
  play: async ({ canvasElement }) => {
    const widget = await within(canvasElement).findByRole('region', { name: /^(Локальные серверы|Local servers)$/ })
    const island = canvasElement.querySelector('.island-card')!
    await expect(widget.getBoundingClientRect().width).toBeCloseTo(island.getBoundingClientRect().width, 0)
    await expect(widget.style.getPropertyValue('--local-servers-content-scale')).toBe(String(110 / 90))
    await expect(within(widget).queryByRole('heading')).not.toBeInTheDocument()
    await expect(within(widget).queryByRole('button', { name: /^(Убрать виджет|Remove widget)$/ })).not.toBeInTheDocument()
    const rows = within(widget).getAllByRole('listitem')
    await expect(getComputedStyle(rows[0]).borderTopWidth).toBe('0px')
    await expect(getComputedStyle(rows[1]).borderTopWidth).not.toBe('0px')
    const address = rows[0].querySelector('code')!.getBoundingClientRect()
    const process = rows[0].querySelector('.island-local-servers__address span')!.getBoundingClientRect()
    await expect(process.left).toBeGreaterThan(address.right)
    await expect(process.top).toBeLessThan(address.bottom)
    await expect(rows[0].getBoundingClientRect().height).toBeLessThan(45)
    const stop = within(rows[0]).getByRole('button', { name: /^(Остановить сервер|Stop server) ·/ })
    const glyph = stop.querySelector('svg')!
    const { width, height } = glyph.viewBox.baseVal
    await expect(glyph.querySelector('path')?.isPointInFill(new DOMPoint(width / 2, height / 2))).toBe(true)
  },
}
export const LocalServersCollapsed: StoryObj<typeof meta> = {
  name: 'Свёрнутый островок · серверы скрыты',
  args: { localServersMode: 'collapsed', width: 80 },
  parameters: { workshop: { width: 390, height: 360 } },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.island-root--collapsed')).toBeInTheDocument())
    await expect(within(canvasElement).queryByRole('region', { name: /^(Локальные серверы|Local servers)$/ })).not.toBeInTheDocument()
  },
}
export const LocalServersActions: StoryObj<typeof meta> = {
  ...LocalServersExpanded,
  name: 'Действия с локальными серверами',
  args: { ...LocalServersExpanded.args, localServersMode: 'expanded' },
  globals: { interfaceTheme: 'glass' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const widget = within(await canvas.findByRole('region', { name: /^(Локальные серверы|Local servers)$/ }))
    await waitFor(() => expect(widget.getByText('[::1]:8000')).toBeVisible())
    await expect(widget.queryByRole('button', { name: /^(Остановить сервер|Stop server) · \[::1\]:8000$/ })).not.toBeInTheDocument()
    await expect(widget.getByRole('button', { name: /^(Остановить всё|Stop all)$/ })).toBeDisabled()
    for (const button of widget.getAllByRole('button')) {
      await expect(button).toHaveAttribute('data-island-control', 'plain')
      const style = getComputedStyle(button)
      await expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)')
      await expect(style.boxShadow).toBe('none')
    }
    await userEvent.click(widget.getByRole('button', { name: /^(Открыть в браузере|Open in browser) · 127\.0\.0\.1:5173$/ }))
    await expect(openLocalServer).toHaveBeenLastCalledWith(demoLocalServers[0])

    const stop = widget.getByRole('button', { name: /^(Остановить сервер|Stop server) · 127\.0\.0\.1:5173$/ })
    await userEvent.click(stop)
    const cancel = widget.getByRole('button', { name: /^(Отмена|Cancel)$/ })
    await expect(cancel).toHaveFocus()
    await expect(getComputedStyle(cancel).outlineStyle).toBe('solid')
    await expect(getComputedStyle(cancel).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    await userEvent.click(cancel)
    await expect(stop).toHaveFocus()
    await userEvent.click(stop)
    await userEvent.click(widget.getByRole('button', { name: /^(Остановить процесс|Stop process)$/ }))
    await expect(stopLocalServer).toHaveBeenLastCalledWith(demoLocalServers[0])
    await waitFor(() => expect(widget.queryByText('127.0.0.1:4173')).not.toBeInTheDocument())
    await expect(widget.getByText('[::1]:8000')).toBeVisible()
    await expect(widget.queryByRole('button', { name: /^(Остановить всё|Stop all)$/ })).not.toBeInTheDocument()
  },
}
export const LocalServersStopAll: StoryObj<typeof meta> = {
  ...LocalServersExpanded,
  name: 'Локальные серверы · остановить всё',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const region = await canvas.findByRole('region', { name: /^(Локальные серверы|Local servers)$/ })
    const widget = within(region)
    const stopAll = widget.getByRole('button', { name: /^(Остановить всё|Stop all)$/ })
    await userEvent.click(stopAll)
    const cancel = widget.getByRole('button', { name: /^(Отмена|Cancel)$/ })
    await expect(cancel).toHaveFocus()
    await userEvent.click(cancel)
    await expect(stopAll).toHaveFocus()
    await expect(stopAllLocalServers).not.toHaveBeenCalled()
    await userEvent.click(stopAll)
    await userEvent.click(widget.getByRole('button', { name: /^(Остановить процессы|Stop processes)$/ }))
    await expect(stopAllLocalServers).toHaveBeenCalledTimes(1)
    await expect(stopAllLocalServers.mock.calls[0][0].map((server) => server.id)).toEqual(demoLocalServers.map((server) => server.id))
    await waitFor(() => expect(region).not.toBeInTheDocument())
  },
}
export const LocalServersEmpty: StoryObj<typeof meta> = {
  name: 'Виджет включён, серверы не запущены',
  args: { localServersMode: 'empty' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('region', { name: /^(Локальные серверы|Local servers)$/ })).not.toBeInTheDocument()
  },
}

export const LatestDictationCollapsed: StoryObj<typeof meta> = {
  name: 'Последнее сообщение скрыто · свёрнутый островок',
  args: { latestMessageMode: 'collapsed' },
  parameters: { workshop: { width: 540, height: 300 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('region', { name: /Последняя запись|Latest transcript/ })).not.toBeInTheDocument()
  },
}

export const LatestDictationExpanded: StoryObj<typeof meta> = {
  name: 'Последнее сообщение · под локальными серверами',
  args: { latestMessageMode: 'expanded', localServersMode: 'stoppable' },
  parameters: { workshop: { height: 640 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const servers = await waitFor(() => canvas.getByRole('region', { name: /Локальные серверы|Local servers/ }), { timeout: 5000 })
    const latest = canvas.getByRole('region', { name: /Последняя запись|Latest transcript/ })
    const player = canvasElement.querySelector<HTMLElement>('.island-card')!
    const playerBounds = player.getBoundingClientRect()
    const latestBounds = latest.getBoundingClientRect()
    await expect(latestBounds.left).toBeCloseTo(playerBounds.left, 0)
    await expect(latestBounds.width).toBeCloseTo(playerBounds.width, 0)
    await expect(latestBounds.width).toBeCloseTo(servers.getBoundingClientRect().width, 0)
    await expect(latestBounds.top).toBeGreaterThan(servers.getBoundingClientRect().bottom)
    await expect(getComputedStyle(latest).paddingLeft).toBe(getComputedStyle(player).paddingLeft)
    for (const widget of [servers, latest]) {
      const style = getComputedStyle(widget)
      await expect(style.borderWidth).toBe('0px')
      if (widget.closest('[data-interface-theme="classic"]')) await expect(style.boxShadow).not.toContain('inset')
    }
  },
}

export const ActiveWaveWithWidgets: StoryObj<typeof meta> = {
  ...LatestDictationExpanded,
  name: 'Активная Моя волна · над нижними виджетами',
  args: { ...LatestDictationExpanded.args, activeWave: true, width: 80, scale: 80 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const remove = await canvas.findByRole('button', { name: 'Выключить подборку Энергичная' })
    const chip = remove.closest('.wave-selection-chip')!
    const player = canvasElement.querySelector('.island-card')!
    const servers = canvas.getByRole('region', { name: /Локальные серверы|Local servers/ })
    const latest = canvas.getByRole('region', { name: /Последняя запись|Latest transcript/ })
    const separation = (upper: Element, lower: Element) => lower.getBoundingClientRect().top - upper.getBoundingClientRect().bottom
    await expect(separation(player, chip)).toBeGreaterThan(0)
    await expect(separation(chip, servers)).toBeGreaterThan(0)
    await expect(separation(servers, latest)).toBeGreaterThan(0)
    const originalGap = separation(player, servers)
    await userEvent.click(remove)
    await expect(remove).not.toBeInTheDocument()
    await expect(separation(player, servers)).toBeLessThan(originalGap)
    await expect(separation(player, servers)).toBeGreaterThan(0)
    await expect(separation(servers, latest)).toBeGreaterThan(0)
  },
}

export const GlassWidgetPanels: StoryObj<typeof meta> = {
  ...LatestDictationExpanded,
  name: 'Стекло · Codex, Claude, серверы и последняя запись',
  args: { ...LatestDictationExpanded.args, assistantLimits: true, claudeLimits: true },
  globals: { interfaceTheme: 'glass' },
  parameters: { workshop: { height: 720, backdrop: seaStack } },
  play: async (context) => {
    await LatestDictationExpanded.play!(context)
    const { canvasElement } = context
    // Measure the settled glass material once the entry fade finishes.
    const drawer = canvasElement.querySelector<HTMLElement>('.island-hover-zone')!
    const deadline = performance.now() + 4000
    while (getComputedStyle(drawer).opacity !== '1' && performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
    }
    await expect(drawer).toHaveStyle({ opacity: '1' })
    const surfaces = ['[data-usage-provider="codex"]', '[data-usage-provider="claude"]', '.island-local-servers', '.island-latest-dictation']
      .map(selector => canvasElement.querySelector<HTMLElement>(selector)!)
    for (const surface of surfaces) {
      await expect(surface).toBeVisible()
      await expect(surface).toHaveClass('island-surface')
      await expect(surface.querySelector('.island-glass-optic')).toBeNull()
    }
    const actions = canvasElement.querySelector<HTMLElement>('.island-actions')!
    await expect(surfaces[1].getBoundingClientRect().top).toBeGreaterThan(actions.getBoundingClientRect().bottom)
    if (matchMedia('(forced-colors: active), (prefers-reduced-transparency: reduce), (prefers-contrast: more)').matches) return
    const panels = surfaces.map(surface => getComputedStyle(surface))
    const player = canvasElement.querySelector<HTMLElement>('.island-card')!
    // The tint is common to all surfaces. The attached housing extends
    // its edge paint above the monitor instead of outlining the top row.
    await expect(getComputedStyle(player).backgroundImage).toBe('none')
    const optic = player.querySelector('.island-glass-optic')!
    await expect(panels[0].backgroundColor).toBe(getComputedStyle(optic, '::after').backgroundColor)
    await expect(getComputedStyle(optic, '::after').backgroundImage).toBe('none')
    await expect(parseFloat(getComputedStyle(optic, '::after').top)).toBeLessThan(0)
    const field = player.querySelector('.lg-glass')!
    const normalMap = (filter: string) => {
      const id = filter.match(/url\(["']?#([^"')]+)/)?.[1]
      return id && player.ownerDocument.getElementById(id)?.querySelector('feImage[result="bezel"]')?.getAttribute('href')
    }
    const sharedOptic = normalMap(getComputedStyle(field).backdropFilter)
    await expect(sharedOptic).toBeTruthy()
    for (const surface of panels) {
      await expect(surface.backgroundColor).toBe(panels[0].backgroundColor)
      await expect(surface.backdropFilter).toContain('blur(')
      // Wide and short widgets can reduce the strength of the same field.
      await expect(normalMap(surface.backdropFilter)).toBe(sharedOptic)
      await expect(surface.backgroundImage).toContain('linear-gradient')
    }
    const root = player.closest<HTMLElement>('.island-root')!
    const previousEdge = root.style.getPropertyValue('--glass-edge-strength')
    try {
      root.style.setProperty('--glass-edge-strength', '0')
      const thin = getComputedStyle(surfaces[0]).backgroundSize
      root.style.setProperty('--glass-edge-strength', '1')
      for (const surface of surfaces) {
        await expect(getComputedStyle(surface).backgroundSize).toBe(thin)
      }
    } finally {
      root.style.setProperty('--glass-edge-strength', previousEdge)
    }
  },
}

export const FactoryGlassWidgetPanels: StoryObj<typeof meta> = {
  ...GlassWidgetPanels,
  name: 'Стекло · виджеты с заводскими настройками',
  args: { ...GlassWidgetPanels.args, factoryAppearance: true, width: 117, scale: 82 },
}

// Hard edges in this desktop test pattern make displacement and blur visible.
// Only the backdrop changes between stories. OverlayShell owns the material.
function glassTestBackdrop(base: string, light: string, dark: string) {
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="620" viewBox="0 0 1000 620">
    <path fill="${base}" d="M0 0h1000v620H0z"/>
    <g transform="rotate(-24 500 310)">
      <path fill="${light}" d="M-200 158h1400v146H-200z"/>
      <path fill="${dark}" d="M-200 354h1400v86H-200zM-200 467h1400v5H-200z"/>
    </g>
    <path fill="${dark}" d="M248 0h18v620h-18zM499 0h14v620h-14zM746 0h18v620h-18z"/>
  </svg>`
  return `data:image/svg+xml,${encodeURIComponent(image)}`
}

export const FactoryGlassDarkDesktop: StoryObj<typeof meta> = {
  ...FactoryGlassWidgetPanels,
  name: 'Заводское стекло · тёмный рабочий стол',
  args: { ...FactoryGlassWidgetPanels.args, activeWave: true },
  argTypes: { desktopBend: { name: 'Преломление фона', control: { type: 'range', min: 0, max: 1, step: 0.01 } } },
  parameters: { workshop: { height: 620, backdrop: glassTestBackdrop('#363940', '#626770', '#25272d') } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('slider', { name: /Позиция трека|Seek track/ })).toBeVisible()
    await expect(await canvas.findByRole('button', { name: 'Выключить подборку Энергичная' })).toBeVisible()
    for (const selector of ['[data-usage-provider="codex"]', '[data-usage-provider="claude"]']) {
      await waitFor(() => expect(canvasElement.querySelector(selector)).toBeVisible())
    }
    await expect(await canvas.findByRole('region', { name: /Локальные серверы|Local servers/ })).toBeVisible()
    await expect(await canvas.findByRole('region', { name: /Последняя запись|Latest transcript/ })).toBeVisible()
  },
}

export const FactoryGlassLightDesktop: StoryObj<typeof meta> = {
  ...FactoryGlassDarkDesktop,
  name: 'Заводское стекло · светлый рабочий стол',
  parameters: { workshop: { height: 620, backdrop: glassTestBackdrop('#dedbd4', '#faf8f2', '#8d949c') } },
}

export const FactoryLightGlass: StoryObj<typeof meta> = {
  ...FactoryGlassDarkDesktop,
  name: 'Светлое стекло · плеер и виджеты',
  globals: { interfaceTheme: 'glass-light' },
}

export const LatestDictationNarrow: StoryObj<typeof meta> = {
  ...LatestDictationExpanded,
  name: 'Последнее сообщение · компактный островок',
  args: { ...LatestDictationExpanded.args, width: 80, scale: 80 },
  parameters: { workshop: { width: 400, height: 520 } },
}

export const LatestDictationActions: StoryObj<typeof meta> = {
  name: 'Последнее сообщение · копирование и скрытие',
  args: { latestMessageMode: 'expanded' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const latest = await canvas.findByRole('region', { name: /Последняя запись|Latest transcript/ })
    const copy = within(latest).getByRole('button', { name: /Скопировать текст|Copy text/ })
    copy.focus()
    await userEvent.keyboard('{Enter}')
    await expect(copyHistoryMessage).toHaveBeenCalledWith(demoDictationMessage.id)
    await expect(within(latest).getByRole('status')).toHaveTextContent(/Текст скопирован|Text copied/)
    await userEvent.click(within(latest).getByRole('button', { name: /Скрыть сообщение|Hide message/ }))
    await expect(canvas.queryByRole('region', { name: /Последняя запись|Latest transcript/ })).not.toBeInTheDocument()
  },
}
export const Empty: StoryObj<typeof meta> = {
  name: 'Яндекс Музыка недоступна',
  args: { empty: true },
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole('button', { name: /Перезапустить Яндекс Музыку|Restart Yandex Music/ })
    await expect(button).toBeEnabled()
    await expect(button).toHaveClass('ui-button--primary')
  },
}
export const Restarting: StoryObj<typeof meta> = {
  name: 'Перезапуск Яндекс Музыки',
  args: { empty: true, restarting: true },
}
export const Recovery: StoryObj<typeof meta> = {
  name: 'Связь прервалась · минимальная ширина',
  args: { recovery: true, width: 80 },
}
export const OfflineWithUpdate: StoryObj<typeof meta> = {
  name: 'Нет связи и доступно обновление',
  args: { empty: true, update: true, width: 80 },
}
export const SmtcUnavailable: StoryObj<typeof meta> = {
  name: 'Windows не передаёт музыку',
  args: { unavailable: true, width: 80 },
}
export const LongTrack: StoryObj<typeof meta> = {
  name: 'Длинное название · минимальная ширина',
  args: { longTrack: true, width: 80 },
}
export const GlassEmpty: StoryObj<typeof meta> = { ...Empty, name: 'Стекло · Яндекс Музыка недоступна', globals: Glass.globals }
export const GlassRestarting: StoryObj<typeof meta> = { ...Restarting, name: 'Стекло · перезапуск источника', globals: Glass.globals }
export const GlassUnavailable: StoryObj<typeof meta> = { ...SmtcUnavailable, name: 'Стекло · нет связи с Windows', globals: Glass.globals }
export const GlassLongTrack: StoryObj<typeof meta> = { ...LongTrack, name: 'Стекло · длинное название в узком островке', globals: Glass.globals }
