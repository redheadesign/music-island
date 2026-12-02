import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { LayoutDragFrame } from './dragGeometry'

/** Both editors use viewport coordinates and the same portal, outside preview transforms. */
export function LayoutDragGhost({ ghost, positionRef }: { ghost: LayoutDragFrame; positionRef?: RefObject<HTMLDivElement | null> }) {
  const defaultHost = useRef<HTMLDivElement>(null)
  const host = positionRef ?? defaultHost
  useLayoutEffect(() => {
    const clone = ghost.clone
    Object.assign(clone.style, { position: 'absolute', left: '0', top: '0', margin: '0', zoom: '1', width: `${ghost.sourceWidth}px`, height: `${ghost.sourceHeight}px`, transformOrigin: 'top left', transform: `scale(${ghost.width / ghost.sourceWidth},${ghost.height / ghost.sourceHeight})`, outline: 'none', opacity: '1' })
    host.current?.replaceChildren(clone)
    return () => clone.remove()
  }, [host, ghost.clone, ghost.sourceWidth, ghost.sourceHeight, ghost.width, ghost.height])
  const position = positionRef
    ? { left: 0, top: 0, transform: `translate3d(${ghost.left}px,${ghost.top}px,0)` }
    : { left: ghost.left, top: ghost.top }
  return createPortal(<div ref={host} className="island-layout-drag-ghost island-root" aria-hidden="true" inert style={{ ...position, width: ghost.width, height: ghost.height }} />, document.body)
}
