// Nettoyage des textes provenant de fichiers externes (GPX, sauvegardes JSON, cloud).
// React échappe déjà tout ce qui s'affiche ; ces fonctions protègent le reste de la chaîne :
// exports XML, PDF, base de données et usurpation visuelle (caractères de direction du texte).

// Caractères de contrôle C0/C1 (hors tabulation et sauts de ligne) et marques bidirectionnelles
// (U+202A–202E, U+2066–2069, U+200E/F) qui permettent d'inverser l'affichage d'un nom.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g
// eslint-disable-next-line no-control-regex
const LINE_BREAKS = /[\u0000-\u001F\u007F-\u009F]/g

// Nom d'une régate, d'une bouée ou d'un fichier : une seule ligne, longueur bornée.
export const cleanLabel = (value, max = 80) =>
  String(value ?? '')
    .replace(LINE_BREAKS, ' ')
    .replace(CONTROL, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

// Texte libre (notes) : conserve les sauts de ligne et tabulations.
export const cleanNotes = (value, max = 20000) =>
  String(value ?? '')
    .replace(CONTROL, '')
    .slice(0, max)

// Caractères interdits par XML 1.0 (contrôles, demi-paires de substitution, U+FFFE/FFFF).
export const XML_INVALID = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu
export const stripInvalidXml = (value) => String(value).replace(XML_INVALID, '')

// Bornes d'un horodatage JavaScript : au-delà, new Date(t).toISOString() lève une RangeError.
export const MAX_TIME = 8.64e15
export const isTime = (value) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_TIME

// Échappement HTML pour les rares endroits qui construisent du HTML à la main (icônes Leaflet).
export const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
