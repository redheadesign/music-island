import { useId, type ReactNode } from 'react'
import './AppearanceChoices.css'

export function AppearanceChoices<T extends string>({ label, hint, options, value, onChange, children }: {
  label: string
  hint?: string
  options: readonly { value: T; label: string; swatch: ReactNode }[]
  value: T
  onChange: (value: T) => void
  children?: ReactNode
}) {
  const name = useId()
  return <fieldset className="appearance-choices" aria-describedby={hint ? `${name}-hint` : undefined}>
    <legend>{label}</legend>
    {hint && <small className="appearance-choices__hint" id={`${name}-hint`}>{hint}</small>}
    <div className="appearance-choices__options">
      {options.map(option => <label key={option.value} className="appearance-choices__item">
        <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
        <span className="appearance-choices__face">{option.swatch}{option.label}</span>
      </label>)}
      {children}
    </div>
  </fieldset>
}
