import { KNOTS_PER_MS } from './geo.js'

const decimal = (value, digits) =>
  value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

const missing = (value) => value === null || value === undefined || !Number.isFinite(value)

export const formatSpeed = (ms) => (missing(ms) ? '—' : `${decimal(ms * KNOTS_PER_MS, 1)} nd`)

export const formatDistance = (meters) => {
  if (missing(meters)) return '—'
  return meters < 1000 ? `${decimal(meters, 0)} m` : `${decimal(meters / 1000, 2)} km`
}

export const formatDuration = (seconds) => {
  if (missing(seconds)) return '—'
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${m}:${s}` : `${m}:${s}`
}

export const formatDate = (t) =>
  new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

export const formatTime = (t) => new Date(t).toLocaleTimeString('fr-FR')

export const formatClock = (t) =>
  new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

// Sépare « 12,3 nd » en { number: '12,3', unit: 'nd' } pour afficher l'unité en petit.
// Renvoie null pour les autres valeurs (durées, textes, angles) qui restent affichées telles quelles.
const UNIT_PATTERN = /^([+−=-]?\s?[\d  .,]*\d)\s?(nd|km|mm|m|s|%|°C)$/
export const splitUnit = (text) => {
  const match = UNIT_PATTERN.exec(text)
  return match ? { number: match[1], unit: match[2] } : null
}

export const formatAngle = (deg) => (missing(deg) ? '—' : `${Math.round(deg) % 360}°`)

export const formatPercent = (ratio) => (missing(ratio) ? '—' : `${Math.round(ratio * 100)} %`)

export const formatSeconds = (seconds) =>
  missing(seconds) ? '—' : `${decimal(seconds, seconds < 100 ? 1 : 0)} s`

export const formatLoss = (meters) => {
  if (missing(meters)) return '—'
  return meters < -0.5 ? `gain ${formatDistance(-meters)}` : formatDistance(Math.max(0, meters))
}

export const formatNumber = (value, digits = 1) => (missing(value) ? '—' : decimal(value, digits))

export const formatDelta = (value, format) => {
  if (missing(value)) return '—'
  const text = format(Math.abs(value))
  if (text === format(0)) return `= ${text}`
  return `${value > 0 ? '+' : '−'}${text}`
}
