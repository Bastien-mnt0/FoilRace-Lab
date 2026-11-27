import { useState } from 'react'

export default function ImportZone({ onFiles, busy }) {
  const [over, setOver] = useState(false)

  return (
    <label
      className={`dropzone${over ? ' over' : ''}`}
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
        accept=".gpx"
        multiple
        disabled={busy}
        onChange={(event) => {
          onFiles([...event.target.files])
          event.target.value = ''
        }}
      />
      <strong>{busy ? 'Import en cours…' : 'Importer une trace GPX'}</strong>
      <span>Glissez vos fichiers ici ou cliquez pour les choisir</span>
    </label>
  )
}
