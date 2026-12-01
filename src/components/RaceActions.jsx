import Icon from './ui/Icon.jsx'

// Actions d'une régate enregistrée : renommer, dupliquer, sauvegarde JSON, supprimer.
export default function RaceActions({ race, onRename, onDuplicate, onExport, onDelete }) {
  const items = [
    ['edit', 'Renommer', onRename, 'Renommer'],
    ['copy', 'Dupliquer', onDuplicate, 'Dupliquer'],
    ['download', 'Exporter la sauvegarde JSON', onExport, 'Exporter'],
  ]
  return (
    <div className="race-actions">
      {items.map(([icon, label, action, short]) => (
        <button
          key={icon}
          className="icon-btn quiet neutral"
          aria-label={`${label} : ${race.name}`}
          title={label}
          onClick={() => action(race)}
        >
          <Icon name={icon} size={18} />
          <span className="action-label">{short}</span>
        </button>
      ))}
      <button
        className="icon-btn quiet"
        aria-label={`Supprimer ${race.name}`}
        title="Supprimer"
        onClick={() => onDelete(race)}
      >
        <Icon name="trash" size={18} />
        <span className="action-label">Supprimer</span>
      </button>
    </div>
  )
}
