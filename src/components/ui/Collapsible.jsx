import { useState } from 'react'
import Icon from './Icon.jsx'

// Panneau repliable : le contenu n'est monté que s'il est ouvert, ce qui évite de calculer
// ou dessiner les analyses avancées tant qu'elles ne sont pas demandées.
export default function Collapsible({ title, hint, badge, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={`fold card${open ? ' open' : ''}`}>
      <button className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fold-title">
          <strong>{title}</strong>
          {hint && <small>{hint}</small>}
        </span>
        {badge && <span className="fold-badge">{badge}</span>}
        <Icon name="chevron-right" size={18} />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  )
}
