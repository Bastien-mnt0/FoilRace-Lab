import { useEffect, useRef, useState } from 'react'
import GoogleButton from './GoogleButton.jsx'
import SyncBadge from './SyncBadge.jsx'
import Icon from '../ui/Icon.jsx'
import { useAuth, useSync } from '../../hooks/useCloud.js'
import { logout } from '../../lib/cloud/logout.js'

export function Avatar({ user, size = 34 }) {
  const [failed, setFailed] = useState(false)
  const initial = (user.name || user.email || '?').trim().charAt(0).toUpperCase()
  return user.photo && !failed ? (
    <img className="avatar" src={user.photo} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  ) : (
    <span className="avatar fallback" style={{ width: size, height: size }} aria-hidden="true">
      {initial}
    </span>
  )
}

// Barre du haut : bouton de connexion, ou avatar avec menu (compte, bibliothèque, état de synchro, déconnexion).
export default function AccountMenu() {
  const { status, user } = useAuth()
  const { leaving } = useSync()
  const [open, setOpen] = useState(false)
  const root = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (status === 'disabled') return null
  if (status === 'loading') return <span className="account-skeleton" aria-hidden="true" />
  if (status === 'signed-out') return <GoogleButton className="small" />

  return (
    <div className="account-menu" ref={root}>
      <button type="button" className="account-trigger" aria-haspopup="menu" aria-expanded={open} aria-label={`Compte de ${user.name}`} onClick={() => setOpen(!open)}>
        <Avatar user={user} />
      </button>
      {open && (
        <div className="account-pop" role="menu">
          <div className="account-id">
            <Avatar user={user} size={44} />
            <div>
              <strong>{user.name}</strong>
              <small>{user.email}</small>
            </div>
          </div>
          <SyncBadge detail />
          <a role="menuitem" href="#/library" onClick={() => setOpen(false)}>
            <Icon name="library" size={18} /> Bibliothèque
          </a>
          <a role="menuitem" href="#/account" onClick={() => setOpen(false)}>
            <Icon name="user" size={18} /> Mon compte
          </a>
          <button type="button" role="menuitem" disabled={leaving} onClick={() => { setOpen(false); logout() }}>
            <Icon name="logout" size={18} /> {leaving ? 'Déconnexion…' : 'Se déconnecter'}
          </button>
        </div>
      )}
    </div>
  )
}
