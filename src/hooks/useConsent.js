import { useSyncExternalStore } from 'react'
import { getConsentSnapshot, subscribeConsent } from '../lib/ads/consent.js'

export const useConsent = () => useSyncExternalStore(subscribeConsent, getConsentSnapshot, getConsentSnapshot)
