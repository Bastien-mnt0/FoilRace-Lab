import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './ui/Icon.jsx'
import RangeInput from './ui/RangeInput.jsx'
import { formatDuration, formatTime } from '../lib/format.js'

const RATES = [1, 5, 10, 30, 60]

// Menu de vitesse de lecture : remplace le <select> natif (liste système claire et illisible sur la carte sombre).
function RateMenu({ rate, onChange }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const list = useRef(null)
  const [place, setPlace] = useState(null)
  // La liste est posée sous le bouton, centrée, hors du cadre de la carte (portail) pour ne pas être coupée ;
  // elle ne passe au-dessus que s'il n'y a pas la place en dessous.
  useLayoutEffect(() => {
    if (!open) return
    const box = root.current.getBoundingClientRect()
    const height = list.current?.offsetHeight ?? 240
    const below = window.innerHeight - box.bottom - 12 >= height
    const half = (list.current?.offsetWidth ?? 104) / 2
    const left = Math.min(window.innerWidth - half - 8, Math.max(half + 8, box.left + box.width / 2))
    setPlace({ left, top: below ? box.bottom + 10 : Math.max(8, box.top - 10 - height) })
  }, [open])
  useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (event.type === 'keydown') {
        if (event.key === 'Escape') setOpen(false)
      } else if (!root.current?.contains(event.target) && !list.current?.contains(event.target)) setOpen(false)
    }
    const hide = () => setOpen(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    window.addEventListener('resize', hide)
    window.addEventListener('scroll', hide, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
      window.removeEventListener('resize', hide)
      window.removeEventListener('scroll', hide, true)
    }
  }, [open])
  return (
    <div className="rate-menu" ref={root}>
      <button
        type="button"
        className="rate-button"
        aria-label={`Vitesse de lecture : ×${rate}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        ×{rate}
        <Icon name="chevron-down" size={14} />
      </button>
      {open &&
        createPortal(
        <ul
          className="rate-list"
          ref={list}
          role="listbox"
          aria-label="Vitesse de lecture"
          style={place ? { left: place.left, top: place.top } : { visibility: 'hidden', left: 0, top: 0 }}
        >
          {RATES.map((value) => (
            <li key={value} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={value === rate}
                className={value === rate ? 'on' : ''}
                onClick={() => {
                  onChange(value)
                  setOpen(false)
                }}
              >
                ×{value}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}

// Barre de lecture flottante au bas de la carte.
export default function ReplayControls({ replay, start, end }) {
  const { time, playing, rate, setRate, seek, toggle } = replay

  return (
    <div className="replay" role="group" aria-label="Lecture de la trace">
      <button
        className="play"
        aria-label={playing ? 'Pause' : 'Lecture'}
        title={playing ? 'Pause (Espace)' : 'Lecture (Espace)'}
        onClick={toggle}
      >
        <Icon name={playing ? 'pause' : 'play'} size={22} />
      </button>
      <div className="replay-track">
        <output className="replay-time">
          <strong>{formatDuration((time - start) / 1000)}</strong>
          <span>/ {formatDuration((end - start) / 1000)}</span>
          <small>{formatTime(time)}</small>
        </output>
        <RangeInput
          aria-label="Curseur temporel"
          min={0}
          max={end - start}
          step={100}
          value={time - start}
          onChange={(event) => seek(start + Number(event.target.value))}
        />
      </div>
      <RateMenu rate={rate} onChange={setRate} />
    </div>
  )
}
