import { useSyncExternalStore } from 'react'
import { getAuthState, subscribeAuth } from '../lib/cloud/auth.js'
import { getSyncState, subscribeSync } from '../lib/cloud/manager.js'
import { getSettings, subscribeSettings } from '../lib/cloud/settings.js'

export const useAuth = () => useSyncExternalStore(subscribeAuth, getAuthState)
export const useSync = () => useSyncExternalStore(subscribeSync, getSyncState)
export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings)
