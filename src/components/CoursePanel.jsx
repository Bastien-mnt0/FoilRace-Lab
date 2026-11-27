import WindControl from './WindControl.jsx'
import { formatTime } from '../lib/format.js'

export default function CoursePanel({ race, update, placing, setPlacing, time, trackStart }) {
  const nameOf = (id) => race.marks.find((mark) => mark.id === id)?.name

  const rename = (id, name) =>
    update((current) => ({
      marks: current.marks.map((mark) => (mark.id === id ? { ...mark, name } : mark)),
    }))

  const removeMark = (id) =>
    update((current) => ({
      marks: current.marks.filter((mark) => mark.id !== id),
      course: current.course.filter((step) => step !== id),
    }))

  const move = (index, delta) =>
    update((current) => {
      const course = [...current.course]
      const [step] = course.splice(index, 1)
      course.splice(index + delta, 0, step)
      return { course }
    })

  return (
    <>
      <WindControl wind={race.wind} onChange={(wind) => update({ wind })} />

      <section>
        <h2>Bouées</h2>
        <button
          className={placing ? 'primary wide' : 'wide'}
          aria-pressed={placing}
          onClick={() => setPlacing(!placing)}
        >
          {placing ? 'Terminer le placement' : 'Placer des bouées'}
        </button>
        {race.marks.length === 0 && <p className="muted">Aucune bouée placée.</p>}
        <ol className="list">
          {race.marks.map((mark, i) => (
            <li key={mark.id}>
              <span className="badge">{i + 1}</span>
              <input
                aria-label={`Nom de la bouée ${i + 1}`}
                value={mark.name}
                maxLength={40}
                onChange={(event) => rename(mark.id, event.target.value)}
              />
              <button
                title="Ajouter au parcours"
                onClick={() => update((current) => ({ course: [...current.course, mark.id] }))}
              >
                + Parcours
              </button>
              <button className="danger" aria-label={`Supprimer ${mark.name}`} onClick={() => removeMark(mark.id)}>
                ✕
              </button>
            </li>
          ))}
        </ol>
        {race.marks.length > 0 && <p className="muted">Faites glisser une bouée pour l'ajuster.</p>}
      </section>

      <section>
        <h2>Parcours</h2>
        {race.course.length === 0 && (
          <p className="muted">
            Ajoutez les bouées dans l'ordre de passage. Une bouée peut être ajoutée plusieurs fois.
          </p>
        )}
        <ol className="list">
          {race.course.map((id, i) => (
            <li key={`${id}-${i}`}>
              <span className="badge">{i + 1}</span>
              <span className="grow">{nameOf(id)}</span>
              <button aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button aria-label="Descendre" disabled={i === race.course.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button
                className="danger"
                aria-label="Retirer du parcours"
                onClick={() =>
                  update((current) => ({ course: current.course.filter((_, j) => j !== i) }))
                }
              >
                ✕
              </button>
            </li>
          ))}
        </ol>

        <label className="field">
          <span>Rayon de validation : {race.radius} m</span>
          <input
            type="range"
            min="5"
            max="150"
            step="5"
            value={race.radius}
            onChange={(event) => update({ radius: Number(event.target.value) })}
          />
        </label>

        <div className="field">
          <span>
            Départ : {race.startTime === null ? `début de trace (${formatTime(trackStart)})` : formatTime(race.startTime)}
          </span>
          <div className="row">
            <button onClick={() => update({ startTime: Math.round(time) })}>
              Départ au curseur
            </button>
            <button disabled={race.startTime === null} onClick={() => update({ startTime: null })}>
              Réinitialiser
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
