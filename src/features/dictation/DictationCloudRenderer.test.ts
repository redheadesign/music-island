// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { DictationCloudRenderer, type CloudFrame } from './DictationCloudRenderer'
import { defaultDictationAppearance } from '../../shared/lib/dictationAppearance'
import { normalizeDictationShader } from '../../shared/lib/shaderTuning'

const completionStatus = 0x91b1
const linkStatus = 0x8b82

function setup(parallel = false) {
  const methods = ['createVertexArray','createTexture','createFramebuffer','createShader','createProgram',
    'bindTexture','texParameteri','texImage2D','bindFramebuffer','framebufferTexture2D','shaderSource',
    'compileShader','attachShader','linkProgram','deleteShader','useProgram','bindVertexArray',
    'getUniformLocation','activeTexture','uniform1i','uniform1f','uniform2fv','uniform3fv','uniform4fv',
    'drawArrays','viewport','clearColor','clear','enable','blendFunc','disable','deleteFramebuffer',
    'deleteTexture','deleteProgram','deleteVertexArray'] as const
  let linked = false
  const gl = {
    ...Object.fromEntries(methods.map(name => [name,vi.fn(() => ({}))])),
    getShaderParameter: vi.fn(() => true),
    getExtension: vi.fn(() => parallel ? { COMPLETION_STATUS_KHR: completionStatus } : null),
    getProgramParameter: vi.fn((_program, status) => status !== completionStatus || linked),
    LINK_STATUS: linkStatus,
    FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: vi.fn(() => 1),
  } as unknown as WebGL2RenderingContext
  const canvas = document.createElement('canvas')
  const context = vi.spyOn(canvas, 'getContext').mockReturnValue(gl)
  const renderer = new DictationCloudRenderer(canvas)
  const frame: CloudFrame = { time: 0, delta: .1, level: .5, phase: 'recording',
    appearance: { ...defaultDictationAppearance, theme: 'pixels' }, instant: true,
    coreWidth: 84, coreHeight: 44, coreX: 46, coreY: 25, controls: 0, singleControl: true, accent: [1,.4,0] }
  return { gl, context, renderer, frame, markLinked: () => { linked = true } }
}

it('compiles only the programs used by fox and reuses them when changing phases and themes', () => {
  const { gl, context, renderer, frame, markLinked } = setup(true)
  markLinked()
  try {
    expect(gl.createProgram).not.toHaveBeenCalled()
    renderer.render(frame)
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
    renderer.render({ ...frame, phase: 'transcribing' })
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
    const wave = { ...frame, appearance: { ...frame.appearance, theme: 'wave' as const } }
    renderer.render(wave)
    expect(gl.createProgram).toHaveBeenCalledTimes(5)
    renderer.render({ ...wave, phase: 'transcribing' })
    expect(gl.createProgram).toHaveBeenCalledTimes(5)
    renderer.render(frame)
    expect(gl.createProgram).toHaveBeenCalledTimes(5)
  } finally { renderer.dispose(); context.mockRestore() }
  expect(gl.deleteProgram).toHaveBeenCalledTimes(5)
})

it('splits synchronous links across frames when the driver lacks the extension', () => {
  const { gl, context, renderer, frame } = setup()
  try {
    expect(renderer.render(frame)).toBe(false)
    expect(gl.createProgram).toHaveBeenCalledTimes(1)
    expect(renderer.render(frame)).toBe(false)
    expect(gl.createProgram).toHaveBeenCalledTimes(2)
    expect(renderer.render(frame)).toBe(true)
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
  } finally { renderer.dispose(); context.mockRestore() }
})

