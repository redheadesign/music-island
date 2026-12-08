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
  await page.waitForTimeout(300)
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
  const transcript = frames.filter(frame => frame.transcript)
  assert.ok(transcript.length > 1 && transcript.some(frame => frame.servers), 'Missing lower widget frames')
  assert.ok(transcript.some(frame => frame.widgetOpacity > 0 && frame.widgetOpacity < .99),
    'The lower widgets appeared without an intermediate opacity')
  assert.ok(spread(transcript.map(frame => frame.transcript.y)) <= 1,
    'The transcript jumped after appearing')
}
