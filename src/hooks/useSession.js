import { useSyncExternalStore } from 'react'
import { getSession, subscribeSession } from '../lib/session.js'

// { phase: 'booting' | 'gate' | 'guest' | 'account', uid }
export const useSession = () => useSyncExternalStore(subscribeSession, getSession)
