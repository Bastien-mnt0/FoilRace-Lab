import { escapeHtml } from './text.js'
import { formatSeconds, formatSpeed, formatTime, formatPercent } from './format.js'
import { CONFIDENCE_LABELS } from './falls.js'

// Contenu des bulles de la carte (HTML, toutes les valeurs sont échappées).
export function fallPopup(event) {
  const rows = [
    ['Heure', formatTime(event.t)],
    ['Vitesse avant', formatSpeed(event.reference)],
    ['Vitesse minimale', formatSpeed(event.minimum)],
    ['Perte', `${formatSpeed(event.loss)} (${formatPercent(event.lossRatio)})`],
    ['Récupération', event.recovery === null ? 'non retrouvée' : formatSeconds(event.recovery)],
  ]
  return `<div class="event-pop"><strong>${escapeHtml(event.label)}</strong>${
    event.contextText ? `<small>pendant ${escapeHtml(event.contextText)}</small>` : ''
  }<dl>${rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl><small>Confiance : ${escapeHtml(
    CONFIDENCE_LABELS[event.confidence],
  )}</small></div>`
}

export function maneuverPopup(row) {
  const rows = [
    ['Heure', formatTime(row.t)],
    ['Durée', formatSeconds(row.duration)],
    ['Avant', formatSpeed(row.speedBefore)],
    ['Minimale', formatSpeed(row.minSpeed)],
    ['Après', formatSpeed(row.speedAfter)],
  ]
  return `<div class="event-pop"><strong>${escapeHtml(row.event.label)}</strong><dl>${rows
    .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
    .join('')}</dl></div>`
}

export function speedPopup(speedMs, t) {
  return `<div class="event-pop"><strong>${escapeHtml(formatSpeed(speedMs))}</strong><small>${escapeHtml(formatTime(t))}</small></div>`
}
