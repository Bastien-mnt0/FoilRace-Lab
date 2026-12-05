import { useState } from 'react'
import Stat from '../Stat.jsx'
import StartReport from '../StartReport.jsx'
import SectorsPanel from '../SectorsPanel.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import Icon from '../ui/Icon.jsx'
import Pills from '../ui/Pills.jsx'
import { Confidence, Empty } from './shared.jsx'
import TrackLink from '../TrackLink.jsx'
import { intervalEvent } from '../../lib/events.js'
import {
  formatDistance, formatDuration, formatNumber, formatPercent, formatSeconds, formatSpeed, formatTime,
} from '../../lib/format.js'

const TABS = [
  ['debrief', 'Bilan'],
  ['start', 'Départ'],
  ['legs', 'Bords'],
  ['roundings', 'Bouées'],
]

function Item({ item, tone, onShow }) {
  return (
    <li className={`point ${tone}`}>
      <Icon name={tone === 'good' ? 'check' : 'flag'} size={16} />
      <span>{item.text}</span>
      <span className="point-meta">
        <Confidence level={item.confidence} />
        {item.events?.length
          ? item.events.slice(0, 6).map((event) => (
              <TrackLink key={event.id} className="link" onShow={onShow} target={event}>
                {item.events.length > 1 ? `Voir ${event.label || formatTime(event.t)}` : 'Voir sur le parcours'}
              </TrackLink>
            ))
          : item.t != null && (
              <TrackLink className="link" onShow={onShow} target={item.t}>
                Voir sur le parcours · {formatTime(item.t)}
              </TrackLink>
            )}
      </span>
    </li>
  )
}

function Debrief({ debrief, onShow }) {
  const { strengths, errors, axes, limits } = debrief
  return (
    <>
      <section className="card pad">
        <h2>Points forts</h2>
        {strengths.length ? (
          <ul className="points">{strengths.map((item, i) => <Item key={i} item={item} tone="good" onShow={onShow} />)}</ul>
        ) : (
          <Empty>Aucun point fort identifiable avec les données disponibles.</Empty>
        )}
      </section>
      <section className="card pad">
        <h2>Erreurs détectées</h2>
        {errors.length ? (
          <ul className="points">{errors.map((item, i) => <Item key={i} item={item} tone="bad" onShow={onShow} />)}</ul>
        ) : (
          <Empty>Aucune erreur détectée avec les données disponibles.</Empty>
        )}
      </section>
      <section className="card pad">
        <h2>Axes de progression</h2>
        {axes.length ? (
          <ol className="axes">{axes.map((axis) => <li key={axis}>{axis}</li>)}</ol>
        ) : (
          <Empty>Pas d'axe prioritaire ressortant des mesures.</Empty>
        )}
      </section>
      {limits.length > 0 && (
        <Collapsible title="Limites de cette analyse" badge={limits.length} hint="Ce que les données ne permettent pas de dire">
          <ul className="plain">{limits.map((text) => <li key={text}>{text}</li>)}</ul>
        </Collapsible>
      )}
      <p className="muted fineprint">
        Mesuré : lu dans la trace. Probable : dépend du vent, de la ligne ou des bouées saisis.
        Estimation : modèle indicatif, jamais une certitude.
      </p>
    </>
  )
}

const meters = (value) => formatDistance(Math.abs(value))

