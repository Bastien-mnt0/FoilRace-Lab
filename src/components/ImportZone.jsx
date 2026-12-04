import { useState } from 'react'
import Icon from './ui/Icon.jsx'
import { importAccept } from '../lib/fileRead.js'

// variant « zone » : grande zone de dépôt (accueil vide)
// variant « button » : bouton prominent compact (journal déjà rempli)
// Le champ fichier recouvre toute la zone (invisible) : le toucher l'atteint directement, ce qui garantit l'ouverture
// du sélecteur de fichiers iOS sur une vraie interaction. Le glisser-déposer reste un bonus sur ordinateur.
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
        accept={importAccept()}
        multiple
        disabled={busy}
        aria-label={variant === 'button' ? 'Importer un fichier GPX ou une sauvegarde JSON' : 'Importer une trace GPX'}
        onChange={(event) => {
          const input = event.target
          const files = [...input.files]
          // Le champ n'est vidé qu'une fois les fichiers traités : sur iOS, le vider plus tôt peut rendre
          // illisible un fichier iCloud encore en cours de téléchargement.
          Promise.resolve(onFiles(files)).finally(() => {
            input.value = ''
          })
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
            <span className="import-hint-pointer">Glissez vos fichiers ici ou cliquez pour les choisir</span>
            <span className="import-hint-touch">Touchez pour choisir un fichier GPX dans l’app Fichiers</span>
          </span>
        </>
      )}
    </label>
  )
}
