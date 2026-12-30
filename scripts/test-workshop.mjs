import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { checkGlassActionGlyph, checkGlassFrost, checkGlassReadingTone, checkIslandWidgetTransmission, checkPlaybackWavePaint, checkRecorderContrast } from './check-glass-frost.mjs'
import { checkRecorderWaves } from './check-recorder-waves.mjs'
import { checkIslandReveal, recordIslandReveal, checkVolumeReveal, recordVolumeReveal } from './check-island-reveal.mjs'

const criticalStories = [
  'screens-island--factory-glass-dark-desktop', 'screens-island--factory-glass-light-desktop',
  'foundations-interfacetheme--third-theme', 'screens-settings--retry-failed-save', 'screens-settings--unreadable-profile',
  'screens-settings--default', 'screens-settings--material-at-minimum-size', 'screens-settings--glass-playback-background', 'screens-settings--glass-material-tuning',
  'screens-settings--theme-switch', 'molecules-interfacepalettepicker--presets',
  'screens-settings--preview-readouts', 'screens-settings--preview-readouts-narrow',
  'organisms-musicmodule--lower-row-volume', 'organisms-musicmodule--upper-row-volume', 'organisms-musicmodule--reduced-motion-volume', 'screens-island--volume-above-widgets',
  'molecules-dictationoverlay--glass-wave-accents',
  'screens-settings--glass-accessible', 'screens-island--glass-control-lenses-reduced-transparency', 'screens-island--light-glass-control-lenses-reduced-transparency',
  'screens-settings--taskbar', 'screens-settings--autostart-error',
  'screens-settings--about', 'screens-settings--voice-developer-mode',
  'screens-settings--assistant-limits', 'screens-voiceguide--troubleshooting',
  'screens-bettervoice--settings-groups',
  'screens-bettervoice--classic-running', 'screens-bettervoice--start-error',
  'screens-dictation--general-needs-model', 'screens-dictation--independent-capsule-material', 'screens-dictation--import-preview',
  'screens-dictation--history-actions', 'screens-dictation--dictionary-fields',
  'screens-dictation--post-processing-setup', 'screens-dictation--advanced-load-error-narrow',
  'screens-dictation--fast-microphone-start', 'screens-dictation--fast-microphone-manual-input',
  'screens-onboarding--first-launch', 'screens-onboarding--layout', 'screens-onboarding--voice',
  'screens-dictation--history-delete-confirmation', 'screens-dictation--custom-model-file',
  'screens-dictationcompute--background-recognition', 'screens-dictationcompute--other-engine',
  'screens-dictation--catalog-cards-narrow', 'screens-dictation--giga-am-download', 'screens-dictation--giga-am-installed', 'screens-dictation--giga-am-reuse',
  'screens-dictation--tiny-asr-download', 'screens-dictation--tiny-asr-installed', 'screens-dictation--tiny-asr-scripts', 'screens-dictation--tiny-asr-another-pack',
  'screens-dictation--tiny-asr-narrow', 'screens-dictation--tiny-asr-auto-languages',
  'screens-dictation--tiny-asr-card-languages', 'screens-dictation--tiny-asr-card-narrow',
  'molecules-modelcard--english-model-russian', 'molecules-modelcard--russian-model-english',
  'molecules-modelcard--failed-retry', 'molecules-modelcard--downloading',
  'molecules-modelcard--download', 'molecules-modelcard--compact', 'molecules-modelcard--english', 'molecules-modelcard--unrated',
  'organisms-musicmodule--directional-progress', 'organisms-musicmodule--reduced-motion-progress', 'organisms-musicmodule--seek-gesture',
  'molecules-dictationoverlay--glass-classic', 'molecules-dictationoverlay--glass-waves', 'molecules-dictationoverlay--glass-fox',
  'molecules-dictationoverlay--glass-error', 'molecules-dictationoverlay--glass-progress', 'molecules-dictationoverlay--glass-live-text',
  'molecules-dictationoverlay--live-material-switch', 'molecules-dictationoverlay--light-glass-live-text',
  'screens-island--factory-light-glass', 'screens-island--classic-controls',
  'organisms-musicmodule--system-volume', 'screens-dictation--floating-catalog', 'atoms-playbackfeedback--local-heart', 'molecules-dictationoverlay--fox-progress',
  'organisms-islandlayouteditor--inline-layout', 'organisms-islandlayouteditor--full-inline-layout',
  'molecules-dictationoverlay--long-transcription', 'screens-onboarding--custom-shortcut',
  'organisms-usagesettingssection--stale-limit',
  'screens-onboarding--save-error', 'screens-installnotice--running', 'screens-installnotice--open-failed',
  'screens-island--factory-glass', 'screens-island--advanced-glass-surfaces', 'screens-settings--advanced-surface-editor', 'screens-settings--desktop-glass-effect', 'screens-dictation--advanced-capsule-surface', 'screens-dictation--pinned-recorder-preview',
  'screens-island--glass-optical-surface', 'screens-island--glass-control-lenses', 'screens-island--glass-edge-gesture', 'screens-island--glass-reactive-wave', 'screens-island--glass-playback',
  'screens-island--cover-matched-actions', 'screens-island--light-cover-matched-actions',
  'screens-island--glass-cool-cover', 'screens-island--glass-without-cover', 'screens-island--glass-widget-reveal', 'screens-island--glass-edge-reduced-motion', 'screens-island--glass-slow-server-reveal',
  'screens-island--glass-background-off', 'screens-island--glass-widget-panels', 'screens-island--factory-glass-widget-panels', 'screens-island--local-servers-actions', 'screens-island--active-wave-with-widgets',
  'organisms-taskbarlayouteditor--glass-catalog', 'screens-bettervoice--signal-route', 'screens-bettervoice--signal-route-narrow',
  'organisms-taskbarplayer--source-unavailable', 'organisms-directconnectiondialog--glass-error-narrow',
]
const ids = process.argv.length > 2 ? process.argv.slice(2) : criticalStories
if (ids.some(id => !/^[a-z0-9-]+$/.test(id))) throw new Error('Expected Storybook story IDs')
const output = path.resolve('.local/workshop-audit')
await mkdir(output, { recursive: true })
const server = await preview({
  configFile: false,
  build: { outDir: 'storybook-static' },
  preview: { host: '127.0.0.1', port: 4177 },
  logLevel: 'error',
})
let browser
const results = []
try {
  const address = server.httpServer.address()
  const origin = 'http://127.0.0.1:' + address.port
  const index = await (await fetch(origin + '/index.json')).json()
  browser = await chromium.launch({ channel: process.env.WORKSHOP_BROWSER_CHANNEL || 'msedge', headless: true })
  for (const id of ids) {
    const errors = []
    const page = await browser.newPage({ viewport: { width: 1000, height: 780 } })
    const traceReveal = id === 'screens-island--glass-widget-reveal' || id === 'screens-island--glass-edge-reduced-motion'
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text())
    })
    try {
      if (!index.entries[id]) throw new Error('Missing story ' + id)
      if (traceReveal) await recordIslandReveal(page)
      await page.goto(origin + '/iframe.html?id=' + id + '&viewMode=story', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => ['finished', 'errored'].includes(window.__STORYBOOK_PREVIEW__?.currentRender?.phase), undefined, { timeout: 45000 })
      const phase = await page.evaluate(() => window.__STORYBOOK_PREVIEW__.currentRender.phase)
      if (phase !== 'finished') throw new Error('Render ended in ' + phase)
      if (!await page.locator('#storybook-root > *').count()) throw new Error('Empty story')
      await page.evaluate(() => document.fonts.ready)
      if ((id.startsWith('organisms-musicmodule--') && id.endsWith('-volume')) || id === 'screens-island--volume-above-widgets') {
        const speaker = page.locator('.system-volume__button')
        const slider = page.locator('.system-volume__range input')
        const card = page.locator('.island-card')
        const origin = await speaker.boundingBox()
        const resting = await card.boundingBox()
        await recordVolumeReveal(page)
        await speaker.hover({ timeout: 5000 })
        await slider.waitFor({ state: 'visible', timeout: 3000 })
        await slider.evaluate(input => Promise.all(input.parentElement.getAnimations().map(anim => anim.finished)))
        const rect = await slider.boundingBox()
        const expanded = await card.boundingBox()
        const current = await speaker.boundingBox()
        if (expanded.height <= resting.height || rect.y + rect.height > expanded.y + expanded.height
          || Math.abs(origin.x - current.x) > 1 || Math.abs(origin.y - current.y) > 1) {
          throw new Error('Volume changed speaker placement or escaped the card')
        }
        const y = rect.y + rect.height / 2
        await page.mouse.move(rect.x + rect.width * .8, y, { steps: 6 })
        await page.mouse.down()
        await page.mouse.move(rect.x + rect.width * .3, y, { steps: 6 })
        await page.mouse.up()
        await page.waitForFunction(() => {
          const input = document.querySelector('.system-volume__range input')
          return input && input.valueAsNumber < 40 && input.nextElementSibling.textContent === input.value + '%'
        }, undefined, { timeout: 3000 })
        if (id === 'screens-island--volume-above-widgets') {
          const widget = await page.locator('.island-local-servers').boundingBox()
          if (widget.y < expanded.y + expanded.height) throw new Error('System volume overlapped the widget')
          await page.mouse.move(widget.x + widget.width / 2, widget.y + 10, { steps: 5 })
        } else {
          await page.mouse.move(rect.x + rect.width / 2, expanded.y + expanded.height - 2)
        }
        await page.waitForTimeout(650)
        if (!await slider.isVisible()) throw new Error('Volume collapsed under the pointer')
        await page.screenshot({ path: path.join(output, id + '-hover.png') })
        await page.mouse.move(0, 0)
        await slider.waitFor({ state: 'detached', timeout: 3000 })
        await checkVolumeReveal(page, id.endsWith('--reduced-motion-volume'), path.join(output, id + '-motion.json'))
        if (Math.abs((await card.boundingBox()).height - resting.height) > 1) throw new Error('Volume left a gap after closing')
        await speaker.press('ArrowDown')
        if (!await slider.evaluate(input => input === document.activeElement)) throw new Error('Volume missed keyboard focus')
        await page.keyboard.press('Escape')
        await slider.waitFor({ state: 'detached', timeout: 3000 })
      }
      if (id === 'screens-settings--glass-material-tuning') {
        // Native summary activation requires browser keyboard events.
        const group = page.locator('.glass-material-settings')
        const summary = page.locator('details').filter({ has: group }).locator('summary')
        await summary.press('Space')
        await group.waitFor({ state: 'hidden' })
        await summary.press('Enter')
        await group.waitFor({ state: 'visible' })
        await summary.evaluate(async element => {
          const details = element.closest('details')
          await Promise.allSettled(details.getAnimations({ subtree: true })
            .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished))
        })
      }
      if (id === 'screens-island--glass-without-cover') {
        await checkGlassFrost(page)
      }
      if (id === 'molecules-interfacepalettepicker--presets') {
        const trigger = page.getByRole('button', { name: /^(Свой цвет|Custom color)$/ })
        await trigger.click({ timeout: 5000 })
        const popup = page.locator('.accent-picker')
        await popup.waitFor({ state: 'visible', timeout: 3000 })
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.accent-picker')).opacity === '1')
        await page.screenshot({ path: path.join(output, id + '-open.png') })
        await page.setViewportSize({ width: 360, height: 480 })
        await page.waitForFunction(() => {
          const box = document.querySelector('.accent-picker').getBoundingClientRect()
          return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
        }, undefined, { timeout: 3000 })
        await page.screenshot({ path: path.join(output, id + '-narrow.png') })
        await page.mouse.click(1, 1)
        await popup.waitFor({ state: 'hidden', timeout: 3000 })
      }
      if (id === 'screens-island--light-glass-control-lenses-reduced-transparency' || id === 'screens-island--glass-control-lenses-reduced-transparency') {
        await checkGlassActionGlyph(page)
      }
      if (id === 'molecules-dictationoverlay--glass-wave-accents') {
        await checkRecorderWaves(page)
      }
      if (id.startsWith('screens-settings--preview-readouts')) {
        const body = page.locator('.island-preview__frame[data-interface-theme="glass"] .island-preview__body')
        for (const grip of ['.island-preview__resize-edge--left', '.island-preview__resize-edge--right', '.preview-resize-handle']) {
          const handle = body.locator(':scope > ' + grip)
          await handle.hover({ timeout: 5000 })
          await page.waitForFunction(el => getComputedStyle(el, '::before').opacity === '1', await handle.elementHandle(), { timeout: 3000 })
          const visible = await handle.evaluate(el => {
            const label = getComputedStyle(el, '::before')
            return !el.hasAttribute('data-glass-light') && label.maskImage === 'none'
              && label.content.includes(el.dataset.readout) && label.color !== label.backgroundColor
          })
          if (!visible) throw new Error('Glass obscured the resize label for ' + grip)
          if (grip.endsWith('right')) await page.screenshot({ path: path.join(output, id + '-width.png') })
        }
      }
      if (id === 'screens-island--glass-cool-cover' || id === 'screens-island--factory-glass' || id === 'screens-island--factory-light-glass') {
        await checkGlassReadingTone(page)
      }
      if (id === 'screens-island--glass-cool-cover' || id === 'screens-island--glass-without-cover') {
        await checkPlaybackWavePaint(page)
      }
      if (id === 'screens-island--glass-widget-panels' || id === 'screens-island--factory-glass-widget-panels') {
        await checkIslandWidgetTransmission(page)
      }
      if (id === 'molecules-dictationoverlay--glass-live-text' || id === 'molecules-dictationoverlay--light-glass-live-text') {
        await checkRecorderContrast(page)
      }
    } catch (error) {
      errors.push(error.message)
    } finally {
      if (traceReveal) {
        await checkIslandReveal(page, id === 'screens-island--glass-edge-reduced-motion', path.join(output, id + '-frames.json'))
          .catch(error => errors.push(error.message))
      }
      await page.screenshot({ path: path.join(output, id + '.png'), timeout: 15000 }).catch(error => errors.push(error.message))
      await page.close()
    }
    results.push({ id, errors })
    console.log(id, errors.length ? errors[0].slice(0, 350) : 'passed')
  }
} finally {
  await browser?.close()
  await server.close()
  await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2))
}
if (results.some(result => result.errors.length)) process.exitCode = 1
