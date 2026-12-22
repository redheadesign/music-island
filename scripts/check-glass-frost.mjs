import assert from 'node:assert/strict'
import sharp from 'sharp'

// Exercise Chromium's actual backdrop compositing. An opaque plate or a tinted
// sheet with no blur can both have a plausible computed backdrop-filter.
export async function checkGlassFrost(page) {
  const stage = page.locator('.workshop-stage')
  const originalStyle = await stage.getAttribute('style')
  const card = await page.locator('.island-card').boundingBox()
  assert.ok(card, 'Expected the expanded island card')
  // A patch inside the upper left of the card, clear of its buttons and artwork.
  const clip = { x: Math.floor(card.x + card.width * .14), y: Math.floor(card.y + card.height * .12), width: 28, height: 6 }
  const still = await page.addStyleTag({ content: '*, *::before, *::after { animation-play-state: paused !important; transition: none !important; }' })
  async function sample(background) {
    await stage.evaluate((element, value) => element.style.setProperty('background', value, 'important'), background)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    return sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
  }
  function difference(a, b) {
    return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length
  }
  try {
    const light = '#e1e1e1', dark = '#1e1e1e'
    const stripes = (a, b) => `repeating-linear-gradient(90deg, ${a} 0 2px, ${b} 2px 4px)`
    const broad = difference(await sample(light), await sample(dark))
    const fine = difference(await sample(stripes(light, dark)), await sample(stripes(dark, light)))
    assert.ok(broad > 8, `Island hides the backdrop (broad contrast ${broad.toFixed(1)} / 255)`)
    assert.ok(fine < broad * .55, `Fine background detail remains sharp (${fine.toFixed(1)} vs ${broad.toFixed(1)})`)
  } finally {
    await stage.evaluate((el, style) => {
      if (style === null) el.removeAttribute('style')
      else el.setAttribute('style', style)
    }, originalStyle)
    await still.evaluate(el => el.remove())
  }
}

// Sample rendered pixels to catch an overly dark tint or washed-out labels.
export async function checkGlassReadingTone(page) {
  const card = await page.locator('.island-card').boundingBox()
  const track = await page.locator('.progress-track').boundingBox()
  assert.ok(card && track, 'Expected the expanded player and seek control')
  const text = page.locator('.progress-content--track')
  const isLight = await text.evaluate(el => el.closest('[data-interface-theme]')?.dataset.interfaceTheme === 'glass-light')
  const ink = await text.evaluate(element => getComputedStyle(element).color.match(/[\d.]+/g).slice(0, 3).map(Number))
  const half = isLight && await page.addStyleTag({ content: '.progress-fill { width:50%!important; transition:none!important } .progress-content { visibility:hidden!important }' })
  const background = await page.addStyleTag({ content: '.island-feedback__ambient { visibility: hidden }' })
  try {
    const samples = []
    for (const color of ['#131519', '#fff']) {
      await background.evaluate((style, bg) => {
        style.textContent = '.island-feedback__ambient { visibility: hidden } .workshop-stage { background: ' + bg + ' !important }'
      }, color)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const screen = await page.screenshot()
      const sample = (left, top) => sharp(screen).extract({
        left: Math.round(left), top: Math.round(top), width: 12, height: 4,
      }).resize(1, 1).removeAlpha().raw().toBuffer()
      const tone = await sample(card.x + 24, card.y + 37)
      samples.push(luminance(tone))
      assert.ok(Math.max(...tone) - Math.min(...tone) < 12, 'Neutral backdrop picked up a colored cast')
      for (const fraction of isLight ? [.22, .78] : [.78]) {
        const rail = await sample(track.x + track.width * fraction, track.y + (isLight ? track.height / 2 : 10))
        const a = luminance(ink), b = luminance(rail)
        const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
        assert.ok(ratio >= 4.5, `Track text at ${fraction} on ${color}: ${ratio.toFixed(2)}:1`)
      }
    }
    assert.ok(samples[0] > .002, 'The clear material crushes the dark background to black')
    assert.ok(samples[1] - samples[0] > .075, 'The glass does not transmit enough of the background tone')
  } finally {
    if (half) await half.evaluate(element => element.remove())
    await background.evaluate(element => element.remove())
  }
}

