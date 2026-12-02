/** Chromium applies an SVG displacement's scalar in horizontal bounding-box
 * units to both axes. Cap the vertical compression for wide, shallow widgets.
 * The native compositor gets each region's dimensions directly. */
export function fitGlassBezel(scope: HTMLElement, field: SVGFilterElement, bend: number) {
  const targets = '.island-card .island-glass-optic[data-active] > .lg-glass, .island-surface:not(.island-card)'
  const tracked = new Map<HTMLElement, SVGFilterElement | null>()
  let serial = 0
  const property = '--glass-region-refraction'

  function restore(element: HTMLElement) {
    const copy = tracked.get(element)
    if (!copy) return
    element.style.removeProperty(property)
    copy.remove()
    tracked.set(element, null)
  }
  const resizing = new ResizeObserver(entries => {
    for (const { target, contentRect, borderBoxSize } of entries) {
      if (!(target instanceof HTMLElement) || !tracked.has(target)) continue
      const width = borderBoxSize?.[0]?.inlineSize ?? contentRect.width
      const height = borderBoxSize?.[0]?.blockSize ?? contentRect.height
      const strength = .60 * bend * width / height
      if (!height || !width || strength <= .85) {
        restore(target)
        continue
      }
      let copy = tracked.get(target)
      if (!copy) {
        copy = field.cloneNode(true) as SVGFilterElement
        copy.id = field.id + '-fit-' + ++serial
        copy.dataset.sourceField = field.id
        field.after(copy)
        tracked.set(target, copy)
        target.style.setProperty(property, 'url("#' + copy.id + '")')
      }
      // Reuse the image and channel passes. The central dome keeps its
      // original scale; only the outer bezel needs the aspect-ratio limit.
      for (const ray of copy.querySelectorAll('feDisplacementMap[in2="bezel"]')) {
        const nominal = Number(ray.getAttribute('data-nominal-scale'))
        ray.setAttribute('scale', String(nominal * .85 / strength))
      }
    }
  })
  function refresh() {
    const desktop = scope.hasAttribute('data-native-backdrop') || scope.dataset.reducedTransparency === 'true'
    const next = new Set(desktop ? [] : [...scope.querySelectorAll<HTMLElement>(targets)]
      .filter(el => el.closest('[data-glass-scope]') === scope))
    for (const element of tracked.keys()) {
      if (next.has(element)) continue
      resizing.unobserve(element)
      restore(element)
      tracked.delete(element)
    }
    for (const element of next) {
      if (tracked.has(element)) continue
      tracked.set(element, null)
      resizing.observe(element)
    }
  }
  const mounts = new MutationObserver(records => {
    const silhouette = '.island-surface, .island-glass-optic'
    if (records.some(record => record.type === 'attributes' || [...record.addedNodes, ...record.removedNodes]
      .some(node => node instanceof Element && (node.matches(silhouette) || node.querySelector(silhouette))))) refresh()
  })
  refresh()
  mounts.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-native-backdrop','data-reduced-transparency','data-active'] })
  return () => {
    mounts.disconnect()
    resizing.disconnect()
    for (const element of tracked.keys()) restore(element)
  }
}
