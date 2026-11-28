// Boîtes de dialogue de l'application (remplacent prompt() et confirm() du navigateur).
// Chaque appel renvoie une promesse : le texte saisi (ou null), ou true/false.
let current = null
const queue = []
const listeners = new Set()
const emit = () => listeners.forEach((listener) => listener())

export const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const getDialog = () => current

const next = () => {
  current = queue.shift() ?? null
  emit()
}

const open = (spec) =>
  new Promise((resolve) => {
    const dialog = { ...spec, resolve: (value) => { resolve(value); next() } }
    if (current) queue.push(dialog)
    else {
      current = dialog
      emit()
    }
  })

export const askText = ({ title, label, value = '', confirm = 'Enregistrer', maxLength = 80 }) =>
  open({ kind: 'text', title, label, value, confirm, maxLength })

export const askConfirm = ({
  title,
  message,
  confirm = 'Confirmer',
  cancel = 'Annuler',
  danger = false,
}) => open({ kind: 'confirm', title, message, confirm, cancel, danger })