// A computed gradient can still be nearly invisible under an optical layer.
export async function checkPlaybackWavePaint(page) {
  const card = page.locator('.island-card')
  const box = await card.boundingBox()
  assert.ok(box, 'Expected the expanded island')
  const clip = { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.width) - 1, height: Math.floor(box.height) - 1 }
  const style = await page.addStyleTag({ content: `
    .island-feedback__rings::after, .island-particles { visibility: hidden }
    .island-feedback__rings::before { animation-play-state: paused }
  ` })
  const crest = page.locator('.island-feedback__rings')
  await crest.evaluate(rings => {
    const wave = rings.getAnimations({ subtree: true }).find(a => a.animationName === 'island-glass-wave-out')
    const { duration, delay } = wave.effect.getTiming()
    wave.currentTime = Number(duration) * .43 + delay
  })
  try {
    for (const color of ['#17191c', '#f6f6f6']) {
      const desktop = await page.addStyleTag({ content: `.workshop-stage { background: ${color} !important }` })
      const sample = async () => sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
      const painted = await sample()
      const hidden = await page.addStyleTag({ content: '.island-feedback__rings { visibility: hidden }' })
      const plain = await sample()
      await hidden.evaluate(el => el.remove())
      await desktop.evaluate(el => el.remove())
      let coloredPixels = 0
      for (let i = 0; i < painted.length; i += 3) {
        const r = painted[i] - plain[i], g = painted[i + 1] - plain[i + 1], b = painted[i + 2] - plain[i + 2]
        if (Math.max(r, g, b) - Math.min(r, g, b) >= 10) coloredPixels++
      }
      const coverage = coloredPixels * 3 / painted.length
      assert.ok(coverage >= .04, `Playback wave has too little color on ${color} (${(coverage * 100).toFixed(1)}% of the card)`)
    }
  } finally {
    await style.evaluate(el => el.remove())
  }
}

