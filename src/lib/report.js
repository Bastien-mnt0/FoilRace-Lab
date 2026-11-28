import { splitParts } from './track.js'
import { summarizeManeuvers, rankManeuvers, RULES } from './maneuvers.js'
import { SOURCES, weatherSummary, windOrigin } from './weather.js'
import { buildInsights } from './insights.js'
import { qualityLevel } from './quality.js'
import { distance } from './geo.js'
import { MANEUVER_NAMES, recoveryText } from './labels.js'
import {
  formatAngle,
  formatDate,
  formatDistance,
  formatDuration,
  formatLoss,
  formatNumber,
  formatSeconds,
  formatSpeed,
  formatTime,
} from './format.js'

const PAGE = { width: 595.28, height: 841.89, margin: 42 }
const CONTENT = PAGE.width - PAGE.margin * 2
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'

export const printable = (value) =>
  String(value)
    .replace(/[  -​ ]/g, ' ')
    .replace(/→/g, '>')
    .replace(/−/g, '-')
    .replace(/[\n\r\t]/g, ' ')
    .replace(/./gu, (char) => {
      const code = char.codePointAt(0)
      return (code >= 32 && code < 127) || (code >= 160 && code <= 255) || WIN_ANSI_EXTRA.includes(char)
        ? char
        : '?'
    })

async function createWriter({ PDFDocument, StandardFonts, rgb }, title) {
  const document = await PDFDocument.create()
  document.setTitle(title)
  const regular = await document.embedFont(StandardFonts.Helvetica)
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  const color = (hex) =>
    rgb(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255))
  let page
  let y

  const addPage = () => {
    page = document.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - PAGE.margin
  }
  const ensure = (height) => {
    if (y - height < PAGE.margin + 14) addPage()
  }
  const wrap = (text, font, size, width) => {
    const lines = []
    let line = ''
    for (let word of printable(text).split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next
        continue
      }
      if (line) lines.push(line)
      while (font.widthOfTextAtSize(word, size) > width) {
        let cut = word.length - 1
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut -= 1
        lines.push(word.slice(0, cut))
        word = word.slice(cut)
      }
      line = word
    }
    lines.push(line)
    return lines
  }
  const text = (value, { size = 9.5, strong = false, tone = '#17212e', indent = 0, gap = 4 } = {}) => {
    const font = strong ? bold : regular
    for (const line of wrap(value, font, size, CONTENT - indent)) {
      ensure(size * 1.4)
      y -= size * 1.35
      page.drawText(line, { x: PAGE.margin + indent, y, size, font, color: color(tone) })
    }
    y -= gap
  }
  const heading = (value) => {
    ensure(70)
    y -= 8
    text(value, { size: 13, strong: true, tone: '#0b4f8a', gap: 5 })
  }
  const table = (rows, widths) => {
    const total = widths.reduce((a, b) => a + b, 0)
    const columns = widths.map((width) => (width / total) * CONTENT)
    const cells = rows.map((row, r) =>
      row.map((value, c) => wrap(value, r ? regular : bold, 8, columns[c] - 8)),
    )
    const heights = cells.map((row) => Math.max(...row.map((lines) => lines.length)) * 10.5 + 6)
    const draw = (r) => {
      let x = PAGE.margin
      cells[r].forEach((lines, c) => {
        page.drawRectangle({
          x, y: y - heights[r], width: columns[c], height: heights[r],
          borderWidth: 0.5, borderColor: color('#b8c7d9'),
          ...(r === 0 && { color: color('#e6f0fa') }),
        })
        lines.forEach((line, i) =>
          page.drawText(line, {
            x: x + 4, y: y - 11 - i * 10.5, size: 8, font: r ? regular : bold, color: color('#17212e'),
          }),
        )
        x += columns[c]
      })
      y -= heights[r]
    }
    ensure(heights[0] + (heights[1] ?? 0))
    draw(0)
    for (let r = 1; r < rows.length; r += 1) {
      if (y - heights[r] < PAGE.margin + 14) {
        addPage()
        draw(0)
      }
      draw(r)
    }
    y -= 8
  }
  const reserve = (height) => {
    ensure(height)
    y -= height
    return { page, x: PAGE.margin, y, width: CONTENT, height }
  }
  const save = async () => {
    const pages = document.getPages()
    pages.forEach((item, i) =>
      item.drawText(`FoilRace Lab - ${i + 1}/${pages.length}`, {
        x: PAGE.width - PAGE.margin - 80, y: 20, size: 7.5, font: regular, color: color('#64748b'),
      }),
    )
    return document.save()
  }

  addPage()
  return { text, heading, table, reserve, save, color, font: regular }
}

