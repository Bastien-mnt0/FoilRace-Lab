import { useState } from 'react'
import Icon from './ui/Icon.jsx'

// variant « zone » : grande zone de dépôt (accueil vide)
// variant « button » : bouton prominent compact (journal déjà rempli)
export default function ImportZone({ onFiles, busy, variant = 'zone' }) {
  const [over, setOver] = useState(false)

  const label = busy ? 'Import en cours…' : variant === 'button' ? 'Importer un GPX ou JSON' : 'Importer une trace GPX'

  return (
    <label
      className={`import ${variant}${variant === 'button' ? ' btn primary' : ''}${over ? ' over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        if (!busy) onFiles([...event.dataTransfer.files])
      }}
    >
      <input
        type="file"
        accept=".gpx,.json,application/json"
        multiple
        disabled={busy}
        onChange={(event) => {
          onFiles([...event.target.files])
          event.target.value = ''
        }}
      />
      {variant === 'button' ? (
        <>
          <Icon name="upload" size={18} />
          <span>{label}</span>
        </>
      ) : (
        <>
          <span className="import-icon">
            <Icon name="upload" size={22} />
          </span>
          <span className="import-text">
            <strong>{label}</strong>
            <span>Glissez vos fichiers ici ou cliquez pour les choisir</span>
          </span>
        </>
      )}
    </label>
  )
}