// Compare the neutral glass, the local veil beneath a real label and the
// rendered text separately. Compact usage chips keep their clear area at
// the left edge. The two wider reading panels keep theirs at the right.
export async function checkIslandWidgetTransmission(page) {
  const serverAction = page.locator('.island-local-servers__actions button').first()
  await serverAction.hover()
  assert.deepEqual(await serverAction.evaluate(button => {
    const css = getComputedStyle(button)
    return { hovered: button.matches(':hover'), fill: css.backgroundColor, sheen: css.backgroundImage, shadow: css.boxShadow }
  }), { hovered: true, fill: 'rgba(0, 0, 0, 0)', sheen: 'none', shadow: 'none' })
  await page.mouse.move(0, 0)
  const widgets = [
    ['[data-usage-provider="codex"]', '.usage-chip__compact-value'],
    ['[data-usage-provider="claude"]', '.usage-chip__compact-value'],
    ['.island-local-servers', '.island-local-servers__address span'],
    ['.island-latest-dictation', '.island-latest-dictation__text'],
  ]
  const areas = await Promise.all(widgets.map(async ([selector, text]) => {
    const element = page.locator(selector).first()
    const widget = await element.boundingBox()
    assert.ok(widget, `Missing visible ${selector}`)
    const crop = {
      left: Math.ceil(widget.x + widget.width * .15), top: Math.ceil(widget.y + widget.height * .2),
      width: Math.floor(widget.width * .7), height: Math.floor(widget.height * .6),
    }
    const label = element.locator(text).first()
    const textBounds = await label.evaluate(node => {
      const range = document.createRange()
      range.selectNodeContents(node)
      const firstLine = range.getClientRects()[0]
      return { x: firstLine.x, y: firstLine.y, width: firstLine.width, height: firstLine.height }
    })
    const compact = selector.startsWith('[data-usage-provider')
    return {
      selector, text: label, crop,
      clear: { left: Math.round(widget.x + widget.width * (compact ? .075 : .955)),
        top: Math.round(widget.y + widget.height * .5) - 2, width: 3, height: 5 },
      backing: { left: Math.round(textBounds.x + textBounds.width * .4) - 1,
        top: Math.round(textBounds.y + textBounds.height * .5) - 2, width: 3, height: 5 },
    }
  }))
  const card = await page.locator('.island-card').boundingBox()
  assert.ok(card, 'Missing the reference plate')
  const plateCrop = {
    left: Math.ceil(card.x + card.width * .13), top: Math.ceil(card.y + card.height * .14),
    width: Math.floor(card.width * .19), height: Math.floor(card.height * .1),
  }
  const platePixels = (frame, crop) => sharp(frame).extract(crop).removeAlpha().greyscale().raw().toBuffer()
  const median = pixels => pixels.sort()[Math.floor(pixels.length / 2)]
  const style = await page.addStyleTag({ content: '.workshop-stage { background: #000 !important }' })
  async function capture(css, background) {
    await style.evaluate((el, rules) => { el.textContent = rules },
      css + `.island-feedback__ambient { visibility: hidden } .workshop-stage { background: ${background} !important }`)
    return page.screenshot()
  }
  try {
    const defaults = []
    // Hide the contents only while sampling the plate beneath them. The
    // widget's own paint, veil, edge and ancestor compositing stay active.
    const bare = '.island-surface:not(.island-card) > * { visibility: hidden !important }'
    const tonePair = async (dark, light, patch) => Promise.all([dark, light].map(async frame => median(await platePixels(frame, patch))))
    for (const [strength, min, max] of [[null, .50, .64], [0, 0, .01], [1, .50, .64]]) {
      const css = strength === null ? '' : `.island-root { --glass-transparency-strength: ${strength} !important; --glass-highlight-strength: 1 !important }`
      const dark = await capture(css + bare, '#000'), light = await capture(css + bare, '#fff')
      const plateTones = await tonePair(dark, light, plateCrop)
      for (const { selector, clear, backing } of areas) {
        const widgetTones = await tonePair(dark, light, clear)
        const inkBacking = await tonePair(dark, light, backing)
        const transmitted = (widgetTones[1] - widgetTones[0]) / 255
        const reading = (inkBacking[1] - inkBacking[0]) / 255
        assert.ok(transmitted >= min && transmitted <= max, `${selector} transmitted ${Math.round(transmitted * 100)}% at ${strength ?? 'default'}`)
        widgetTones.forEach((tone, i) => {
          assert.ok(Math.abs(tone - plateTones[i]) < 22, `${selector} differs from the island on ${i ? 'white' : 'black'} (${tone} vs ${plateTones[i]})`)
        })
        if (strength === 0) assert.ok(reading <= .01, `${selector} backing leaked the desktop at zero transmission`)
        else assert.ok(reading >= .28 && reading <= transmitted - .055,
          `${selector} label backing transmitted ${reading.toFixed(2)}, clear field ${transmitted.toFixed(2)}`)
        if (strength === null) defaults.push(transmitted)
      }
      if (strength === 1) {
        await capture(css, '#fff')
        for (const { selector, text } of areas) await checkLabelContrast(text, selector)
      }
    }
    // In each independent silhouette, frost must actually suppress fine
    // desktop detail even while its transmission and text remain unchanged.
    const stripes = first => `repeating-linear-gradient(90deg, ${first ? '#fff' : '#000'} 0 2px, ${first ? '#000' : '#fff'} 2px 4px)`
    let clearDetail
    for (const blur of [0, 32]) {
      const filter = blur ? `blur(${blur}px) saturate(1.15)` : 'none'
      const css = `.island-root { --glass-user-filter: ${filter} !important; --glass-user-blur: ${blur}px !important }`
      const a = await capture(css, stripes(true)), b = await capture(css, stripes(false))
      const detail = await Promise.all(areas.map(async ({ crop }) => {
        const [first, second] = await Promise.all([a, b].map(frame => sharp(frame).extract(crop).greyscale().raw().toBuffer()))
        return first.reduce((sum, value, i) => sum + Math.abs(value - second[i]), 0) / first.length
      }))
      if (!clearDetail) clearDetail = detail
      else detail.forEach((value, i) => {
        assert.ok(clearDetail[i] > 12 && value < clearDetail[i] * .55, `${areas[i].selector} frost 0/100: ${clearDetail[i].toFixed(1)} / ${value.toFixed(1)}`)
      })
    }
    return defaults
  } finally {
    await style.evaluate(el => el.remove())
  }
}

function luminance(rgb) {
  return Array.from(rgb, (channel, index) => {
    const s = channel / 255
    return (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][index]
  }).reduce((sum, channel) => sum + channel, 0)
}

