import assert from 'node:assert/strict'
import sharp from 'sharp'

// Two still frames per row share the exact same microphone level and phase.
// Compare the visible pixels with the capsule alone, including opaque Glass.
export async function checkRecorderWaves(page) {
  const overlays = page.locator('.dictation-overlay[data-material="glass"][data-theme="wave"]')
  const surfaces = overlays.locator('.dictation-cloud-surface')
  assert.equal(await surfaces.count(), 4)
  const webgl = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))
  if (webgl) {
    await page.waitForFunction(() => !document.querySelector('.dictation-cloud-surface[data-fallback]'), null, { timeout: 15000 })
  } else {
    assert.equal(await overlays.locator('.dictation-wave-fallback:visible').count(), 4)
  }
  const crops = await overlays.locator('.dictation-cloud__core').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect()
    return { left: Math.round(box.x + box.width / 2) - 28, top: Math.round(box.y + box.height / 2) - 14, width: 56, height: 28 }
  }))
  const snapshot = async () => {
    const frame = await page.screenshot()
    return Promise.all(crops.map(crop => sharp(frame).extract(crop).removeAlpha().raw().toBuffer()))
  }
  async function check(mode) {
    const painted = await snapshot()
    const hide = await page.addStyleTag({ content: '.dictation-cloud-surface, .dictation-wave-fallback { visibility: hidden !important }' })
    const plain = await snapshot()
    await hide.evaluate(el => el.remove())
    for (const [index, pixels] of painted.entries()) {
      const direction = index % 2 === 0 ? 1 : -1
      let colored = 0
      for (let i = 0; i < pixels.length; i += 3) {
        const red = pixels[i] - plain[index][i], blue = pixels[i + 2] - plain[index][i + 2]
        if ((red - blue) * direction >= 8) colored++
      }
      assert.ok(colored >= 20, `Recorder ${mode}, sample ${index}: only ${colored} pixels in the selected hue`)
    }
    // Both colors must change the wave itself, even with split RGB edges.
    for (const first of [0, 2]) {
      const delta = painted[first].reduce((sum, value, i) => sum + Math.abs(value - painted[first + 1][i]), 0)
      assert.ok(delta / painted[first].length > 1, `Recorder ${mode}, row ${first / 2}: identical accents`)
    }
  }
  const original = await overlays.evaluateAll(nodes => nodes.map(el => el.getAttribute('data-native-backdrop')))
  try {
    await check(webgl ? 'WebGL' : 'fallback')
    await overlays.evaluateAll(nodes => nodes.forEach(el => { el.dataset.nativeBackdrop = 'unavailable' }))
    await check('opaque')
    if (webgl) {
      await surfaces.evaluateAll(nodes => nodes.forEach(el => { el.dataset.fallback = 'true' }))
      await check('fallback')
    }
  } finally {
    if (webgl) await surfaces.evaluateAll(nodes => nodes.forEach(el => { delete el.dataset.fallback }))
    await overlays.evaluateAll((nodes, values) => nodes.forEach((el, i) => {
      if (values[i] === null) delete el.dataset.nativeBackdrop
      else el.dataset.nativeBackdrop = values[i]
    }), original)
  }
}
