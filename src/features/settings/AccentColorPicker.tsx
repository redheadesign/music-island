import { useState, type PointerEvent } from 'react'
import { ACCENT_PRESETS, normalizeHexColor } from '../../shared/lib/accentTheme'
import './AccentColorPicker.css'

interface AccentColorPickerProps {
  value: string
  onChange: (hex: string) => void
  label: string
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

export function AccentColorPicker({ value, onChange, label }: AccentColorPickerProps) {
  const current = normalizeHexColor(value)
  // Keep the hue selected on the pad even at zero saturation or brightness.
  const [picked, setPicked] = useState(() => hexToHsv(current))
  const hsv = hsvToHex(picked) === current ? picked : hexToHsv(current)
  const [hexDraft, setHexDraft] = useState<string | null>(null)

  function updatePad(event: PointerEvent<HTMLDivElement>) {
    const pad = event.currentTarget
    if (event.type === 'pointerdown') pad.setPointerCapture(event.pointerId)
    else if (!pad.hasPointerCapture(event.pointerId)) return
    const rect = pad.getBoundingClientRect()
    const x = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    const next = pad.dataset.channel === 'hue'
      ? { ...hsv, h: Math.min(x * 360, 359.999) }
      : { ...hsv, s: x, v: clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1) }
    setPicked(next)
    onChange(hsvToHex(next))
  }

  return (
    <div className="accent-picker" role="group" aria-label={label}>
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
        <label className="accent-picker__hex">
          <span>HEX</span>
          <input value={hexDraft ?? current.toUpperCase()} spellCheck={false} maxLength={7}
            onChange={event => {
              const next = event.currentTarget.value
              setHexDraft(next)
              if (/^#?(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(next)) {
                onChange(normalizeHexColor(next.startsWith('#') ? next : `#${next}`))
              }
            }}
            onBlur={() => setHexDraft(null)}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
          />
        </label>
      </div>
    </div>
  )
}
