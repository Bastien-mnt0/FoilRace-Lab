import { useEffect, useState } from 'react'
import { getRace, listRaceHeads } from '../lib/storage.js'
import { upgradeRace } from '../lib/race.js'
import { copyCourse } from '../lib/sectors.js'
import { askConfirm } from '../lib/dialog.js'

export default function CopyCourse({ raceId, update }) {
  const [sources, setSources] = useState([])

  useEffect(() => {
    listRaceHeads()
      .then((races) => setSources(races.filter((race) => race.id !== raceId && race.hasCourse)))
      .catch(() => setSources([]))
  }, [raceId])

  if (!sources.length) return null

  const apply = async (id) => {
    const head = sources.find((race) => race.id === id)
    if (!head) return
    const source = await getRace(id).then((race) => race && upgradeRace(race), () => null)
    if (!source) return
    if (
      (await askConfirm({
        title: 'Copier ce parcours ?',
        message: `Les bouées, le parcours et les lignes seront remplacés par ceux de « ${source.name} ».`,
        confirm: 'Remplacer',
        danger: true,
      }))
    ) {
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
