import { useEffect, useRef, useState } from 'react'

// Notes libres de la régate, enregistrées automatiquement (court délai de frappe, enregistrement
// immédiat si l'on change d'onglet ou de page).
export default function NotesField({ notes, update }) {
  const [value, setValue] = useState(notes)
  const pending = useRef(null)
  const saved = useRef(notes)

  useEffect(() => {
    if (value === saved.current) return undefined
    pending.current = value
    const timer = setTimeout(() => {
      saved.current = value
      pending.current = null
      update({ notes: value })
    }, 500)
    return () => clearTimeout(timer)
  }, [value, update])

  useEffect(
    () => () => {
      if (pending.current !== null) update({ notes: pending.current })
    },
    [update],
  )

  return (
    <section className="notes">
      <h3>Notes</h3>
      <textarea
        aria-label="Notes de la régate"
        value={value}
        maxLength={20000}
        rows={5}
        placeholder="Conditions, choix tactiques, points à revoir…"
        onChange={(event) => setValue(event.target.value)}
      />
    </section>
  )
}
