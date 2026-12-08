import type { DirectYandexStatus, TaskbarStatus, MonitorSnapshot } from '../../shared/lib/types'
import type { SystemVolumeAction, SystemVolumeSnapshot } from '../../shared/lib/systemVolume'
import { checkForUpdates as checkBrowserUpdates } from '../../app/tauriApi'

// The Storybook resolver lets this re-export reach the real browser adapter.
export * from '../../app/tauriApi'

let openingGate: Promise<void> | undefined
export function setPreviewOpeningGate(gate?: Promise<void>) { openingGate = gate }
export async function setOverlayBounds(expanded: boolean, _width: number, _height: number) {
  if (expanded) await openingGate
}

const initialVolume: SystemVolumeSnapshot = { endpointId: 'preview-speakers', volume: 58, muted: false }
let systemVolume: SystemVolumeSnapshot | null = initialVolume
export function setSystemVolumePreview(value: SystemVolumeSnapshot | null) { systemVolume = value }
export async function controlSystemVolume(action: SystemVolumeAction) {
  if (systemVolume && action.kind !== 'read' && action.endpointId === systemVolume.endpointId) {
    systemVolume = action.kind === 'toggleMute'
      ? { ...systemVolume, muted: !systemVolume.muted }
      : { ...systemVolume, volume: action.volume }
  }
  return systemVolume
}

let installHandoff: { path: string; version: string } | null = null
let handoffFailure = false
export function setInstallPreview(handoff: typeof installHandoff, fail = false) { installHandoff = handoff; handoffFailure = fail }
export async function getInstallHandoff() { return installHandoff }
export async function openNewerInstall() { if (handoffFailure) throw new Error('File unavailable') }

const disabled: DirectYandexStatus = { state: 'disabled', message: '', port: null, executablePath: null }
let direct = { ...disabled }
let taskbar: TaskbarStatus = { state: 'off' }
const defaultMonitors: MonitorSnapshot = { revision: 1, preferredId: null, activeId: 'display-main', monitors: [
  { id: 'display-main', name: '1 · Display', x: 0, y: 0, width: 2560, height: 1440, scaleFactor: 1.25, primary: true },
  { id: 'display-portrait', name: '2 · Display', x: -1080, y: 0, width: 1080, height: 1920, scaleFactor: 1, primary: false },
] }
let monitors = defaultMonitors
let monitorLoadError = false
let updateCheckError: string | undefined
export async function getMonitorSnapshot() {
  if (monitorLoadError) throw new Error('Display enumeration failed')
  return monitors
}
export function restoreMonitorPreview() { monitorLoadError = false }
export async function onMonitorsChanged(_callback: (snapshot: MonitorSnapshot) => void) { return () => {} }
const listeners = new Set<(value: DirectYandexStatus) => void>()
const playbackBassListeners = new Set<(sample: { request: number; bass: number }) => void>()
let playbackBassRequest: number | undefined

export function resetNativePreview(options: { direct?: DirectYandexStatus; taskbar?: TaskbarStatus; monitors?: MonitorSnapshot; monitorLoadError?: boolean; updateCheckError?: string } = {}) {
  setInstallPreview(null)
  setSystemVolumePreview(initialVolume)
  monitors = options.monitors ?? defaultMonitors
  monitorLoadError = options.monitorLoadError ?? false
  updateCheckError = options.updateCheckError
  direct = { ...(options.direct ?? disabled) }
  taskbar = options.taskbar ?? { state: 'off' }
  listeners.clear()
  playbackBassListeners.clear()
  playbackBassRequest = undefined
}
export async function setPlaybackBass(request: number, enabled: boolean) {
  if (enabled || request === playbackBassRequest) playbackBassRequest = enabled ? request : undefined
  return true
}
export async function onPlaybackBass(callback: (sample: { request: number; bass: number }) => void) {
  playbackBassListeners.add(callback)
  return () => { playbackBassListeners.delete(callback) }
}
export function getPreviewPlaybackBassRequest() { return playbackBassRequest }
export function emitPreviewPlaybackBass(bass: number, request = playbackBassRequest) {
  if (request !== undefined) playbackBassListeners.forEach((callback) => callback({ request, bass }))
}
export async function checkForUpdates(forceSameVersion = false) {
  if (updateCheckError) throw new Error(updateCheckError)
  return checkBrowserUpdates(forceSameVersion)
}
export async function getDirectYandexStatus() { return direct }
export async function onDirectYandexStatus(callback: (status: DirectYandexStatus) => void) {
  listeners.add(callback)
  return () => { listeners.delete(callback) }
}
export async function enableDirectYandex(): Promise<DirectYandexStatus> {
  direct = { state: 'connected', message: '', port: 9222, executablePath: null }
  listeners.forEach((callback) => callback(direct))
  return direct
}
export async function disableDirectYandex(): Promise<DirectYandexStatus> {
  direct = { ...disabled }
  listeners.forEach((callback) => callback(direct))
  return direct
}
export async function getTaskbarStatus() { return taskbar }
export async function onTaskbarStatus(_callback: (status: TaskbarStatus) => void) { return () => {} }
// Story interactions never launch an installed desktop application.
export async function openSpotify() {}

export async function replayOnboarding(): Promise<void> {}
