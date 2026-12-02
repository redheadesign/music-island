import { memo, useId, type CSSProperties } from 'react'
import 'glisse/styles.css'
import { DESKTOP_LENS_DEFAULTS } from '../lib/advancedGlass'
import { GlassRefractionFilter } from './GlassRefractionFilter'
import './IslandGlassOptic.css'

/** Windows supplies the desktop frost. Browser previews use the original
 * Glisse field with a separate optical layer for the player. */
export const IslandGlassOptic = memo(function IslandGlassOptic({ active = true, refract = false }: {
  active?: boolean
  refract?: boolean
}) {
  const id = useId()
  const filterId = `glisse-bezel-${id}`
  const hasField = active && refract
  const style = hasField ? { '--island-optic-filter': `url("#${filterId}")` } as CSSProperties : undefined
  return <div className="island-glass-optic" data-glass-surface={refract ? 'player' : 'capsule'} data-active={active || undefined} aria-hidden="true" style={style}>
    {hasField && <svg width="0" height="0" focusable="false" aria-hidden="true">
      <defs>
        <GlassRefractionFilter id={filterId} {...DESKTOP_LENS_DEFAULTS} />
      </defs>
    </svg>}
    <span className="lg-glass" />
  </div>
})
