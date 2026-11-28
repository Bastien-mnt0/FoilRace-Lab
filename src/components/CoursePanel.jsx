import WindControl from './WindControl.jsx'
import CurrentControl from './CurrentControl.jsx'
import LineControl from './LineControl.jsx'
import CopyCourse from './CopyCourse.jsx'
import Icon from './ui/Icon.jsx'
import RangeInput from './ui/RangeInput.jsx'
import { formatTime } from '../lib/format.js'
import { MAX_ROUNDING_DISTANCE } from '../lib/geometry.js'

export default function CoursePanel({
  race,
  update,
  placing,
  startPlacing,
  time,
  windNow,
  trackStart,
}) {
  const nameOf = (id) => race.marks.find((mark) => mark.id === id)?.name

  const rename = (id, name) =>
    update((current) => ({
      marks: current.marks.map((mark) => (mark.id === id ? { ...mark, name } : mark)),
    }))

  const removeMark = (id) =>
    update((current) => ({
      marks: current.marks.filter((mark) => mark.id !== id),
      course: current.course.filter((step) => step.markId !== id),
    }))

  const setSide = (index, side) =>
    update((current) => ({
      course: current.course.map((step, i) => (i === index ? { ...step, side } : step)),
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
      {race.windSource === 'weather' && race.weather ? (
        <section>
          <h2>Direction du vent</h2>
          <p className="muted">
            Les calculs utilisent la météo historique. Corrigez-la dans l'onglet « Météo » ou
            revenez à votre vent manuel.
          </p>
          <button className="wide" onClick={() => update({ windSource: 'manual' })}>
            Revenir au vent manuel
          </button>
        </section>
      ) : (
        <WindControl race={race} update={update} time={time} windNow={windNow} />
      )}
      <CurrentControl readings={race.current} update={update} time={time} />

      <section>
        <h2>Bouées</h2>
        <CopyCourse raceId={race.id} update={update} />
        <button
          className={placing === 'mark' ? 'primary wide' : 'wide'}
          aria-pressed={placing === 'mark'}
          onClick={() => startPlacing(placing === 'mark' ? null : 'mark')}
        >
          {placing === 'mark' ? 'Terminer le placement' : 'Placer des bouées'}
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
                onClick={() =>
                  update((current) => ({
                    course: [...current.course, { markId: mark.id, side: null }],
                  }))
                }
              >
                + Parcours
              </button>
              <button
                className="danger icon-btn"
                aria-label={`Supprimer ${mark.name}`}
                onClick={() => removeMark(mark.id)}
              >
                <Icon name="x" size={16} />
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
          {race.course.map(({ markId, side }, i) => (
            <li key={`${markId}-${i}`}>
              <span className="badge">{i + 1}</span>
              <span className="grow">{nameOf(markId)}</span>
              <select
                aria-label={`Côté de passage, étape ${i + 1}`}
                value={side ?? ''}
                onChange={(event) => setSide(i, event.target.value || null)}
              >
                <option value="">Côté libre</option>
                <option value="port">Laisser à bâbord</option>
                <option value="starboard">Laisser à tribord</option>
              </select>
              <button
                className="icon-btn"
                aria-label="Monter"
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <Icon name="arrow-up" size={16} />
              </button>
              <button
                className="icon-btn"
                aria-label="Descendre"
                disabled={i === race.course.length - 1}
                onClick={() => move(i, 1)}
              >
                <Icon name="arrow-down" size={16} />
              </button>
              <button
                className="danger icon-btn"
                aria-label="Retirer du parcours"
                onClick={() =>
                  update((current) => ({ course: current.course.filter((_, j) => j !== i) }))
                }
              >
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
        </ol>

        <p className="muted">
          Avec un côté imposé, le contournement est contrôlé (jusqu'à {MAX_ROUNDING_DISTANCE} m de
          la bouée). En côté libre, seule la distance compte.
        </p>

        <label className="field">
          <span>Rayon de validation (côté libre) : {race.radius} m</span>
          <RangeInput
            min="5"
            max="150"
            step="5"
            value={race.radius}
            onChange={(event) => update({ radius: Number(event.target.value) })}
          />
        </label>

        <div className="field">
          <span>
            Signal de départ :{' '}
            {race.startTime !== null
              ? formatTime(race.startTime)
              : race.startLine
                ? 'non réglé'
                : `début de trace (${formatTime(trackStart)})`}
          </span>
          <div className="row">
            <button onClick={() => update({ startTime: Math.round(time) })}>
              Signal au curseur
            </button>
            <button disabled={race.startTime === null} onClick={() => update({ startTime: null })}>
              Réinitialiser
            </button>
          </div>
        </div>
      </section>

      <section>
        <h2>Lignes</h2>
        <LineControl
          title="Ligne de départ"
          kind="startLine"
          line={race.startLine}
          placing={placing}
          startPlacing={startPlacing}
          update={update}
        />
        <LineControl
          title="Ligne d'arrivée"
          kind="finishLine"
          line={race.finishLine}
          placing={placing}
          startPlacing={startPlacing}
          update={update}
        />
        <p className="muted">
          Le sens de franchissement est déduit de la première bouée (départ) et de la dernière
          (arrivée) du parcours.
        </p>
      </section>
    </>
  )
}
