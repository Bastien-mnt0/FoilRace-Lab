import { formatSeconds } from './format.js'

export const MANEUVER_NAMES = {
  tack: { one: 'Virement', many: 'Virements' },
  gybe: { one: 'Empannage', many: 'Empannages' },
}

export const INTERRUPTION_REASONS = {
  gap: 'aucun point pendant plus de 60 s',
  jump: 'saut de position',
  segment: 'nouveau segment GPX',
}

export const recoveryText = (seconds) =>
  seconds === null ? 'Non retrouvée' : formatSeconds(seconds)