function drawMap(writer, race, result) {
  const { page, x, y, width, height } = writer.reserve(300)
  const { samples, analysis, maneuvers } = result
  const { color, font } = writer
  const points = [
    ...samples,
    ...race.marks,
    ...[race.startLine, race.finishLine].filter(Boolean).flatMap((line) => [line.a, line.b]),
  ]
  const latitude = samples[0].lat
  const longitude = samples[0].lon
  const scaleX = Math.cos((latitude * Math.PI) / 180)
  const flat = (point) => ({
    x: (point.lon - longitude) * scaleX * 111195,
    y: (point.lat - latitude) * 111195,
  })
  const extent = points.map(flat).reduce(
    (box, p) => ({
      left: Math.min(box.left, p.x), right: Math.max(box.right, p.x),
      bottom: Math.min(box.bottom, p.y), top: Math.max(box.top, p.y),
    }),
    { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity },
  )
  const scale = Math.min(
    (width - 40) / (extent.right - extent.left || 1),
    (height - 40) / (extent.top - extent.bottom || 1),
  )
  const project = (point) => {
    const p = flat(point)
    return {
      x: x + width / 2 + (p.x - (extent.left + extent.right) / 2) * scale,
      y: y + height / 2 + (p.y - (extent.bottom + extent.top) / 2) * scale,
    }
  }
  const line = (a, b, tone, thickness) =>
    page.drawLine({ start: project(a), end: project(b), color: color(tone), thickness })

  page.drawRectangle({ x, y, width, height, color: color('#f4f8fc') })
  const step = Math.max(1, Math.floor(samples.length / 2000))
  const toPoint = ([lat, lon]) => ({ lat, lon })
  const drawTrack = (list, tone, thickness) => {
    for (const part of splitParts(list).filter(Boolean)) {
      const kept = part.filter((_, i) => i % step === 0 || i === part.length - 1).map(toPoint)
      for (let i = 1; i < kept.length; i += 1) line(kept[i - 1], kept[i], tone, thickness)
    }
  }
  drawTrack(samples, '#a8b7c9', 0.8)
  drawTrack(samples.filter((s) => s.t >= analysis.start && s.t <= analysis.end), '#0369a1', 1.4)
  if (race.startLine) line(race.startLine.a, race.startLine.b, '#16a34a', 2.5)
  if (race.finishLine) line(race.finishLine.a, race.finishLine.b, '#db2777', 2.5)
  for (const maneuver of maneuvers ?? []) {
    const sample = samples.find((item) => item.t >= maneuver.t)
    page.drawCircle({ ...project(sample), size: 2.5, color: color(maneuver.type === 'tack' ? '#ea580c' : '#7c3aed') })
  }
  race.marks.forEach((mark, i) => {
    const position = project(mark)
    page.drawCircle({ ...position, size: 6, color: color('#0f172a') })
    page.drawText(String(i + 1), {
      x: position.x - 2.2 * String(i + 1).length, y: position.y - 2.6, size: 7.5, font, color: color('#ffffff'),
    })
  })
  const nice = [10, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000]
  const bar = nice.filter((value) => value * scale <= 120).at(-1) ?? 10
  page.drawLine({ start: { x: x + 12, y: y + 14 }, end: { x: x + 12 + bar * scale, y: y + 14 }, thickness: 2, color: color('#0f172a') })
  page.drawText(printable(formatDistance(bar)), { x: x + 12, y: y + 19, size: 8, font, color: color('#0f172a') })
  page.drawLine({ start: { x: x + width - 18, y: y + height - 34 }, end: { x: x + width - 18, y: y + height - 12 }, thickness: 1.5, color: color('#0f172a') })
  page.drawText('N', { x: x + width - 21, y: y + height - 45, size: 9, font, color: color('#0f172a') })
}

