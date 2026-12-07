import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePromoConfig, resolveLabel, safeUrl } from '../src/lib/promo/config.js'

test('encart : désactivé par défaut', () => {
  assert.equal(resolvePromoConfig({}).enabled, false)
  assert.equal(resolvePromoConfig({ VITE_ADS_ENABLED: 'true' }).enabled, true)
})

test('encart : adresses limitées à https ou à un chemin local', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '')
  assert.equal(safeUrl('http://exemple.fr'), '')
  assert.equal(safeUrl('//exemple.fr/x.png', { allowPath: true }), '')
  assert.equal(safeUrl('/bandeau.png', { allowPath: true }), '/bandeau.png')
  assert.match(safeUrl('https://exemple.fr/'), /^https:\/\/exemple\.fr/)
})

test('encart : bandeau et version mobile, adresses filtrées', () => {
  const config = resolvePromoConfig({ VITE_SPONSOR_BANNER: '/b.png', VITE_SPONSOR_BANNER_MOBILE: 'javascript:x' })
  assert.equal(config.sponsor.banner, '/b.png')
  assert.equal(config.sponsor.bannerMobile, '')
})

test('encart : mention par défaut, masquable ou personnalisée', () => {
  assert.match(resolveLabel(undefined), /autre projet/)
  assert.equal(resolveLabel('false'), '')
  assert.equal(resolveLabel('Partenaire'), 'Partenaire')
})