function Start({ tactics, analysis, onShow }) {
  const { start } = tactics
  if (!start) {
    return (
      <section className="card pad">
        <Empty>Posez une ligne de départ (Vue d’ensemble › Parcours et vent) et réglez l'heure du signal pour analyser le départ.</Empty>
      </section>
    )
  }
  const side = (end) => (end === 'a' ? 'côté A (premier point posé)' : 'côté B (second point posé)')
  return (
    <>
      <section className="card pad">
        <h2>Franchissement de la ligne</h2>
        {start.signal === null && (
          <p className="notice">Signal non réglé : le premier franchissement est retenu, ce qui peut être l'échauffement.</p>
        )}
        {start.early && (
          <p className="notice">
            <Confidence level={start.early.confidence === 'probable' ? 'probable' : 'estimate'} />
            {start.early.confidence === 'probable'
              ? `Départ anticipé probable : ${meters(start.early.over)} au-delà de la ligne au signal (marge GPS ${meters(start.margin)}).`
              : `Départ anticipé possible mais non confirmé : ${meters(start.early.over)} au-delà, dans la marge GPS de ${meters(start.margin)}.`}
          </p>
        )}
        {!start.early && start.close !== null && (
          <p className="muted">
            Au signal, {meters(start.close)} de la ligne : dans la marge GPS, départ propre ou juste impossible à distinguer.
          </p>
        )}
        <div className="stats">
          <Stat label="Délai signal → ligne" value={start.delay === null ? '—' : formatSeconds(start.delay)} />
          <Stat label="Vitesse sur la ligne" value={start.speedAtLine === null ? '—' : formatSpeed(start.speedAtLine)} />
          <Stat label="Vitesse au signal" value={start.atSignal ? formatSpeed(start.atSignal.speed) : '—'} />
          <Stat
            label="Distance à la ligne au signal"
            hint="Mesurée perpendiculairement à la ligne, côté parcours = au-delà"
            value={start.atSignal?.ahead == null ? '—' : `${formatNumber(Math.abs(start.atSignal.ahead), 0)} m ${start.atSignal.ahead > 0 ? 'au-delà' : 'derrière'}`}
          />
        </div>
        {start.passage && (
          <button className="wide" onClick={() => onShow(start.passage.t)}>
            Voir le franchissement à {formatTime(start.passage.t)}
          </button>
        )}
      </section>

      {start.approach.length > 0 && start.approach.some((p) => p.ahead !== null) && (
        <section className="card pad">
          <h2>Approche de la ligne</h2>
          <ul className="approach">
            {start.approach.map((p) => (
              <li key={p.offset}>
                <span className="approach-time">{p.offset === 0 ? 'Signal' : `${p.offset > 0 ? '+' : '−'}${Math.abs(p.offset)} s`}</span>
                <span>{p.ahead === null ? '—' : p.ahead > 0 ? `${formatNumber(p.ahead, 0)} m au-delà` : `${formatNumber(-p.ahead, 0)} m derrière`}</span>
                <strong>{formatSpeed(p.speed)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(start.bias || start.lineRatio !== null) && (
        <section className="card pad">
          <h2>Choix de l'emplacement</h2>
          {start.lineRatio !== null && (
            <p>
              Ligne franchie à {formatPercent(start.lineRatio)} depuis le côté A (premier point posé).
            </p>
          )}
          {start.bias?.end ? (
            <p className="callout">
              <Confidence level="probable" />
              Avec le vent saisi, le {side(start.bias.end)} est le plus au vent, d'environ {formatDistance(start.bias.advantage)}.
              {start.lineRatio !== null && (
                <> Vous avez franchi à {start.bias.end === 'a' ? formatPercent(start.lineRatio) : formatPercent(1 - start.lineRatio)} de cette extrémité.</>
              )}
            </p>
          ) : start.bias ? (
            <p className="muted">Ligne à peu près équilibrée par rapport au vent saisi.</p>
          ) : (
            <p className="muted">Avantage de côté non évalué : vent non configuré, ou premier bord qui n'est pas au près.</p>
          )}
        </section>
      )}

      <Collapsible title="Contrôle détaillé de la ligne">
        <StartReport analysis={analysis} onSeek={onShow} />
      </Collapsible>
    </>
  )
}

function Legs({ tactics, result, raceId, onShow }) {
  const { legs } = tactics
  if (!legs.length) {
    return (
      <section className="card pad">
        <Empty>Définissez des bouées et un parcours pour analyser chaque bord.</Empty>
      </section>
    )
  }
  const scale = Math.max(...legs.map((leg) => Math.max(leg.time, leg.theory?.time ?? 0)))
  const withTheory = legs.filter((leg) => leg.theory)
  return (
    <>
      <section className="card pad">
        <h2>Temps réel et temps théorique</h2>
        <p className="muted">
          Théorique : temps estimé avec <em>votre propre polaire</em> (90e centile) en meilleure
          route, sans perte aux manœuvres, courant ignoré. Une borne basse, pas un objectif certain.
        </p>
        <ul className="lossbars">
          {legs.map((leg) => (
            <li key={leg.index}>
              <div className="lossbar-head">
                <strong>{leg.finish ? 'Arrivée' : `Vers ${leg.name}`}</strong>
                <span>{formatDuration(leg.time)}</span>
              </div>
              <div className="bar">
                <i className="bar-actual" style={{ width: `${(leg.time / scale) * 100}%` }} />
                {leg.theory && <i className="bar-theory" style={{ left: `${(leg.theory.time / scale) * 100}%` }} />}
              </div>
              <p className="muted">
                {leg.theory
                  ? `Théorique ~${formatDuration(leg.theory.time)} : ${leg.theory.delta > 0 ? `${formatSeconds(leg.theory.delta)} de plus` : `${formatSeconds(-leg.theory.delta)} de moins`}`
                  : 'Pas de temps théorique (vent, polaire ou longueur insuffisants)'}
              </p>
            </li>
          ))}
        </ul>
        {withTheory.length === 0 && tactics.model === null && (
          <Empty>Polaire insuffisante pour estimer une trajectoire théorique.</Empty>
        )}
      </section>

      {legs.map((leg) => (
        <section key={leg.index} className="card pad leg">
          <h2>
            {leg.index + 1}. {leg.finish ? "Vers l'arrivée" : `Vers ${leg.name}`}
          </h2>
          <div className="stats">
            <Stat label="Temps" value={formatDuration(leg.time)} />
            <Stat label="Distance parcourue" value={formatDistance(leg.distance)} />
            <Stat label="Vitesse moyenne" value={formatSpeed(leg.speed)} />
            <Stat label="VMG vers la bouée" hint="Rapprochement de la bouée divisé par le temps du bord" value={formatSpeed(leg.vmc)} />
            <Stat
              label="Distance en trop"
              hint="Distance parcourue moins le rapprochement direct de la bouée"
              value={leg.extra === null ? '—' : formatDistance(Math.max(0, leg.extra))}
            />
            <Stat label="Allongement" value={leg.extraRatio ? `×${leg.extraRatio.toFixed(2).replace('.', ',')}` : '—'} />
            {leg.tacks !== null && <Stat label="Virements / empannages" value={`${leg.tacks} / ${leg.gybes}`} />}
            {leg.route && (
              <Stat
                label="Écart max à la route directe"
                value={`${formatNumber(leg.route.meters, 0)} m ${leg.route.side === 'left' ? 'à gauche' : 'à droite'}`}
              />
            )}
          </div>
          {leg.theory && (
            <p className="callout">
              <Confidence level="estimate" />
              Trajectoire théorique : allongement ×{leg.theory.extraRatio.toFixed(2).replace('.', ',')} contre ×{leg.extraRatio ? leg.extraRatio.toFixed(2).replace('.', ',') : '—'} réalisé.
            </p>
          )}
          <TrackLink className="wide" onShow={onShow} target={intervalEvent('leg', leg.from, leg.to, `Bord ${leg.finish ? "vers l'arrivée" : `vers ${leg.name}`}`)}>
            Voir ce bord sur le parcours
          </TrackLink>
        </section>
      ))}

      <Collapsible title="Secteurs et comparaison entre régates" hint="Comparer ce parcours à d'autres traces">
        <SectorsPanel raceId={raceId} sectors={result.sectors} onSeek={onShow} />
      </Collapsible>
    </>
  )
}

function Roundings({ tactics, onShow }) {
  const { roundings } = tactics
  if (!roundings.length) {
    return (
      <section className="card pad">
        <Empty>Aucun contournement validé : posez des bouées et un parcours qui aient été franchis.</Empty>
      </section>
    )
  }
  return (
    <>
      {roundings.map((r) => (
        <section key={r.t} className="card pad">
          <h2>
            {r.mark.name}
            {r.side && <small> · laissée {r.side === 'port' ? 'à bâbord' : 'à tribord'}</small>}
          </h2>
          {r.uncertain && <p className="notice">Trace trop clairsemée autour de la bouée : mesure incertaine.</p>}
          <div className="stats">
            <Stat label="Vitesse d'entrée" value={formatSpeed(r.entry)} />
            <Stat label="Vitesse minimale" value={formatSpeed(r.minimum)} />
            <Stat label="Vitesse de sortie" value={formatSpeed(r.exit)} />
            <Stat label="Perte maximale" value={r.dip === null ? '—' : formatPercent(r.dip)} />
            <Stat label="Sortie / entrée" value={r.exitRatio === null ? '—' : formatPercent(r.exitRatio)} />
            <Stat label={r.verified ? 'Distance au contrôle' : 'Passage au plus près'} value={formatDistance(r.distance)} />
          </div>
          <p className="muted">
            {r.verified ? 'Côté de passage vérifié.' : 'Côté de passage non vérifiable.'} Vitesses sur le fond, entrée mesurée de 8 à 3 s avant, sortie de 5 à 12 s après.
          </p>
          <TrackLink className="wide" onShow={onShow} target={intervalEvent('rounding', r.t - 8000, r.t + 12000, `Contournement de ${r.mark.name}`)}>
            Voir le contournement sur le parcours
          </TrackLink>
        </section>
      ))}
    </>
  )
}

export default function TacticsSection({ race, result, tactics, onShow }) {
  const [tab, setTab] = useState('debrief')
  return (
    <div className="view">
      <Pills items={TABS} value={tab} onChange={setTab} label="Analyses tactiques" />
      {tab === 'debrief' && <Debrief debrief={tactics.debrief} onShow={onShow} />}
      {tab === 'start' && <Start tactics={tactics} analysis={result.analysis} onShow={onShow} />}
      {tab === 'legs' && <Legs tactics={tactics} result={result} raceId={race.id} onShow={onShow} />}
      {tab === 'roundings' && <Roundings tactics={tactics} onShow={onShow} />}
    </div>
  )
}