export async function buildReport(pdf, race, result) {
  const writer = await createWriter(pdf, `Rapport de course : ${printable(race.name)}`)
  const { text, heading, table } = writer
  const { analysis, stats, sails, maneuvers, sectors, quality, warnings, water } = result
  const muted = { size: 8, tone: '#475569' }

  text(race.name, { size: 20, strong: true, tone: '#0b4f8a' })
  text(`Rapport de course - ${formatDate(race.date)} - analyse de ${formatTime(analysis.start)} à ${formatTime(analysis.end)}`)
  text(
    analysis.legs.length === 0
      ? 'Aucun parcours défini.'
      : analysis.completed
        ? 'Parcours complet : tous les contrôles demandés sont validés.'
        : 'Parcours non validé en totalité : le bilan va jusqu’à la fin de la trace.',
  )

  heading('Carte de la régate')
  drawMap(writer, race, result)
  text('Tracé vectoriel sans fond cartographique. Bleu : fenêtre analysée ; gris : reste de la trace ; vert : départ ; rose : arrivée ; points orange : virements ; violets : empannages ; ronds numérotés : bouées.', muted)
  if (race.marks.length) text(race.marks.map((mark, i) => `${i + 1} = ${mark.name}`).join(' ; '), muted)

  heading('Statistiques principales')
  table(
    [
      ['Indicateur', 'Valeur', 'Indicateur', 'Valeur'],
      ['Durée', formatDuration(stats.duration), 'Distance', formatDistance(stats.distance)],
      ['Vitesse moyenne', formatSpeed(stats.averageSpeed), 'Vitesse maximale (3 s)', formatSpeed(stats.maxSpeed)],
      ['Meilleure moyenne 10 s', formatSpeed(stats.best10), 'Temps en mouvement', formatDuration(stats.moving)],
      ['VMG moyenne au près', formatSpeed(sails?.upwind.vmg), 'VMG moyenne au portant', formatSpeed(sails?.downwind.vmg)],
      ...(water ? [['Distance surface', formatDistance(water.distance), 'Moyenne surface', formatSpeed(water.averageSpeed)]] : []),
    ],
    [3, 2, 3, 2],
  )

  heading('Conditions météo')
  text(`Vent utilisé dans les calculs : ${windOrigin(race)}. Courant : ${race.current.length ? 'valeurs saisies manuellement' : 'non saisi'}.`)
  if (!race.weather) {
    text('Aucune donnée météo historique récupérée.')
  } else {
    const weather = race.weather
    const summary = weatherSummary(weather, analysis.start, analysis.end)
    text(`Source : ${SOURCES[weather.source].label}. Récupérée le ${formatDate(weather.fetchedAt)}.`)
    text(SOURCES[weather.source].precision, muted)
    text(`Position demandée : ${weather.requested.lat}, ${weather.requested.lon}${weather.grid ? ` ; point de grille : ${weather.grid.lat.toFixed(2)}, ${weather.grid.lon.toFixed(2)}` : ''}. ${summary.corrected ? 'Des valeurs ont été corrigées ou ajoutées manuellement.' : 'Aucune correction manuelle.'}`, muted)
    const shown = summary.timeline.length > 12
      ? summary.timeline.filter((_, i, all) => i % Math.ceil(all.length / 11) === 0 || i === all.length - 1)
      : summary.timeline
    table(
      [
        ['Heure', 'Direction', 'Vent', 'Rafales', 'Température', 'Pluie de l’intervalle'],
        ...shown.map((row) => [
          formatTime(row.t), formatAngle(row.direction), formatSpeed(row.speed), formatSpeed(row.gusts),
          `${formatNumber(row.temperature)} °C`, `${formatNumber(row.precipitation)} mm`,
        ]),
      ],
      [3, 2, 2, 2, 2, 3],
    )
    text(`Rafale maximale des intervalles couvrant la course : ${formatSpeed(summary.maxGusts)}. Pluie estimée au prorata : ${formatNumber(summary.precipitation, 2)} mm. Direction, vent et température interpolés entre les relevés.`, muted)
    text('Weather data by Open-Meteo.com (https://open-meteo.com/), licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Valeurs converties et interpolées.', muted)
  }

  if (sectors.length) {
    heading('Secteurs')
    table(
      [
        ['Secteur', 'Temps', 'Distance', 'Vitesse moy.', 'VMG bouée', 'VMG vent nette'],
        ...sectors.map((sector) =>
          sector.valid
            ? [
                `${sector.label}${sector.interrupted ? ' (GPS incomplet)' : ''}`,
                formatDuration(sector.time), formatDistance(sector.distance), formatSpeed(sector.averageSpeed),
                formatSpeed(sector.vmgMark),
                sector.vmgWind === null ? '—' : `${formatSpeed(Math.abs(sector.vmgWind))} ${sector.vmgWind >= 0 ? 'au vent' : 'sous le vent'}`,
              ]
            : [sector.label, 'Non validé', '—', '—', '—', '—'],
        ),
      ],
      [4, 2, 2, 2, 2, 3],
    )
  }

  heading('Analyse des manœuvres')
  if (!maneuvers) text('Analyse impossible : direction du vent non configurée.')
  else if (!maneuvers.length) text('Aucune manœuvre détectée dans la fenêtre analysée.')
  else {
    table(
      [
        ['Type', 'Nombre', 'Durée moy.', 'Perte moy.', 'Relance moy.', 'Sans relance'],
        ...Object.entries(MANEUVER_NAMES).map(([type, name]) => {
          const s = summarizeManeuvers(maneuvers, type)
          return [name.many, s.count, formatSeconds(s.duration), formatLoss(s.distanceLost), formatSeconds(s.recovery), s.unrecovered]
        }),
      ],
      [3, 2, 2, 2, 2, 2],
    )
    const ranked = Object.entries(MANEUVER_NAMES).flatMap(([type, name]) => {
      const { best, worst } = rankManeuvers(maneuvers, type)
      return [
        ...best.map((item) => [name.one, 'Plus efficace', formatTime(item.t), formatLoss(item.distanceLost)]),
        ...worst.map((item) => [name.one, 'Moins efficace', formatTime(item.t), formatLoss(item.distanceLost)]),
      ]
    })
    if (ranked.length) table([['Type', 'Classement', 'Heure', 'Distance perdue'], ...ranked], [3, 3, 3, 3])
    table(
      [
        ['Heure', 'Type', 'Durée', 'V. avant', 'V. après', 'V. min', 'Perte', 'Relance'],
        ...maneuvers.map((item) => [
          `${formatTime(item.t)}${item.uncertain ? ' *' : ''}`, MANEUVER_NAMES[item.type].one,
          formatSeconds(item.duration), formatSpeed(item.speedBefore), formatSpeed(item.speedAfter),
          formatSpeed(item.minSpeed), formatLoss(item.distanceLost), recoveryText(item.recovery),
        ]),
      ],
      [3, 3, 2, 2.3, 2.3, 2.3, 2.3, 2.6],
    )
    text(`* mesure incertaine, exclue du classement. Relance : retour à ${RULES.recoveryRatio * 100} % de la vitesse avant. Perte : écart à la VMG des 10 s précédentes. Valeur « gain » : progression supérieure à cette référence.`, muted)
  }

  const insights = buildInsights(result)
  for (const [title, items] of [['Points forts', insights.strengths], ['Axes d’amélioration', insights.improvements]]) {
    heading(title)
    if (!items.length) text('Les données ne permettent pas d’en dégager de façon fiable.')
    items.forEach((item) => text(`• ${item}`, { indent: 6, gap: 2 }))
  }
  text('Constats produits par des règles automatiques à partir de cette seule trace. Ils indiquent des moments à revoir et ne remplacent pas l’avis d’un entraîneur.', muted)

  if (race.notes?.trim()) {
    heading('Notes')
    race.notes.trim().split(/\n+/).forEach((line) => text(line))
  }

  heading('Qualité des données')
  text(`${qualityLevel(quality)}. ${quality.interruptions.length} interruption(s), ${quality.holes.length} trou(s), ${quality.outliers.length} point(s) aberrant(s), ${quality.frozen.length} position(s) figée(s), ${quality.spikes.length} position(s) isolée(s) suspecte(s). Intervalle médian : ${formatSeconds(quality.medianInterval)}.`)
  text(`Alertes de précision (incertitude supposée de ${race.gpsUncertainty} m) : ${warnings.length}.`)
  warnings.slice(0, 20).forEach((w) => text(`• ${w.subject} : ${w.message}`, { indent: 6, gap: 2 }))
  if (warnings.length > 20) text(`${warnings.length - 20} autre(s) alerte(s) dans l’application.`, muted)
  const lengths = [race.startLine, race.finishLine].filter(Boolean).map((l) => formatDistance(distance(l.a, l.b)))
  if (lengths.length) text(`Longueur des lignes placées à la main : ${lengths.join(' ; ')}.`, muted)
  text('Document d’analyse, sans valeur de décision de jury.', muted)

  return writer.save()
}
