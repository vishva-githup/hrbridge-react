// A text input with a styled suggestion dropdown (Skills / Location).
// Replaces attachSuggest() from the plugin's JavaScript.
import { useState } from 'react'
import Icon from '../common/Icon'

interface Props {
  name: string
  placeholder: string
  value: string
  options: string[]
  onChange: (value: string) => void
}

export default function SuggestInput({ name, placeholder, value, options, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1) // keyboard-highlighted row

  const q = value.trim().toLowerCase()
  const shown = options.filter((o) => !q || o.toLowerCase().includes(q))

  function pick(v: string) {
    onChange(v)
    setOpen(false)
    setActive(-1)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((a) => (a + step + shown.length) % (shown.length || 1))
    } else if (e.key === 'Enter' && open && active > -1 && shown[active]) {
      e.preventDefault()
      pick(shown[active])
    }
  }

  return (
    <div className="inp">
      <input
        type="text" name={name} placeholder={placeholder} value={value} autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <Icon name={name === 'skill' ? 'search' : 'pin'} />
      {open && shown.length > 0 && (
        <ul className="suggest" role="listbox">
          {shown.map((o, i) => (
            // onMouseDown (not onClick) so the input does not lose focus before we pick
            <li key={o} role="option" aria-selected={i === active} className={i === active ? 'is-active' : ''}
              onMouseDown={(e) => { e.preventDefault(); pick(o) }}>
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
