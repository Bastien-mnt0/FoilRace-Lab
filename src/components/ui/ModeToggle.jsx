import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useViewLevel } from '../../hooks/useViewLevel.js'
import { LEVELS, LEVEL_LABELS, otherLevel } from '../../lib/viewLevel.js'

// Bouton de changement de mode : une pastille glisse sous le mode actif ; l'autre cellule propose le passage.
// Chaque cellule prend la largeur de son texte (le plus long des deux : nom du mode ou « Passer en mode… »),
// la pastille est mesurée sur la cellule active pour rester parfaitement centrée.
// Le changement est immédiat côté données : seule la présentation change (mêmes calculs, aucune relecture).
const CELL_PADDING = 16

export default function ModeToggle() {
  const { level, toggle } = useViewLevel()
  const target = LEVEL_LABELS[otherLevel(level)]
  const root = useRef(null)
  const [measured, setMeasured] = useState(false)

  // Chaque cellule prend la largeur de ce qu'elle affiche : son nom quand elle est active, « Passer en mode… » sinon.
  // Les largeurs sont calculées d'après les textes (pas d'après l'état en cours d'animation) : la pastille vise
  // toujours la bonne position, et le texte reste centré dans sa cellule.
  const measure = () => {
    const button = root.current
    if (!button) return
    const cells = [...button.querySelectorAll('.mode-cell')]
    if (cells.length !== LEVELS.length) return
    const widths = cells.map((cell) => {
      const active = cell.classList.contains('active')
      const text = cell.querySelector(active ? '.on' : '.off')
      return Math.ceil(text.getBoundingClientRect().width) + CELL_PADDING * 2
    })
    cells.forEach((cell, i) => {
      cell.style.width = `${widths[i]}px`
    })
    const index = LEVELS.indexOf(level)
    const x = cells[0].offsetLeft + widths.slice(0, index).reduce((sum, value) => sum + value, 0)
    button.style.setProperty('--thumb-x', `${x}px`)
    button.style.setProperty('--thumb-w', `${widths[index]}px`)
    setMeasured(true)
  }

  useLayoutEffect(measure, [level])

  useEffect(() => {
    const button = root.current
    if (!button) return undefined
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(button)
    document.fonts?.ready.then(measure).catch(() => {})
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [level])

  return (
    <button
      ref={root}
      type="button"
      className={`mode-toggle ${level}${measured ? ' measured' : ''}`}
      onClick={toggle}
      aria-label={`Mode ${LEVEL_LABELS[level]} actif. Passer en mode ${target}`}
      title={`Passer en mode ${target}`}
    >
      <span className="mode-thumb" aria-hidden="true" />
      {LEVELS.map((mode) => (
        <span key={mode} className={`mode-cell${mode === level ? ' active' : ''}`} data-mode={mode} aria-hidden="true">
          <span className="on">
            <i />
            {LEVEL_LABELS[mode]}
          </span>
          <span className="off">
            <span className="long">Passer en mode {LEVEL_LABELS[mode]}</span>
            <span className="short">{LEVEL_LABELS[mode]}</span>
          </span>
        </span>
      ))}
    </button>
  )
}
