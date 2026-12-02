// Suivi des squelettes affichés à l'écran, pour la continuité : quand un squelette en remplace un autre
// (chargement du module d'une page, puis lecture de ses données), le second apparaît tout de suite
// au lieu de repartir de zéro (sinon : squelette, vide, squelette).

let visible = 0
let hiddenAt = -Infinity

export const skeletonShown = () => {
  visible += 1
}
export const skeletonHidden = () => {
  visible = Math.max(0, visible - 1)
  hiddenAt = performance.now()
}

// Vrai si un squelette est à l'écran, ou vient de l'être (même commit React), ou si le squelette de
// démarrage (index.html / App.jsx) est déjà affiché.
export const skeletonOnScreen = () =>
  visible > 0 ||
  performance.now() - hiddenAt < 150 ||
  (document.documentElement.classList.contains('sk-on') && Boolean(document.querySelector('.boot-shell')))
