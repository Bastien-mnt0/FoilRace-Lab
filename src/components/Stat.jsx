import { splitUnit } from '../lib/format.js'

// Une mesure : libellé discret, valeur en chiffres tabulaires, unité en retrait.
export default function Stat({ label, value, hint }) {
  const parts = typeof value === 'string' ? splitUnit(value) : null

  return (
    <div className="stat" title={hint}>
      <span>{label}</span>
      <strong>
        {parts ? (
          <>
            {parts.number}
            <small>{parts.unit}</small>
          </>
        ) : (
          value
        )}
      </strong>
    </div>
  )
}