it('writes live wave and dot tuning into existing programs without jumping the animation clock', () => {
  const { gl, context, renderer, frame, markLinked } = setup(true)
  markLinked()
  vi.mocked(gl.getUniformLocation).mockImplementation((_program, name) => ({ name }) as WebGLUniformLocation)
  const value = (name: string) => vi.mocked(gl.uniform1f).mock.calls.findLast(
    ([location]) => (location as { name: string } | null)?.name === name,
  )?.[1]
  const wave = { ...frame, appearance: { ...frame.appearance, theme: 'wave' as const } }
  const tuning = normalizeDictationShader({ amplitude: .54, frequency: 2.3, thickness: 5, speed: 0,
    lightIntensity: 72, waveBrightness: 20, dotRadius: .2, dotGlow: .17 })
  try {
    renderer.render(wave)
    renderer.render({ ...wave, instant: false })
    const phase = value('uWavePhase')
    expect(phase).toBeLessThan(0)
    renderer.render({ ...wave, tuning, instant: false })
    expect(value('uWavePhase')).toBe(phase)
    expect(value('uAmplitude')).toBe(.54)
    expect(value('uFreq')).toBe(2.3)
    expect(value('uThickness')).toBe(5)
    expect(value('uLightIntensity')).toBe(.72)
    expect(value('uWaveBrightness')).toBe(.8)
    for (const [waveBrightness, gain] of [[0, 0], [9, .738], [25, 1], [100, 4]]) {
      renderer.render({ ...wave, material: 'glass', tuning: { ...tuning, waveBrightness } })
      expect(value('uWaveBrightness')).toBeCloseTo(gain)
    }
    renderer.render({ ...wave, tuning: { ...tuning, speed: 2 }, instant: false })
    expect(value('uWavePhase')).toBeCloseTo(phase! * 3)
    renderer.render({ ...wave, tuning, phase: 'transcribing', material: 'glass' })
    expect(value('uDotRadius')).toBe(.2)
    expect(value('uGlowIntensity')).toBe(.17)
    expect(gl.createProgram).toHaveBeenCalledTimes(5)
  } finally { renderer.dispose(); context.mockRestore() }
})

it('keeps the fallback responsive until pending shaders can be validated without blocking', () => {
  const { gl, context, renderer, frame, markLinked } = setup(true)
  try {
    expect(renderer.render(frame)).toBe(false)
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
    expect(gl.getShaderParameter).not.toHaveBeenCalled()
    expect(gl.getProgramParameter).not.toHaveBeenCalledWith(expect.anything(), linkStatus)
    expect(gl.drawArrays).not.toHaveBeenCalled()

    markLinked()
    expect(renderer.render(frame)).toBe(true)
    expect(gl.getProgramParameter).toHaveBeenCalledWith(expect.anything(), linkStatus)
    expect(gl.drawArrays).toHaveBeenCalledTimes(3)
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
  } finally { renderer.dispose(); context.mockRestore() }
})

it('uses transparent artwork over the shared Glass material and reuses shaders when switching back', () => {
  const { gl, context, renderer, frame, markLinked } = setup(true)
  markLinked()
  try {
    expect(renderer.render(frame)).toBe(true)
    const programs = vi.mocked(gl.createProgram).mock.calls.length
    vi.mocked(gl.drawArrays).mockClear()
    expect(renderer.render({ ...frame, material: 'glass' })).toBe(true)
    expect(gl.drawArrays).toHaveBeenCalledTimes(1)
    expect(gl.clearColor).toHaveBeenLastCalledWith(0, 0, 0, 0)
    expect(gl.createProgram).toHaveBeenCalledTimes(programs)
    vi.mocked(gl.drawArrays).mockClear()
    expect(renderer.render({ ...frame, material: 'classic' })).toBe(true)
    expect(gl.drawArrays).toHaveBeenCalledTimes(3)
    expect(gl.createProgram).toHaveBeenCalledTimes(programs)
  } finally { renderer.dispose(); context.mockRestore() }
})

it('draws Glass waves and processing dots in the current accent without a second material', () => {
  const { gl, context, renderer, frame, markLinked } = setup(true)
  markLinked()
  vi.mocked(gl.getUniformLocation).mockImplementation((_program, name) => ({ name }) as WebGLUniformLocation)
  const wave: CloudFrame = {
    ...frame, material: 'glass',
    appearance: { ...defaultDictationAppearance, theme: 'wave', palette: 'accent', chromatic: true },
  }
  try {
    expect(renderer.render(wave)).toBe(true)
    expect(gl.drawArrays).toHaveBeenCalledTimes(2)
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: 'uContainer' }, 0)
    expect(gl.uniform1f).toHaveBeenCalledWith({ name: 'uChromatic' }, 1)
    expect(gl.uniform3fv).toHaveBeenCalledWith({ name: 'uWaveColor0' }, wave.accent)

    const accent = [.25, .75, 1]
    expect(renderer.render({ ...wave, phase: 'transcribing', accent })).toBe(true)
    expect(gl.uniform3fv).toHaveBeenCalledWith({ name: 'uParticleTint' }, accent)
    expect(gl.drawArrays).toHaveBeenCalledTimes(4)
    expect(gl.createProgram).toHaveBeenCalledTimes(3)
  } finally { renderer.dispose(); context.mockRestore() }
})