// A detached glyph has to read over either desktop without tinting its hit area.
export async function checkGlassActionGlyph(page) {
  const control = page.locator('[data-island-action="settings"]')
  const read = () => control.evaluate(async button => {
    const style = getComputedStyle(button)
    const icon = getComputedStyle(button.querySelector('svg'))
    // Flush the pointer-state style before waiting for its paint transition.
    void icon.opacity
    await Promise.all(button.getAnimations({ subtree: true }).filter(animation => animation instanceof CSSTransition)
      .map(transition => transition.finished.catch(() => {})))
    return {
      fill: style.backgroundColor, image: style.backgroundImage, shadow: style.boxShadow,
      backdrop: style.backdropFilter, rim: getComputedStyle(button, '::before').content, opacity: Number(icon.opacity),
    }
  })
  async function check(state, opacity) {
    assert.deepEqual(await read(), {
      fill: 'rgba(0, 0, 0, 0)', image: 'none', shadow: 'none', backdrop: 'none', rim: 'none', opacity,
    }, `Unexpected detached control paint at ${state}`)
  }
  await page.mouse.move(0, 0)
  await check('rest', .8)
  for (const color of ['#111', '#fff']) {
    const desktop = await page.addStyleTag({ content: `.workshop-stage { background: ${color} !important }` })
    try {
      const { data, info } = await sharp(await control.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      const background = luminance(data.subarray(0, 3))
      let distinct = 0
      for (let i = 0; i < data.length; i += info.channels) {
        const pixel = luminance(data.subarray(i, i + 3))
        if ((Math.max(background, pixel) + .05) / (Math.min(background, pixel) + .05) >= 3) distinct++
      }
      assert.ok(distinct >= 4, `Settings glyph disappears against ${color}`)
    } finally {
      await desktop.evaluate(style => style.remove())
    }
  }
  await control.hover()
  await check('hover', 1)
  await page.mouse.down()
  try {
    await check('pressed', .72)
  } finally {
    await page.mouse.move(0, 0)
    await page.mouse.up()
  }
  await checkLabelContrast(page.locator('[data-usage-provider="codex"] .usage-chip__compact-value'), 'Opaque Codex quota')
  await page.emulateMedia({ forcedColors: 'active' })
  try {
    await read()
    const honored = await control.evaluate(button => {
      const sample = document.createElement('span')
      sample.style.cssText = 'forced-color-adjust:none;color:ButtonText;background-color:ButtonFace'
      button.after(sample)
      const actual = getComputedStyle(button), system = getComputedStyle(sample)
      const equal = actual.color === system.color && actual.backgroundColor === system.backgroundColor
      sample.remove()
      return equal
    })
    assert.ok(honored, 'Windows forced colors must own the button palette')
  } finally {
    await page.emulateMedia({ forcedColors: 'none' })
  }
}

// Measure the backing actually touching the letter, including its local
// outline. Taking the median of the whole panel measures the empty glass.
async function checkLabelContrast(label, name) {
  const {color,opacity} = await label.evaluate(node => {
    const css = getComputedStyle(node)
    return {color:css.color, opacity:Number(css.opacity)}
  })
  const [r,g,b,a = 1] = color.match(/[\d.]+/g).map(Number)
  const pixels = png => sharp(png).removeAlpha().raw().toBuffer()
  const shown = await pixels(await label.screenshot())
  const backing = await pixels(await label.screenshot({style:'* { -webkit-text-fill-color: transparent !important }'}))
  const contrasts = []
  for (let i=0; i<shown.length; i+=3) {
    if (Math.abs(shown[i] - backing[i]) < 30) continue
    const base = backing.subarray(i,i+3)
    const ink = [r,g,b].map((v,index) => base[index]+(v-base[index])*a*opacity)
    const inkLum = luminance(ink), baseLum = luminance(base)
    contrasts.push((Math.max(inkLum,baseLum)+.05)/(Math.min(inkLum,baseLum)+.05))
  }
  assert.ok(contrasts.length>=4, `Missing visible letters in ${name}`)
  contrasts.sort((x,y)=>x-y)
  const contrast=contrasts[Math.floor(contrasts.length*.5)]
  assert.ok(contrast>=4.5, `${name} foreground contrast: ${contrast.toFixed(2)}:1`)
}

// Small dictated text must remain readable over a bright document, including
// the tentative words that are drawn with a different emphasis.
export async function checkRecorderContrast(page) {
  const stage = page.locator('.workshop-stage')
  const originalStyle = await stage.getAttribute('style')
  try {
    const lightGlass = await page.locator('.dictation-overlay').getAttribute('data-interface-theme') === 'glass-light'
    await stage.evaluate((el, color) => el.style.setProperty('background', color, 'important'), lightGlass ? '#121212' : '#fff')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const overlay = page.locator('.dictation-overlay')
    const phrase = overlay.locator('.dictation-overlay__text')
    await checkLabelContrast(phrase, 'Recorder phrase')
    await checkLabelContrast(phrase.locator('span'), 'Tentative words')
  } finally {
    await stage.evaluate((el, style) => {
      if (style === null) el.removeAttribute('style')
      else el.setAttribute('style', style)
    }, originalStyle)
  }
}
