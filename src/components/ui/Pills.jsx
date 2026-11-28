// Sélecteur segmenté : sous-navigation d'une section, défilante sur petit écran.
export default function Pills({ items, value, onChange, label }) {
  return (
    <div className="pills" role="tablist" aria-label={label}>
      {items.map(([key, text]) => (
        <button
          key={key}
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
