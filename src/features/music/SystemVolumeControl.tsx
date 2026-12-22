import { Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Locale } from '../../shared/lib/types'
import { RangeSlider } from '../../shared/ui/RangeSlider'
import './SystemVolumeControl.css'

export interface VolumeControls {
  volume: number
  muted: boolean
  available: boolean
  toggleMute(): void
  setVolume(value: number): void
}

/** A missing controller renders the same speaker as an inert layout sample. */
export function SystemVolumeControl({ locale = 'ru', audio }: { locale?: Locale; audio?: VolumeControls }) {
  const button = useRef<HTMLButtonElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed')
  const open = phase === 'open' && !!audio?.available
  const focusSlider = useRef(false)
  const hovering = useRef(false)
  const pressed = useRef(false)
  const keyboard = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const deferClose = useCallback(() => {
    window.clearTimeout(timer.current)
    if (hovering.current || keyboard.current || pressed.current) return
    // The pointer may cross another player row on its way to the range.
    timer.current = window.setTimeout(() => setPhase('closing'), 500)
  }, [])

  useLayoutEffect(() => {
    if (open && focusSlider.current) {
      focusSlider.current = false
      slider.current?.focus()
    }
  }, [open])

  useEffect(() => {
    if (phase !== 'closing') return
    // CSS reverses from the current height. A shortened or disabled transition
    // can finish sooner than the nominal duration, and cancellation rejects finished.
    const transitions = slider.current?.parentElement?.getAnimations?.() ?? []
    let active = true
    void Promise.allSettled(transitions.map(transition => transition.finished)).then(() => {
      if (active) setPhase(current => current === 'closing' ? 'closed' : current)
    })
    return () => { active = false }
  }, [phase])

  useEffect(() => {
    if (!open) return
    const release = () => {
      if (!pressed.current) return
      pressed.current = false
      deferClose()
    }
    // Shrinking the card under the pointer also shrinks the native hit band.
    // Hold its height in the lower gap and widgets until the pointer returns.
    const card = button.current?.closest<HTMLElement>('.island-card')
    const zone = card?.closest<HTMLElement>('.island-hover-zone')
    const holdBelow = (event: PointerEvent) => {
      if (card && event.clientY >= card.getBoundingClientRect().bottom) {
        hovering.current = true
        window.clearTimeout(timer.current)
      } else if (hovering.current && event.target instanceof Node && !button.current?.parentElement?.contains(event.target)) {
        hovering.current = false
        deferClose()
      }
    }
    const leave = () => { hovering.current = false; deferClose() }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    zone?.addEventListener('pointerover', holdBelow)
    zone?.addEventListener('pointerleave', leave)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      zone?.removeEventListener('pointerover', holdBelow)
      zone?.removeEventListener('pointerleave', leave)
      pressed.current = false
    }
  }, [open, deferClose])

  const ru = locale === 'ru'
  const volume = audio?.volume ?? 64
  const muted = audio?.muted ?? false
  const title = ru ? 'Системная громкость' : 'System volume'
  const action = muted ? (ru ? 'Включить системный звук' : 'Unmute system sound') : (ru ? 'Выключить системный звук' : 'Mute system sound')
  const unavailable = ru ? 'Нет устройства вывода звука' : 'No audio output device'
  const Speaker = muted ? VolumeX : volume === 0 ? Volume : volume < 50 ? Volume1 : Volume2
  return <div className="system-volume" data-state={phase}
    onPointerEnter={() => {
      if (!audio?.available) return
      hovering.current = true
      window.clearTimeout(timer.current)
      setPhase('open')
    }}
    onPointerLeave={() => {
      hovering.current = false
      if (open) deferClose()
    }}
    onPointerDownCapture={() => {
      if (!audio?.available) return
      window.clearTimeout(timer.current)
      pressed.current = true
      keyboard.current = false
      setPhase('open')
    }}
    onFocus={() => {
      if (!audio?.available) return
      window.clearTimeout(timer.current)
      keyboard.current = !pressed.current
      setPhase('open')
    }}
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return
      keyboard.current = false
      if (open && !hovering.current && !pressed.current) setPhase('closing')
    }}
    onKeyDown={event => {
      if (!audio?.available) return
      keyboard.current = true
      window.clearTimeout(timer.current)
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        event.stopPropagation()
        button.current?.focus()
        keyboard.current = false
        setPhase('closing')
      } else if (event.key === 'ArrowDown' && event.target === button.current) {
        event.preventDefault()
        if (open) slider.current?.focus()
        else {
          focusSlider.current = true
          setPhase('open')
        }
      }
    }}>
    <button ref={button} type="button" data-island-control="glyph" className="icon-button media-button system-volume__button"
      aria-label={audio ? action : title} title={audio?.available === false ? unavailable : action}
      tabIndex={audio ? undefined : -1} disabled={audio?.available === false}
      onClick={() => audio?.toggleMute()}>
      <Speaker size={20} aria-hidden="true" />
    </button>
    {audio?.available && phase !== 'closed' && <div className="system-volume__range" inert={!open} aria-hidden={!open || undefined}>
      <RangeSlider ref={slider} aria-label={title} aria-valuetext={`${volume}%`} value={volume}
        tabIndex={open ? 0 : -1}
        onChange={event => { if (open) audio.setVolume(event.currentTarget.valueAsNumber) }} />
      <span aria-hidden="true">{volume}%</span>
    </div>}
  </div>
}
