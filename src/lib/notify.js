// Notifications ponctuelles (export réussi, régate supprimée…). Petit store sans dépendance.
let items = []
let nextId = 1
const listeners = new Set()
const emit = () => listeners.forEach((listener) => listener())

export const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const getToasts = () => items

export function dismiss(id) {
  items = items.filter((toast) => toast.id !== id)
  emit()
}

export function notify(message, kind = 'success', duration = 4500) {
  const id = nextId++
  items = [...items.slice(-3), { id, message, kind }]
  emit()
  if (duration) setTimeout(() => dismiss(id), duration)
  return id
}
