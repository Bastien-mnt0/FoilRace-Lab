import { useState } from 'react'
import TrackLink from '../TrackLink.jsx'
import { intervalEvent } from '../../lib/events.js'
import Stat from '../Stat.jsx'
import StatsPanel from '../StatsPanel.jsx'
import SummaryPanel from '../SummaryPanel.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import Pills from '../ui/Pills.jsx'
import TimeSeries from '../charts/TimeSeries.jsx'
import PolarChart from '../charts/PolarChart.jsx'
import VmgProfile from '../charts/VmgProfile.jsx'
import { Confidence, Empty, NEEDS_WIND, distanceLabel, durationLabel } from './shared.jsx'
import { KNOTS_PER_MS } from '../../lib/geo.js'
import { windOrigin } from '../../lib/weather.js'
import {
  formatAngle, formatDelta, formatDuration, formatNumber, formatPercent, formatSeconds, formatSpeed, formatTime,
} from '../../lib/format.js'

const TABS = [
  ['speeds', 'Vitesses'],
  ['vmg', 'VMG et angles'],
  ['polar', 'Polaires'],
  ['tacks', 'Bâbord / tribord'],
  ['boards', 'Bords et runs'],
]

function Speeds({ performance, onShow }) {
  const row = (key, label, speed, extra, start) => (
    <li key={key} className="best-row">
      <span className="best-label">{label}</span>
      <strong>{speed === null ? '—' : formatSpeed(speed)}</strong>
      <span className="muted best-extra">{speed === null ? 'Trace trop courte' : extra}</span>
      {start !== null && (
        <button className="link" onClick={() => onShow(start)}>
          Voir
        </button>
      )}
    </li>
  )
  return (
    <>
      <section className="card pad">
        <h2>Meilleures vitesses moyennes</h2>
        <p className="muted">Meilleure fenêtre continue de chaque durée, sur la distance parcourue.</p>
        <ul className="best-list">
          {performance.bestDurations.map((item) =>
            row(item.seconds, durationLabel(item.seconds), item.speed, formatTime(item.start ?? 0), item.start),
          )}
        </ul>
      </section>
      <section className="card pad">
        <h2>Meilleurs temps sur distance</h2>
        <p className="muted">Meilleur tronçon continu de chaque distance, sans trou de signal.</p>
        <ul className="best-list">
          {performance.bestDistances.map((item) =>
            row(
              item.meters,
              distanceLabel(item.meters),
              item.speed,
              item.seconds === null ? '' : `en ${item.seconds < 100 ? formatSeconds(item.seconds) : formatDuration(item.seconds)}`,
              item.start,
            ),
          )}
        </ul>
      </section>
    </>
  )
}

