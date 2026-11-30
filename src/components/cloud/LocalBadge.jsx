import Icon from '../ui/Icon.jsx'

// Rappel permanent en mode « sans compte » : les données restent sur cet appareil, sans synchronisation.
export default function LocalBadge() {
  return (
    <span className="local-badge" title="Utilisation sans compte : vos régates sont enregistrées uniquement sur cet appareil et ne sont pas synchronisées.">
      <Icon name="cloud-off" size={16} />
      <span>Données locales · non synchronisées</span>
    </span>
  )
}
