import bezel from './glisse-bezel.png?inline'
import dome from './glass-dome.png?inline'
import roundBezel from './glass-round-bezel.png?inline'
import sideBezel from './glass-side-bezel.png?inline'

export type GlassRefraction = { id: string; bend: number; dispersion: number; depth: number; compact?: boolean; outer?: boolean }

// Below this subpixel separation Chromium can reuse a single achromatic ray.
export function splitsGlassChannels(dispersion: number, compact: boolean) {
  return dispersion >= (compact ? .1 : .05)
}

/** Source coordinates match the native lens: q = 2uv - 1 and the dome map
 * stores .5 - .5q * max(0, 1 - dot(q, q))² in its red and green channels.
 * The circular bezel ramps its inward normal smoothly over its outer 30%.
 * The reference width expresses the bezel's ray length in silhouette units.
 * Unit-sized filter primitives remain relative to each painted element even
 * when the SVG holding these reusable definitions has a zero-size viewport. */
export function GlassRefractionFilter({ id, bend, dispersion, depth, compact = false, outer = false }: GlassRefraction) {
  const referenceWidth = compact ? 120 : 480
  // The wide atlas precombines the released bevel and a tangential side
  // field in its green channel, scaled for a single existing texture lookup.
  const side = outer && bend > 0
  const amplitude = side ? .40 : 15 / .45 / referenceWidth
  const scale = bend * amplitude
  const fringe = dispersion * 12 / (15 / .45) * amplitude
  const centerStrength = .36 * bend * depth
  const source = centerStrength ? 'curved' : 'SourceGraphic'
  // The factory RGB spread is below a tenth of a pixel on a 48px button
  // and a quarter on the progress track. Skip three channel passes there.
  const split = splitsGlassChannels(dispersion, compact)
  return <filter id={id} x="0%" y="0%" width="100%" height="100%" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
    {centerStrength > 0 && <>
      <feImage href={dome} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="dome" />
      <feDisplacementMap in="SourceGraphic" in2="dome" scale={centerStrength} xChannelSelector="R" yChannelSelector="G" result="curved" />
    </>}
    <feImage href={side ? sideBezel : compact ? roundBezel : bezel} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="bezel" />
    {!split ? <feDisplacementMap in={source} in2="bezel" scale={scale} data-nominal-scale={scale} xChannelSelector="R" yChannelSelector="G" /> : <>
      {['r','g','b'].map((channel, index) => <feDisplacementMap key={channel} in={source} in2="bezel"
        scale={scale + (index - 1) * fringe} data-nominal-scale={scale + (index - 1) * fringe} xChannelSelector="R" yChannelSelector="G" result={channel} />)}
      <feColorMatrix in="r" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .33333 0" result="red" />
      <feColorMatrix in="g" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 .33333 0" result="green" />
      <feColorMatrix in="b" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 .33334 0" result="blue" />
      <feComposite in="red" in2="green" operator="arithmetic" k2="1" k3="1" result="rg" />
      <feComposite in="rg" in2="blue" operator="arithmetic" k2="1" k3="1" />
      <feColorMatrix values="3 0 0 0 0  0 3 0 0 0  0 0 3 0 0  0 0 0 1 0" />
    </>}
  </filter>
}