function VmgBlock({ title, profile, peak }) {
  const { best, actual, gain, angleGap } = profile
  return (
    <section className="card pad">
      <h2>{title}</h2>
      {!actual ? (
        <Empty>Moins de 30 s de navigation à cette allure : pas de conclusion.</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label="VMG moyenne" value={formatSpeed(actual.vmg)} />
            <Stat label="Meilleure VMG (3 s)" value={formatSpeed(peak)} />
            <Stat label="Angle moyen" value={formatAngle(actual.angle)} />
            <Stat label="Angle le plus efficace" hint="Tranche de 5° à la meilleure VMG moyenne (au moins 15 s)" value={best ? formatAngle(best.angle) : '—'} />
          </div>
          {best && (
            <p className="callout">
              <Confidence level="estimate" />
              {Math.abs(angleGap) < 3
                ? 'Votre angle moyen est proche de la tranche la plus efficace de cette régate.'
                : `Votre angle moyen est ${Math.abs(Math.round(angleGap))}° ${angleGap > 0 ? 'plus ouvert' : 'plus serré'} que la tranche la plus efficace${gain !== null && gain > 0.02 ? ` : potentiel d'environ ${Math.round(gain * 100)} % de VMG` : ''}.`}{' '}
              <span className="muted">
                Basé sur vos propres données de cette régate ; l'état de la mer et les rafales peuvent expliquer l'écart.
              </span>
            </p>
          )}
        </>
      )}
      <Collapsible title="VMG par angle au vent" hint="Tranches de 5°">
        <VmgProfile profile={profile} />
      </Collapsible>
    </section>
  )
}

function Vmg({ performance, onShow, start, end }) {
  return (
    <>
      <section className="card pad">
        <h2>Vitesse et VMG dans le temps</h2>
        <TimeSeries
          data={performance.chart}
          lines={[
            { key: 'speed', label: 'Vitesse', tone: 1 },
            { key: 'vmg', label: 'VMG', tone: 2 },
          ]}
          scale={KNOTS_PER_MS}
          unit="nd"
          from={start}
          to={end}
          onShow={onShow}
        />
      </section>
      <section className="card pad">
        <h2>Angle par rapport au vent</h2>
        <p className="muted">Angle absolu au vent : sous 70° près, au-dessus de 110° portant.</p>
        <TimeSeries
          data={performance.chart}
          lines={[{ key: 'angle', label: 'Angle au vent', tone: 3 }]}
          unit="°"
          digits={0}
          from={start}
          to={end}
          onShow={onShow}
        />
      </section>
      <VmgBlock title="Optimisation VMG au près" profile={performance.vmg.upwind} peak={performance.peakVmg.upwind} />
      <VmgBlock title="Optimisation VMG au portant" profile={performance.vmg.downwind} peak={performance.peakVmg.downwind} />
    </>
  )
}

function Polar({ performance, race }) {
  const [wind, setWind] = useState('all')
  const key = performance.polars[wind] ? wind : 'all'
  return (
    <section className="card pad">
      <h2>Polaire de la régate</h2>
      <p className="muted">
        Vitesse selon l'angle au vent, calculée sur la surface.
        {race.weather ? '' : ' Le tri par force du vent demande la météo historique (Vue d’ensemble › Météo).'}
      </p>
      {performance.classes.length > 0 && (
        <div className="pills inline" role="tablist" aria-label="Force du vent">
          <button role="tab" aria-selected={key === 'all'} onClick={() => setWind('all')}>
            Tout
          </button>
          {performance.classes.map((c) => (
            <button key={c.key} role="tab" aria-selected={key === c.key} onClick={() => setWind(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      <PolarChart key={key} bins={performance.polars[key]} />
    </section>
  )
}

function Versus({ title, sides }) {
  const { port, starboard } = sides
  const missing = port.seconds < 30 || starboard.seconds < 30
  return (
    <section className="card pad">
      <h2>{title}</h2>
      <div className="versus">
        {[['Bâbord amures', port, 'port'], ['Tribord amures', starboard, 'starboard']].map(([label, side, tone]) => (
          <div key={tone} className={`versus-col ${tone}`}>
            <h3>{label}</h3>
            <Stat label="Temps" value={formatDuration(side.seconds)} />
            <Stat label="Vitesse" value={side.seconds ? formatSpeed(side.speed) : '—'} />
            <Stat label="Angle moyen" value={side.seconds ? formatAngle(side.angle) : '—'} />
            <Stat label="VMG" value={side.seconds ? formatSpeed(side.vmg) : '—'} />
          </div>
        ))}
      </div>
      {missing ? (
        <Empty>Moins de 30 s sur une des amures : écart non significatif.</Empty>
      ) : (
        <p className="callout">
          <Confidence level="probable" />
          VMG bâbord moins tribord : {formatDelta(port.vmg - starboard.vmg, formatSpeed)} · angle :{' '}
          {formatDelta(port.angle - starboard.angle, (v) => `${formatNumber(v, 0)}°`)}. Une erreur
          de direction du vent crée le même écart : vérifiez-la avant de conclure.
        </p>
      )}
    </section>
  )
}

const KIND_LABEL = { upwind: 'Bord au près', downwind: 'Run au portant', reach: 'Travers' }
const AFTER = { tack: 'après virement', gybe: 'après empannage' }

function Boards({ performance, onShow }) {
  const { boards, regularity } = performance
  if (!boards) return <Empty>{NEEDS_WIND}</Empty>
  return (
    <>
      <section className="card pad">
        <h2>Régularité</h2>
        <div className="stats">
          {['upwind', 'downwind'].map((kind) => {
            const reg = regularity[kind]
            return (
              <Stat
                key={kind}
                label={`Dispersion vitesse ${kind === 'upwind' ? 'près' : 'portant'}`}
                hint="Écart-type relatif des vitesses moyennes des bords d'au moins 20 s"
                value={reg?.speedCv == null ? '—' : formatPercent(reg.speedCv)}
              />
            )
          })}
        </div>
        <p className="muted">
          {regularity.upwind || regularity.downwind
            ? 'Plus la dispersion est faible, plus la vitesse est stable d’un bord à l’autre.'
            : 'Il faut au moins 3 bords de 20 s à une même allure pour mesurer la régularité.'}
        </p>
      </section>
      <section className="card pad">
        <h2>{boards.length} bords et runs</h2>
        <ul className="boards">
          {boards.map((board, i) => (
            <li key={board.from} className={`board ${board.tack}`}>
              <div className="board-head">
                <strong>
                  {i + 1}. {KIND_LABEL[board.kind]}
                </strong>
                <span className="tack-tag">{board.tack === 'port' ? 'Bâbord' : 'Tribord'}</span>
                {board.afterManeuver && <span className="muted">{AFTER[board.afterManeuver]}</span>}
              </div>
              <div className="board-stats">
                <Stat label="Durée" value={formatDuration(board.seconds)} />
                <Stat label="Vitesse" value={formatSpeed(board.speed)} />
                <Stat label="Angle" value={formatAngle(board.angle)} />
                <Stat label={board.kind === 'reach' ? 'Distance' : 'VMG'} value={board.vmg === null ? `${Math.round(board.distance)} m` : formatSpeed(board.vmg)} />
              </div>
              <TrackLink
                className="link"
                onShow={onShow}
                target={intervalEvent('board', board.from, board.to, `Bord ${i + 1} · ${KIND_LABEL[board.kind]}`)}
              >
                Voir sur le parcours · {formatTime(board.from)}
              </TrackLink>
            </li>
          ))}
        </ul>
        {boards.length === 0 && <Empty>Aucun bord détecté.</Empty>}
      </section>
    </>
  )
}

export default function PerformanceSection({ race, result, performance, start, end, onShow, onSeek, onShowQuality }) {
  const [tab, setTab] = useState('speeds')
  const windless = tab !== 'speeds' && !performance.hasWind

  return (
    <div className="view">
      <Pills items={TABS} value={tab} onChange={setTab} label="Analyses de performance" />
      {windless && (
        <section className="card pad">
          <Empty>{NEEDS_WIND}</Empty>
        </section>
      )}
      {tab === 'speeds' && <Speeds performance={performance} onShow={onShow} />}
      {!windless && tab === 'vmg' && <Vmg performance={performance} onShow={onShow} start={start} end={end} />}
      {!windless && tab === 'polar' && <Polar performance={performance} race={race} />}
      {!windless && tab === 'tacks' && (
        <>
          <Versus title="Au près" sides={performance.tacks.upwind} />
          <Versus title="Au portant" sides={performance.tacks.downwind} />
        </>
      )}
      {!windless && tab === 'boards' && <Boards performance={performance} onShow={onShow} />}
      {tab === 'speeds' && (
        <>
          <Collapsible title="Statistiques de la trace complète">
            <StatsPanel stats={result.total} ignored={race.ignored} />
          </Collapsible>
          <Collapsible title="Allures, VMG et bords du parcours" hint="Résumé de performance détaillé">
            <SummaryPanel
              analysis={result.analysis}
              stats={result.stats}
              water={result.water}
              sails={result.sails}
              conditions={result.conditions}
              origin={windOrigin(race)}
              warnings={result.warnings}
              onSeek={onSeek}
              onShowQuality={onShowQuality}
            />
          </Collapsible>
        </>
      )}
    </div>
  )
}
