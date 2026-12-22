import { Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useRef } from 'react'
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
  const ru = locale === 'ru'
  const volume = audio?.volume ?? 64
  const muted = audio?.muted ?? false
  const title = ru ? 'Системная громкость' : 'System volume'
  const action = muted ? (ru ? 'Включить системный звук' : 'Unmute system sound') : (ru ? 'Выключить системный звук' : 'Mute system sound')
  const unavailable = ru ? 'Нет устройства вывода звука' : 'No audio output device'
  const Speaker = muted ? VolumeX : volume === 0 ? Volume : volume < 50 ? Volume1 : Volume2
  return <div className="system-volume">
    <button ref={button} type="button" data-island-control="glyph" className="icon-button media-button system-volume__button"
      aria-label={audio ? action : title} title={audio?.available === false ? unavailable : action}
      tabIndex={audio ? undefined : -1} disabled={audio?.available === false}
      onClick={() => audio?.toggleMute()}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' && audio?.available) {
          event.preventDefault()
          slider.current?.focus()
        }
      }}>
      <Speaker size={20} aria-hidden="true" />
    </button>
    <div className="system-volume__range">
      <RangeSlider ref={slider} aria-label={title} aria-valuetext={`${volume}%`} value={volume}
        aria-hidden={!audio || undefined} tabIndex={audio ? undefined : -1} disabled={audio?.available === false}
        onChange={event => audio?.setVolume(event.currentTarget.valueAsNumber)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            button.current?.focus()
          }
        }} />
    </div>
  </div>
}
