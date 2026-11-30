import { useState } from 'react'
import Icon from './ui/Icon.jsx'
import { EXPORTS, PRIVACY_NOTE, exportRace } from '../lib/files.js'
import { notify } from '../lib/notify.js'

// Exports GPX / CSV / JSON d'une régate ouverte dans l'analyse.
export default function ExportButtons({ race, result }) {
  const [busy, setBusy] = useState('')

  const run = async (kind) => {
    setBusy(kind)
    try {
      const fileName = await exportRace(kind, race, { result })
      notify(`Export ${EXPORTS[kind].label} terminé : ${fileName}. ${PRIVACY_NOTE}`, 'success', 9000)
    } catch (failure) {
      console.error(failure)
      notify(`L’export ${EXPORTS[kind].label} a échoué.`, 'error')
    }
    setBusy('')
  }

  const titles = {
    gpx: 'Trace GPS originale (coordonnées et horodatages, données personnelles)',
    csv: 'Données GPS : position, heure, vitesse, cap (données personnelles)',
    json: 'Sauvegarde complète, restaurable dans FoilRace Lab (positions, heures et notes)',
  }

  return (
    <>
      {Object.entries(EXPORTS).map(([kind, { label }]) => (
        <button key={kind} disabled={Boolean(busy)} title={titles[kind]} onClick={() => run(kind)}>
          <Icon name="download" size={16} />
          {busy === kind ? 'Export…' : label}
        </button>
      ))}
    </>
  )
}
