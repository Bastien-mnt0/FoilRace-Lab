import { useSyncExternalStore } from 'react'

const subscribe = (callback) => {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

export const useHashRoute = () => useSyncExternalStore(subscribe, () => window.location.hash)
