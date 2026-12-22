import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

// Install before navigation so the first interactive frame is part of the trace.
export function recordIslandReveal(page) {
  return page.addInitScript(() => {
    const frames = []
    const cueFrames = []
    let request
    let startedAt
    function sample(now) {
      request = requestAnimationFrame(sample)
      const chrome = document.querySelector('.island-top-chrome')
      if (chrome?.closest('.island-root--opening, .island-root--open')) {
        const cue = chrome.querySelector('.edge-peek')
        cueFrames.push({
          opening: Boolean(chrome.closest('.island-root--opening')),
          opacity: Number(getComputedStyle(chrome).opacity) * Number(getComputedStyle(cue).opacity),
        })
      }
      const island = document.querySelector('.island-root--open')
      if (!island) return
      const zone = island.querySelector('.island-hover-zone')
      const widgetStack = island.querySelector('.island-widget-stack')
      const settings = island.querySelector('[data-island-action="settings"]')
      if (!zone || !settings || settings.closest('[inert]')) return
      startedAt ??= now
      const origin = island.getBoundingClientRect()
      const bounds = node => {
        if (!node) return null
        const { left, top, width, height } = node.getBoundingClientRect()
        return { x: left - origin.left, y: top - origin.top, width, height }
      }
      frames.push({
        timeMs: Math.round((now - startedAt) * 10) / 10,
        opacity: Number(getComputedStyle(zone).opacity),
        widgetOpacity: widgetStack ? Number(getComputedStyle(widgetStack).opacity) : null,
        settings: bounds(settings),
        servers: bounds(island.querySelector('.island-local-servers')),
        transcript: bounds(island.querySelector('.island-latest-dictation')),
      })
    }
    request = requestAnimationFrame(sample)
    window.__finishIslandRevealTrace = () => {
      cancelAnimationFrame(request)
      return { frames, cueFrames }
    }
  })
}

export async function checkIslandReveal(page, reducedMotion, filename) {
  // Allow the short reveal to settle even when the story finishes on its first click.
  await page.waitForTimeout(380)
  const { frames, cueFrames } = await page.evaluate(() => window.__finishIslandRevealTrace())
  await writeFile(filename, JSON.stringify({ reducedMotion, frames, cueFrames }, null, 2))
  const pending = cueFrames.filter(frame => frame.opening)
  assert.ok(pending.length && pending.every(frame => frame.opacity > .5), 'Edge cue disappeared before input was ready')
  const revealed = cueFrames.filter(frame => !frame.opening)
  assert.ok(revealed.length && revealed.at(-1).opacity === 0, 'Edge cue did not finish fading out')
  let minimum = 1
  for (const { opacity } of revealed) {
    assert.ok(opacity <= minimum + .02, 'Edge cue flashed back during the handoff')
    minimum = Math.min(minimum, opacity)
  }
  assert.ok(frames.length > 1, 'Expected multiple interactive frames of the opened island')
  const spread = values => Math.max(...values) - Math.min(...values)
  const centersX = frames.map(({ settings }) => settings.x + settings.width / 2)
  const centersY = frames.map(({ settings }) => settings.y + settings.height / 2)
  assert.ok(spread(centersX) <= 1 && spread(centersY) <= 1,
    'The Settings click target moved after becoming interactive')
  if (reducedMotion) {
    assert.ok(frames.every(frame => frame.opacity >= .99), 'The reduced-motion island faded in')
    return
  }
  assert.ok(frames.some(frame => frame.opacity > 0 && frame.opacity < .99),
    'No intermediate opacity was sampled during the reveal')
  assert.ok(frames.at(-1).opacity >= .99, 'The reveal did not settle')
  assert.ok(frames.every(({ opacity }, i) => !i || opacity >= frames[i - 1].opacity - .01),
    'The island flashed during the reveal')
  const transcript = frames.filter(frame => frame.transcript)
  assert.ok(transcript.length > 1 && transcript.some(frame => frame.servers), 'Missing lower widget frames')
  assert.ok(transcript.some(frame => frame.widgetOpacity > 0 && frame.widgetOpacity < .99),
    'The lower widgets appeared without an intermediate opacity')
  assert.ok(spread(transcript.map(frame => frame.transcript.y)) <= 1,
    'The transcript jumped after appearing')
}

// Trace real layout rather than inferring motion from the CSS duration. A smooth
// slider on top of a one-frame card resize would still jerk the desktop lens.
export async function recordVolumeReveal(page) {
  await page.evaluate(() => {
    const card = document.querySelector('.island-card')
    const speaker = card.querySelector('.system-volume__button')
    const widget = document.querySelector('.island-local-servers')
    const frames = []
    let request
    const sample = now => {
      const { height, bottom } = card.getBoundingClientRect()
      const { x, y } = speaker.getBoundingClientRect()
      const range = card.querySelector('.system-volume__range')
      frames.push({
        timeMs: Math.round(now), height, x, y,
        opacity: range ? Number(getComputedStyle(range).opacity) : 0,
        gap: widget ? widget.getBoundingClientRect().top - bottom : null,
        state: card.querySelector('.system-volume')?.dataset.state,
      })
      request = requestAnimationFrame(sample)
    }
    sample(performance.now())
    window.__finishVolumeTrace = () => {
      cancelAnimationFrame(request)
      return frames
    }
  })
}

export async function checkVolumeReveal(page, reducedMotion, filename) {
  const frames = await page.evaluate(() => window.__finishVolumeTrace())
  await writeFile(filename, JSON.stringify(frames, null, 2))
  const start = frames[0]
  const peak = Math.max(...frames.map(frame => frame.height))
  const intermediate = frame => frame.height > start.height + .1 && frame.height < peak - .1
  assert.ok(peak > start.height + 10, 'Volume never expanded the card')
  for (const frame of frames) {
    assert.ok(Math.abs(frame.x - start.x) <= 1 && Math.abs(frame.y - start.y) <= 1, 'Volume moved its anchor')
    if (frame.gap !== null) assert.ok(frame.gap > 0 && Math.abs(frame.gap - start.gap) <= 1, 'Widget failed to track the card')
  }
  if (reducedMotion) {
    assert.ok(!frames.some(intermediate), 'Volume animated with reduced motion')
    return
  }
  for (const state of ['open', 'closing']) {
    const samples = frames.filter(frame => frame.state === state)
    const direction = state === 'open' ? 1 : -1
    assert.ok(samples.some(frame => intermediate(frame) && frame.opacity > 0 && frame.opacity < 1),
      'Volume skipped intermediate frames during ' + state)
    assert.ok(samples.every((frame, i) => !i || (frame.height - samples[i - 1].height) * direction >= -.1),
      'Volume bounced during ' + state)
  }
}
