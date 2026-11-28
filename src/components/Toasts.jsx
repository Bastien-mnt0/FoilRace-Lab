import { useSyncExternalStore } from 'react'
import Icon from './ui/Icon.jsx'
import { dismiss, getToasts, subscribe } from '../lib/notify.js'

export default function Toasts() {
  const toasts = useSyncExternalStore(subscribe, getToasts)
  if (!toasts.length) return null
  return (
    <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          <Icon name={toast.kind === 'error' ? 'x' : 'check'} size={18} />
          <span>{toast.message}</span>
          <button className="icon-btn quiet neutral" aria-label="Fermer la notification" onClick={() => dismiss(toast.id)}>
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
