import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAdsConfig, safeUrl } from '../src/lib/ads/config.js'
import { parseConsent, CONSENT_VERSION, CONSENT_MAX_AGE } from '../src/lib/ads/consent.js'

test('publicité : désactivée par défaut', () => {
  const config = resolveAdsConfig({})
  assert.equal(config.enabled, false)
  assert.equal(config.needsConsent, false)
})

test('publicité : régie = consentement requis, sponsor et test = non', () => {
  assert.equal(resolveAdsConfig({ VITE_ADS_ENABLED: 'true' }).needsConsent, true)
  assert.equal(resolveAdsConfig({ VITE_ADS_ENABLED: 'true', VITE_ADS_PROVIDER: 'sponsor' }).needsConsent, false)
  assert.equal(resolveAdsConfig({ VITE_ADS_ENABLED: 'true', VITE_ADS_TEST: 'true' }).needsConsent, false)
})

test('publicité : identifiants invalides écartés', () => {
  const config = resolveAdsConfig({ VITE_ADSENSE_CLIENT: '"><script>', VITE_ADSENSE_SLOT_HOME: 'x', VITE_ADSENSE_SLOT_LIBRARY: '1234567890' })
  assert.equal(config.client, '')
  assert.equal(config.slots.home, '')
  assert.equal(config.slots.library, '1234567890')
  assert.equal(resolveAdsConfig({ VITE_ADSENSE_CLIENT: 'ca-pub-1234567890123456' }).client, 'ca-pub-1234567890123456')
})

test('publicité : adresses du sponsor limitées à https ou à un chemin local', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '')
  assert.equal(safeUrl('http://exemple.fr'), '')
  assert.equal(safeUrl('//exemple.fr/x.png', { allowPath: true }), '')
  assert.equal(safeUrl('/sponsor.png', { allowPath: true }), '/sponsor.png')
  assert.match(safeUrl('https://exemple.fr/'), /^https:\/\/exemple\.fr/)
})

test('consentement : validité, version et expiration à 6 mois', () => {
  const now = 1_800_000_000_000
  const stored = (choice, at, v = CONSENT_VERSION) => JSON.stringify({ v, choice, at })
  assert.equal(parseConsent(stored('granted', now - 1000), now), 'granted')
  assert.equal(parseConsent(stored('denied', now - 1000), now), 'denied')
  assert.equal(parseConsent(stored('granted', now - CONSENT_MAX_AGE - 1), now), null)
  assert.equal(parseConsent(stored('granted', now - 1000, 99), now), null)
  assert.equal(parseConsent(stored('peut-être', now), now), null)
  assert.equal(parseConsent('pas du json', now), null)
  assert.equal(parseConsent(null, now), null)
})

test('sponsor : bandeau et version mobile, adresses filtrées', () => {
  const config = resolveAdsConfig({ VITE_SPONSOR_BANNER: '/b.png', VITE_SPONSOR_BANNER_MOBILE: 'javascript:x' })
  assert.equal(config.sponsor.banner, '/b.png')
  assert.equal(config.sponsor.bannerMobile, '')
})

test('sponsor : mention affichée par défaut, masquable', () => {
  assert.equal(resolveAdsConfig({}).sponsor.showLabel, true)
  assert.equal(resolveAdsConfig({ VITE_SPONSOR_LABEL: 'false' }).sponsor.showLabel, false)
})
