import { dictationApi as nativeApi } from '../../app/dictation/dictationApi'
import type { TranscribeAcceleratorSetting } from '../../shared/lib/dictationTypes'
import { dictationModels, dictationSettings } from '../dictationFixtures'
let settings = structuredClone(dictationSettings)
let models = structuredClone(dictationModels)
let loadedModelId: string | null = null
export function resetDictationPreview(availableModels = dictationModels, loaded: string | null = null) {
  settings = structuredClone(dictationSettings)
  models = structuredClone(availableModels)
  loadedModelId = loaded
}
const preview = {
  initialize: async () => {},
  getModelLoadStatus: async () => ({ is_loaded: loadedModelId !== null, current_model: loadedModelId }),
  getStatus: async () => ({revision: 1, operationId: 0, phase: 'idle' as const, ready: false, text: '', error: null}),
  getAvailableOutputDevices: async () => [{ index: '0', name: 'Speakers (USB Audio)', is_default: true }],
  getAvailableAccelerators: async () => ({transcribe: ['auto', 'cpu', 'vulkan'], ort: ['auto', 'cpu'], gpu_devices: [{id: 'preview', name: 'Preview GPU', total_vram_mb: 8192}]}),
  changeTranscribeAcceleratorSetting: async (accelerator: TranscribeAcceleratorSetting) => {
    settings = { ...settings, transcribe_accelerator: accelerator }
    return null
  },
  changeGigaamBackgroundRecognition: async (enabled: boolean) => {
    settings = { ...settings, gigaam_background_recognition: enabled }
    return null
  },
  changeFastMicrophoneStartSetting: async (enabled: boolean) => {
    settings = { ...settings, fast_microphone_start: enabled, ...(enabled && { always_on_microphone: false, lazy_stream_close: false }) }
    return null
  },
  updateMicrophoneMode: async (alwaysOn: boolean) => {
    settings = { ...settings, always_on_microphone: alwaysOn, ...(alwaysOn && { fast_microphone_start: false }) }
    return null
  },
  changeLazyStreamCloseSetting: async (enabled: boolean) => {
    settings = { ...settings, lazy_stream_close: enabled, ...(enabled && { fast_microphone_start: false }) }
    return null
  },
  changeSelectedLanguageSetting: async (language: string) => {
    settings = { ...settings, selected_language: language }
    return null
  },
  changeTinyasrExcludedLanguages: async (modelId: string, excludedLanguages: string[]) => {
    const excluded = { ...settings.tinyasr_excluded_languages }
    if (excludedLanguages.length) excluded[modelId] = excludedLanguages
    else delete excluded[modelId]
    settings = { ...settings, tinyasr_excluded_languages: excluded }
    return null
  },
  changeTranscribeGpuDevice: async (device: string | null) => {
    settings = { ...settings, transcribe_gpu_device: device }
    return null
  },
  pickCustomModel: async () => 'C:\\Models\\Russian.gguf',
  previewHandyImport: async () => ({items: [{id: 'models/whisper-small.bin', name: 'Whisper Small', source: 'Handy/models/whisper-small.bin', bytes: 257_000_000, exists: false}], settings: ['bindings','custom_words'], settingsPath: 'Handy/settings_store.json'}),
  fetchPostProcessModels: async () => ['preview-model'],
  changeRemoveTrailingPeriodSetting: async (enabled: boolean) => { settings = { ...settings, remove_trailing_period: enabled }; return null },
  getAppSettings: async () => settings,
  getDefaultSettings: async () => dictationSettings,
  getAvailableModels: async () => models,
  getAvailableMicrophones: async () => [{ index: '0', name: 'Microphone (USB Audio)', is_default: true }],
  getWindowsMicrophonePermissionStatus: async () => ({ supported: true, overall_access: 'allowed', device_access: 'allowed', app_access: 'allowed', desktop_app_access: 'allowed' }),
  getMicrophoneChannels: async () => 2,
  getHistoryEntries: async () => ({ entries: [], has_more: false, next_cursor: null }),
  getAppDirPath: async () => 'C:\\Users\\User\\AppData\\Roaming\\Music Island\\dictation',
  setActiveModel: async (id: string) => { settings = { ...settings, selected_model: id }; return null },
  downloadModel: async (id: string) => { models = models.map((model) => model.id === id ? { ...model, is_downloaded: true } : model); return null },
  deleteModel: async (id: string) => { models = models.map((model) => model.id === id ? { ...model, is_downloaded: false } : model); return null },
  changeBinding: async (id: string, binding: string) => {
    const result = { id, name: id, description: '', default_binding: 'Ctrl+Space', current_binding: binding };
    settings = { ...settings, bindings: { ...settings.bindings, [id]: result } }; return { success: true, binding: result, error: null }
  },
  resetBinding: async (id: string) => {
    const result = { id, name: id, description: '', default_binding: 'Ctrl+Space', current_binding: 'Ctrl+Space', ...dictationSettings.bindings?.[id] };
    settings = { ...settings, bindings: { ...settings.bindings, [id]: result } }; return { success: true, binding: result, error: null }
  },
} satisfies Partial<typeof nativeApi>
export const dictationApi = new Proxy(nativeApi, { get: (_target, property: keyof typeof nativeApi) => property in preview ? preview[property as keyof typeof preview] : async () => null })
