import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ACCENT_PRESETS, normalizeHexColor } from '../../shared/lib/accentTheme'
import { Button } from '../../shared/ui/SettingsControls'
import './AppearanceChoices.css'
import './AccentColorPicker.css'

interface AccentColorPickerProps {
  value: string
  onChange: (hex: string) => void
  label: string
  selected?: boolean
  onSelect?: () => void
}

type Hsv = { h: number; s: number; v: number }

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function hexToHsv(hex: string): Hsv {
  const normalized = normalizeHexColor(hex).slice(1)
  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : d / max
  return { h, s, v: max }
}

function hsvToHex({ h, s, v }: Hsv): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toByte = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0')
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`
}

export function AccentColorPicker({ value, onChange, label, selected = true, onSelect }: AccentColorPickerProps) {
  const popupId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const hexInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const current = normalizeHexColor(value)
  // Keep the hue selected on the pad even at zero saturation or brightness.
  const [picked, setPicked] = useState(() => hexToHsv(current))
  const hsv = hsvToHex(picked) === current ? picked : hexToHsv(current)
  const [hexDraft, setHexDraft] = useState<string | null>(null)

  function close(restoreFocus: boolean) {
    setOpen(false)
    setHexDraft(null)
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!
    const panel = popup.current!
    // The top layer escapes the settings scroll clip while keeping the
    // palette's inherited tokens and the next tab stop beside the trigger.
    panel.showPopover?.()
    const place = () => {
      const anchor = button.getBoundingClientRect()
      const row = button.closest('.appearance-choices__options')?.getBoundingClientRect() ?? anchor
      // Measure unscaled geometry even halfway through a reversed transition.
      const { offsetWidth: width, offsetHeight: height } = panel
      const inset = 12, gap = 6
      const below = window.innerHeight - row.bottom
      const opensBelow = below >= height + gap + inset || below >= row.top
      const top = opensBelow ? row.bottom + gap : row.top - height - gap
      const left = clamp(anchor.left, inset, document.documentElement.clientWidth - width - inset)
      panel.style.top = `${clamp(top, inset, window.innerHeight - height - inset)}px`
      panel.style.left = `${left}px`
      panel.style.transformOrigin = `${clamp(anchor.left + anchor.width / 2 - left, 0, width)}px ${opensBelow ? 'top' : 'bottom'}`
    }
    const dismissOutside = (event: Event) => {
      const target = event.target as Node
      if (!button.contains(target) && !panel.contains(target)) close(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    place()
    hexInput.current?.focus({ preventScroll: true })
    hexInput.current?.select()
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      panel.hidePopover?.()
    }
  }, [open])

  function updatePad(event: PointerEvent<HTMLDivElement>) {
    const pad = event.currentTarget
    if (event.type === 'pointerdown') {
      event.preventDefault()
      setHexDraft(null)
      pad.setPointerCapture(event.pointerId)
    } else if (!pad.hasPointerCapture(event.pointerId)) return
    const rect = pad.getBoundingClientRect()
    const x = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    const next = pad.dataset.channel === 'hue'
      ? { ...hsv, h: Math.min(x * 360, 359.999) }
      : { ...hsv, s: x, v: clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1) }
    setPicked(next)
    onChange(hsvToHex(next))
  }

  return <>
    <button className="appearance-choices__face" type="button" ref={trigger}
      aria-pressed={selected} aria-haspopup="dialog" aria-expanded={open} aria-controls={popupId}
      onClick={() => {
        if (open) return close(true)
        if (!selected) onSelect?.()
        setOpen(true)
      }}>
      <span className="appearance-choices__swatch" aria-hidden="true" style={{ background: current }} />
      {label}
    </button>
    <div ref={popup} id={popupId} popover="manual" className="accent-picker" role="dialog" aria-label={label}
      inert={!open} aria-hidden={!open || undefined}>
      <div className="accent-picker__pads" aria-hidden="true">
        <div className="accent-picker__sv" style={{ backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }}
          onPointerDown={updatePad} onPointerMove={updatePad}>
          <span className="accent-picker__sv-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }} />
        </div>
        <div className="accent-picker__hue" data-channel="hue" onPointerDown={updatePad} onPointerMove={updatePad}>
          <span className="accent-picker__hue-thumb" style={{ left: `${(hsv.h / 360) * 100}%` }} />
        </div>
      </div>
      <div className="accent-picker__values">
        <div className="accent-picker__row">
          {ACCENT_PRESETS.map(hex => (
            <button key={hex} type="button" className="accent-picker__swatch"
              aria-pressed={normalizeHexColor(hex) === current} aria-label={`${label} ${hex}`}
              style={{ background: hex }} title={hex} onClick={() => onChange(normalizeHexColor(hex))} />
          ))}
        </div>
        <div className="accent-picker__actions">
          <label className="accent-picker__hex">
            <span>HEX</span>
            <input ref={hexInput} value={hexDraft ?? current.toUpperCase()} spellCheck={false} maxLength={7}
              onChange={event => {
                const next = event.currentTarget.value
                setHexDraft(next)
                if (/^#?(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(next)) {
                  onChange(normalizeHexColor(next.startsWith('#') ? next : `#${next}`))
                }
              }}
              onBlur={() => setHexDraft(null)}
              onKeyDown={event => { if (event.key === 'Enter') close(true) }}
            />
          </label>
          <Button size="compact" variant="primary" onClick={() => close(true)}>OK</Button>
        </div>
      </div>
    </div>
  </>
}
