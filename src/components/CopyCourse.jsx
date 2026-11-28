import { useEffect, useState } from 'react'
import { listRaces } from '../lib/storage.js'
import { upgradeRace } from '../lib/race.js'
import { copyCourse } from '../lib/sectors.js'

export default function CopyCourse({ raceId, update }) {
  const [sources, setSources] = useState([])

  useEffect(() => {
    listRaces()
      .then((races) =>
        setSources(
          races
            .filter((race) => race.id !== raceId)
            .map(upgradeRace)
            .filter((race) => race.marks.length || race.startLine || race.finishLine),
        ),
      )
      .catch(() => setSources([]))
  }, [raceId])

  if (!sources.length) return null

  const apply = (id) => {
    const source = sources.find((race) => race.id === id)
    if (source && window.confirm(`Remplacer bouées, parcours et lignes par ceux de « ${source.name} » ?`)) {
      update(copyCourse(source))
    }
  }

  return (
    <label className="field">
      <span>Reprendre le parcours d'une autre régate</span>
      <select value="" onChange={(event) => apply(event.target.value)}>
        <option value="">Choisir…</option>
        {sources.map((race) => (
          <option key={race.id} value={race.id}>
            {race.name}
          </option>
        ))}
      </select>
    </label>
  )
}
