import { useSyncExternalStore } from 'react'
import { DEFAULT_LEVEL, getViewLevel, otherLevel, setViewLevel, subscribeViewLevel } from '../lib/viewLevel.js'

export function useViewLevel() {
  const level = useSyncExternalStore(subscribeViewLevel, getViewLevel, () => DEFAULT_LEVEL)
  return { level, basic: level === 'basic', setLevel: setViewLevel, toggle: () => setViewLevel(otherLevel(level)) }
}
