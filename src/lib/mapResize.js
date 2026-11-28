import L from 'leaflet'

// Garde la carte Leaflet alignée avec son conteneur, sans à-coups sur mobile.
// - ignore les variations de moins de 2 px (barre d'URL, sous-pixels) ;
// - regroupe les changements dans une seule image d'animation ;
// - si seule la hauteur change, la carte reste ancrée en haut à gauche au lieu de
//   se recentrer (c'est ce recentrage qui donnait l'impression que la carte « saute »).
export function watchMapSize(map, element) {
  let width = element.clientWidth
  let height = element.clientHeight
  let frame = 0
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const nextWidth = element.clientWidth
      const nextHeight = element.clientHeight
      if (Math.abs(nextWidth - width) < 2 && Math.abs(nextHeight - height) < 2) return
      const sameWidth = Math.abs(nextWidth - width) < 2
      width = nextWidth
      height = nextHeight
      map.invalidateSize({ animate: false, pan: !sameWidth })
    })
  })
  observer.observe(element)
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
  }
}

// Écran tactile : un doigt fait défiler la page, deux doigts déplacent la carte.
// Évite le piège classique où la carte capture le défilement de la page.
export const isTouchDevice = () => L.Browser.mobile || window.matchMedia('(pointer: coarse)').matches
