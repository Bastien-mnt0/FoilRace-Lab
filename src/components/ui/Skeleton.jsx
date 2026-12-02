// Chargement « squelette ». Principe : chaque écran est reconstruit avec les mêmes balises et les mêmes classes CSS
// que la vraie page, et les vrais textes y sont rendus (G) mais invisibles : une barre grise remplace le texte.
// Les boîtes ont donc exactement leur taille finale (hauteur de ligne, retours à la ligne, boutons, cartes) et le
// contenu remplace le squelette sans aucun décalage. Seules les données qu'on ne peut pas connaître (listes, tracés,
// carte) sont de simples blocs gris.
//
// Les squelettes ne s'affichent que si le chargement dure (voir useSkeletonGate) et sont muets pour les lecteurs
// d'écran : la zone annonce « chargement » une seule fois.

import { useSkeletonGate } from '../../hooks/useSkeletonGate.js'
import CloudBanner from '../cloud/CloudBanner.jsx'
import SyncBadge from '../cloud/SyncBadge.jsx'
import { useAuth } from '../../hooks/useCloud.js'
import { cloudConfigured } from '../../lib/cloud/config.js'
import { isGuestDevice } from '../../lib/session.js'

// ---------- Briques ----------

// Bloc gris (donnée inconnue : miniature, carte, courbe, avatar)
export function Sk({ w, h, className = '', style }) {
  return <span className={`sk ${className}`} style={{ width: w, height: h, ...style }} aria-hidden="true" />
}
export const SkLine = ({ w = '100%', h = 12, className = '' }) => <Sk w={w} h={h} className={`sk-line ${className}`} />

// Texte fantôme : le vrai texte occupe sa vraie place mais reste invisible, une barre grise le remplace
export const G = ({ children }) => <span className="sk-t">{children}</span>

// Place d'une icône (invisible, de la taille de la vraie)
export const Ico = ({ size = 18 }) => <i className="sk-ico" style={{ width: size, height: size }} />

// Bouton fantôme : vrai bouton (mêmes règles CSS, même hauteur), désactivé, texte masqué
export const Btn = ({ children, className = '', icon }) => (
  <button type="button" tabIndex={-1} disabled className={`sk-ctl ${className}`}>
    {icon ? <Ico size={icon} /> : null}
    {children}
  </button>
)

// Enveloppe d'une zone en chargement : les enfants gardent leur place dans la mise en page de la page (display: contents)
export function SkRegion({ label = 'Chargement en cours', className = '', children, note }) {
  return (
    <div className={`sk-region ${className}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="sk-wrap" aria-hidden="true">
        {children}
      </div>
      {note && (
        <p className="muted sk-note" aria-hidden="true">
          {note}
        </p>
      )}
    </div>
  )
}

// ---------- Affichage différé ----------

// Réserve la place de la page pendant le délai : le pied de page ne remonte pas puis redescend
export const SkWait = () => <div className="sk-wait" aria-hidden="true" />

// Squelette de repli (Suspense) : rien tant que le chargement est rapide
export function Deferred({ children }) {
  return useSkeletonGate(true) === 'show' ? children : <SkWait />
}

// Mode sans compte (indice d'affichage, même règle que la barre du haut)
function useGuestHint() {
  const { status } = useAuth()
  return status === 'signed-out' || (status === 'loading' && isGuestDevice())
}

// ---------- Mesures ----------

export const StatSkeleton = ({ label = 'Distance', value = '12,4 km' }) => (
  <div className="stat">
    <span>
      <G>{label}</G>
    </span>
    <strong>
      <G>{value}</G>
    </strong>
  </div>
)

const StatGrid = ({ className, items }) => (
  <div className={className}>
    {items.map(([label, value]) => (
      <StatSkeleton key={label} label={label} value={value} />
    ))}
  </div>
)

// ---------- Barre du haut ----------

const NAV = ['Régates', 'Bibliothèque', 'Comparer']

// Mêmes balises que la vraie barre : `.nav a` (sans lien) reprend la taille exacte, sur mobile comme sur ordinateur
export const NavSkeleton = ({ guest = false }) => (
  <>
    <nav className="nav" aria-hidden="true">
      {NAV.map((label) => (
        <a key={label} className="sk-ctl">
          <Ico size={18} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
    <div className="account-side" aria-hidden="true">
      {guest ? (
        <>
          <span className="local-badge sk-ctl">
            <Ico size={16} />
            <span>Données locales · non synchronisées</span>
          </span>
          <Btn className="google-button small">
            <Ico size={20} />
            Se connecter avec Google
          </Btn>
        </>
      ) : (
        <div className="account-menu">
          <span className="account-trigger">
            <Sk w={34} h={34} className="sk-round" />
          </span>
        </div>
      )}
    </div>
  </>
)

// ---------- Bandeaux ----------

const SyncBadgeSkeleton = () => (
  <span className="sync-badge">
    <i className="sync-dot sk-dot" />
    <span>
      <G>Synchronisé</G>
    </span>
    <small>
      <G>· dernière synchro à l’instant</G>
    </small>
  </span>
)

export const SyncBannerSkeleton = () => (
  <aside className="cloud-banner compact" aria-hidden="true">
    <Sk w={20} h={20} className="sk-round icon" />
    <div>
      <SyncBadgeSkeleton />
    </div>
  </aside>
)

// Mode sans compte : invitation à se connecter (texte long + bouton Google)
export const GuestBannerSkeleton = () => (
  <aside className="cloud-banner compact" aria-hidden="true">
    <Sk w={20} h={20} className="sk-round icon" />
    <div>
      <strong>
        <G>Utilisation sans compte : données uniquement sur cet appareil</G>
      </strong>
      <p className="muted">
        <G>
          Vos régates sont enregistrées dans ce navigateur, sans synchronisation : elles ne sont pas disponibles sur vos autres appareils. Connectez-vous avec Google pour les sauvegarder dans le cloud ; rien n’est transféré sans votre accord. Données et confidentialité
        </G>
      </p>
    </div>
    <Btn className="google-button">
      <Ico size={20} />
      Se connecter avec Google
    </Btn>
  </aside>
)

// ---------- En-tête de page ----------

const PageHeadSkeleton = ({ eyebrow, title, sub, action }) => (
  <header className="page-head">
    <div>
      <p className="eyebrow">
        <G>{eyebrow}</G>
      </p>
      <h1>
        <G>{title}</G>
      </h1>
      {sub && (
        <p className="muted library-sub">
          <G>{sub}</G>
        </p>
      )}
    </div>
    {action}
  </header>
)

// Actions d'une régate (renommer, dupliquer, exporter, supprimer)
const RaceActionsSkeleton = () => (
  <div className="race-actions">
    {['Renommer', 'Dupliquer', 'Exporter', 'Supprimer'].map((label) => (
      <button key={label} type="button" tabIndex={-1} disabled className="icon-btn quiet sk-ctl">
        <Ico size={18} />
        <span className="action-label">{label}</span>
      </button>
    ))}
  </div>
)

// ---------- Accueil (tableau de bord) ----------

export const RaceRowsSkeleton = ({ rows = 4 }) => (
  <ul className="race-list card">
    {Array.from({ length: rows }, (_, i) => (
      <li key={i} className="race-row">
        <Sk className="preview" />
        <div>
          <h3>
            <G>Entraînement du samedi matin</G>
          </h3>
          <p className="muted">
            <G>12 juin 2026</G>
          </p>
          <p className="muted race-brief">
            <G>12,4 km · 1:12:30</G>
          </p>
        </div>
        <dl className="race-metrics">
          {[
            ['Distance', '12,4 km'],
            ['Durée', '1:12:30'],
            ['V. max', '27,3 nd'],
          ].map(([term, value]) => (
            <div key={term}>
              <dt>
                <G>{term}</G>
              </dt>
              <dd>
                <G>{value}</G>
              </dd>
            </div>
          ))}
        </dl>
        <RaceActionsSkeleton />
      </li>
    ))}
  </ul>
)

export function DashboardSkeleton({ label = 'Chargement des régates' }) {
  const { status } = useAuth()
  const guest = useGuestHint()
  const known = status === 'signed-in' || status === 'signed-out'
  return (
    <SkRegion label={label} className="dashboard">
      <PageHeadSkeleton
        eyebrow="Journal de bord"
        title="Mes régates"
        action={
          <Btn className="btn primary" icon={18}>
            Importer un GPX ou JSON
          </Btn>
        }
      />
      {/* Le bandeau ne dépend pas des régates : dès que l'état du compte est connu, c'est le vrai bandeau */}
      {cloudConfigured &&
        status !== 'disabled' &&
        (known ? <CloudBanner compact /> : guest ? <GuestBannerSkeleton /> : <SyncBannerSkeleton />)}
      <section className="season">
        <StatSkeleton label="Régates enregistrées" value="12" />
        <StatSkeleton label="Distance cumulée" value="128,4 km" />
        <StatSkeleton label="Record de vitesse" value="27,3 nd" />
      </section>
      <article className="feature card">
        <Sk className="preview" />
        <div className="feature-body">
          <p className="eyebrow">
            <G>Dernière régate</G>
          </p>
          <h2>
            <G>Régate du dimanche</G>
          </h2>
          <p className="muted">
            <G>12 juin 2026 · 14:32</G>
          </p>
          <StatGrid
            className="stats three"
            items={[
              ['Distance', '12,4 km'],
              ['Durée', '1:12:30'],
              ['Vitesse max', '27,3 nd'],
            ]}
          />
          <div className="feature-actions">
            <span className="go">
              <G>Ouvrir l’analyse</G>
              <Ico size={18} />
            </span>
            <RaceActionsSkeleton />
          </div>
        </div>
      </article>
      <div className="list-head">
        <h2>
          <G>Historique</G>
        </h2>
        <span className="muted">
          <G>3 autre(s) régate(s)</G>
        </span>
      </div>
      <RaceRowsSkeleton />
      <p className="muted privacy" style={{ marginTop: 28 }}>
        <G>Vos traces restent enregistrées dans ce navigateur. Effacer les données du site les supprime : exportez vos sauvegardes JSON.</G>
      </p>
    </SkRegion>
  )
}

// ---------- Bibliothèque ----------

export function LibrarySkeleton({ label = 'Chargement de la bibliothèque' }) {
  const { status } = useAuth()
  const guest = useGuestHint()
  return (
    <SkRegion label={label} className="library">
      <PageHeadSkeleton
        eyebrow="Espace personnel"
        title="Bibliothèque"
        sub={guest ? '12 régates' : '12 régates · dernière synchronisation à l’instant'}
        action={
          guest ? null : (
            <Btn icon={18}>Synchroniser</Btn>
          )
        }
      />
      {cloudConfigured &&
        (status === 'signed-in' ? (
          <SyncBadge detail />
        ) : status === 'signed-out' ? (
          <CloudBanner compact />
        ) : guest ? (
          <GuestBannerSkeleton />
        ) : (
          <SyncBadgeSkeleton />
        ))}
      <div className="library-tools">
        <div className="search">
          <span className="sk-ctl sk-input" />
        </div>
        <span className="sk-ctl sk-select">
          <span>Sur cet appareil seulement</span>
        </span>
        <span className="sk-ctl sk-select">
          <span>Trier : Performance (meilleure 10 s)</span>
        </span>
      </div>
      <ul className="library-list">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="library-item card">
            <Sk className="preview" />
            <div className="library-main">
              <h3>
                <G>Entraînement du samedi matin</G>
              </h3>
              <p className="muted">
                <G>12 juin 2026 · 12,4 km · 1:12:30</G>
              </p>
              <p className="library-metrics">
                <span>
                  <G>V. max 27,3 nd</G>
                </span>
                <span>
                  <G>10 s 24,8 nd</G>
                </span>
                <span>
                  <G>8 virements · 6 empannages</G>
                </span>
              </p>
            </div>
            <div className="library-side">
              {cloudConfigured && <span className="chip sk-ctl">Synchronisée</span>}
              <div className="library-actions">
                {[0, 1].map((n) => (
                  <span key={n} className="icon-button sk-ctl">
                    <Ico size={18} />
                  </span>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </SkRegion>
  )
}

// ---------- Comparer ----------

export function CompareSkeleton({ label = 'Chargement des régates' }) {
  return (
    <SkRegion label={label} className="compare">
      <PageHeadSkeleton eyebrow="Analyse croisée" title="Comparer des régates" />
      <section className="card picker pad">
        <p className="muted">
          <G>Choisissez de 2 à 6 régates. La première sert de référence.</G>
        </p>
        {[0, 1, 2, 3].map((i) => (
          <label key={i} className="check">
            <Sk w={22} h={22} style={{ flex: 'none', borderRadius: 7 }} />
            <G>{['Entraînement du samedi matin', 'Régate du dimanche', 'Sortie vent fort Hyères', 'Manche 2 · 14 juin'][i]} · 12 juin 2026, 14:32</G>
          </label>
        ))}
      </section>
    </SkRegion>
  )
}

// ---------- Compte ----------

// Section « statistiques et records » : chargée à part, après la page
export const RecordsSkeleton = () => (
  <SkRegion label="Chargement des statistiques" className="sk-block">
    <section className="card pad">
      <h2>
        <G>Statistiques et records</G>
      </h2>
      <StatGrid
        className="stats three"
        items={[
          ['Régates', '12'],
          ['Distance cumulée', '128,4 km'],
          ['Temps sur l’eau', '14:20:10'],
        ]}
      />
      <ul className="records">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <span>
              <G>Vitesse maximale</G>
            </span>
            <strong>
              <G>27,3 nd</G>
            </strong>
            <a>
              <G>Régate du dimanche · 12 juin 2026</G>
            </a>
          </li>
        ))}
      </ul>
    </section>
  </SkRegion>
)

export function AccountSkeleton({ label = 'Chargement du compte' }) {
  const { status } = useAuth()
  const guest = useGuestHint()
  if (!cloudConfigured || guest) {
    return (
      <SkRegion label={label} className="account">
        <PageHeadSkeleton eyebrow="Compte" title="Se connecter" />
        <p className="muted">
          <G>
            Vous utilisez l’application sans compte : vos régates sont enregistrées uniquement sur cet appareil et ne sont pas synchronisées. Connectez-vous pour sauvegarder vos régates dans votre espace personnel et les retrouver sur tous vos appareils.
          </G>
        </p>
        <div>
          <Btn className="google-button">
            <Ico size={20} />
            Se connecter avec Google
          </Btn>
        </div>
        <p className="muted fineprint">
          <G>
            En vous connectant, vos régates (traces GPS horodatées comprises), votre nom, votre e-mail et votre photo Google sont enregistrés dans votre espace personnel. Politique de confidentialité
          </G>
        </p>
      </SkRegion>
    )
  }
  return (
    <SkRegion label={label} className="account">
      <PageHeadSkeleton eyebrow="Compte" title="Mon compte" />
      <section className="card pad account-card">
        <Sk w={64} h={64} className="sk-round" />
        <div>
          <h2>
            <G>Prénom Nom</G>
          </h2>
          <p className="muted">
            <G>prenom.nom@gmail.com</G>
          </p>
          <p className="muted fineprint">
            <G>Connecté avec Google · identifiant a1b2c3…</G>
          </p>
        </div>
        <Btn icon={18}>Se déconnecter</Btn>
      </section>
      <section className="card pad">
        <h2>
          <G>Synchronisation</G>
        </h2>
        <p>{status === 'signed-in' ? <SyncBadge detail /> : <SyncBadgeSkeleton />}</p>
        <p className="muted">
          <G>
            Dernière synchronisation : à l’instant. Vos régates se mettent à jour automatiquement sur tous vos appareils ; hors connexion, vos modifications attendent le retour du réseau.
          </G>
        </p>
        <div className="account-actions">
          <Btn icon={18}>Synchroniser maintenant</Btn>
        </div>
      </section>
      <section className="card pad">
        <h2>
          <G>Mes données</G>
        </h2>
        <p className="muted">
          <G>
            Téléchargez tout votre espace personnel : profil, préférences, records, et pour chaque régate ses paramètres, sa trace, son GPX d’origine et son analyse.
          </G>
        </p>
        <div className="account-actions">
          <Btn icon={18}>Exporter mes données</Btn>
        </div>
      </section>
      <section className="card pad danger-zone">
        <h2>
          <G>Zone sensible</G>
        </h2>
        <p className="muted">
          <G>
            Supprime votre compte et toutes vos données cloud. Les copies présentes sur cet appareil restent disponibles en mode sans compte.
          </G>
        </p>
        <Btn className="danger-solid" icon={18}>
          Supprimer mon compte et mes données
        </Btn>
      </section>
    </SkRegion>
  )
}

// ---------- Connexion ----------

// Première visite : la page de connexion est la plus probable. Le logo et le titre sont réels, le reste est fantôme.
export function LoginSkeleton() {
  return (
    <main className="login" role="status" aria-busy="true">
      <span className="sr-only">Chargement</span>
      <div className="login-card card pad" aria-hidden="true">
        <img src="/logo.png" alt="" width="56" height="56" />
        <h1>
          FoilRace <b>Lab</b>
        </h1>
        <p className="lead">
          <G>Analyse tactique de vos régates de wingfoil, à partir de traces GPX.</G>
        </p>
        <section className="login-choice">
          <Btn className="google-button">
            <Ico size={20} />
            Se connecter avec Google
          </Btn>
          <p className="muted">
            <G>Vos régates et analyses sont enregistrées dans votre espace personnel et disponibles sur tous vos appareils.</G>
          </p>
        </section>
        <div className="login-or">
          <span>ou</span>
        </div>
        <section className="login-choice">
          <Btn className="login-guest" icon={18}>
            Utilisation sans compte
          </Btn>
          <p className="muted">
            <G>Aucune connexion. Vos régates sont enregistrées uniquement sur cet appareil, dans ce navigateur, et ne sont pas synchronisées : elles ne sont pas disponibles ailleurs.</G>
          </p>
        </section>
        <p className="muted fineprint">
          <G>Données et confidentialité</G>
        </p>
      </div>
    </main>
  )
}

// ---------- Analyse d'une régate ----------

export const MapSkeleton = () => (
  <div className="map-frame">
    <div className="map-stage">
      <Sk className="map sk-map" style={{ borderRadius: 0 }} />
    </div>
  </div>
)

// Courbe de vitesse du replay (mêmes classes que SpeedChart)
export const ChartSkeleton = () => (
  <figure className="chart card">
    <figcaption>
      <span>
        <strong>
          <G>Vitesse</G>
        </strong>
        <em>
          <G>lissée 3 s</G>
        </em>
      </span>
      <span>
        <G>Max 27,3 nd</G>
      </span>
    </figcaption>
    <Sk className="chart-plot" />
    <div className="chart-foot">
      <span>
        <G>0:00</G>
      </span>
      <span>
        <G>1:12:30</G>
      </span>
    </div>
  </figure>
)

const FoldSkeleton = ({ title, hint }) => (
  <div className="fold card">
    <button type="button" tabIndex={-1} disabled className="fold-head">
      <span className="fold-title">
        <strong>
          <G>{title}</G>
        </strong>
        {hint && (
          <small>
            <G>{hint}</G>
          </small>
        )}
      </span>
      <Ico size={18} />
    </button>
  </div>
)

const PointSkeleton = ({ tone = 'good' }) => (
  <p className={`point ${tone}`}>
    <Ico size={16} />
    <span>
      <G>Bonne vitesse moyenne sur le premier bord, au près</G>
    </span>
    <span className="confidence sk-ctl">Mesuré</span>
  </p>
)

export function AnalysisSkeleton({ label = 'Ouverture de la régate', note }) {
  return (
    <SkRegion label={label} className="analysis" note={note}>
      <header className="analysis-head">
        <a className="back sk-ctl">
          <Ico size={20} />
          Régates
        </a>
        <div className="title-block">
          <div className="sk-title-input">
            <G>Régate du dimanche</G>
          </div>
          <p className="muted">
            <G>12 juin 2026 · 14:32</G>
          </p>
        </div>
        <div className="head-actions">
          {['GPX', 'CSV', 'JSON'].map((kind) => (
            <Btn key={kind} icon={16}>
              {kind}
            </Btn>
          ))}
          <Btn className="primary">Rapport PDF</Btn>
        </div>
      </header>
      <div className="section-nav">
        {[
          ['Vue d’ensemble', 17],
          ['Performance', 17],
          ['Tactique', 17],
          ['Manœuvres', 17],
          ['Comparaison', 17],
        ].map(([text, size]) => (
          <Btn key={text} icon={size}>
            {text}
          </Btn>
        ))}
      </div>
      <div className="view replay-view overview">
        <div className="replay-main">
          <MapSkeleton />
          <section className="card pad">
            <p className="muted">
              <G>Parcours complet : tous les contrôles sont validés.</G>
            </p>
            <StatGrid
              className="kpis"
              items={[
                ['Temps de course', '1:12:30'],
                ['Distance', '12,4 km'],
                ['Vitesse moyenne', '10,3 nd'],
                ['Vitesse max', '27,3 nd'],
                ['Meilleure 10 s', '24,8 nd'],
                ['VMG au près', '6,2 nd'],
                ['VMG au portant', '9,8 nd'],
                ['Virements · empannages', '8 · 6'],
              ]}
            />
          </section>
          <div className="live card">
            <StatSkeleton label="Vitesse" value="12,4 nd" />
            <StatGrid
              className="stats"
              items={[
                ['Cap fond', '245°'],
                ['Distance', '1,2 km'],
                ['VMG vent', '6,2 nd'],
                ['Angle au vent', '48° tribord'],
                ['VMG bouée', '5,1 nd'],
              ]}
            />
          </div>
          <ChartSkeleton />
        </div>
        <div className="replay-rail">
          <section className="card pad">
            <h2>
              <G>Conditions</G>
            </h2>
            <div className="conditions">
              <p>
                <Ico size={18} />
                <span>
                  <G>Vent constant 245° (ouest-sud-ouest)</G>
                </span>
              </p>
              <p className="muted">
                <G>Vent moyen 14 à 18 nd, rafales jusqu’à 24 nd, 16 à 19 °C · Open-Meteo</G>
              </p>
            </div>
          </section>
          <section className="card pad">
            <h2>
              <G>Bilan en bref</G>
            </h2>
            <div className="preview-list">
              <PointSkeleton tone="good" />
              <PointSkeleton tone="bad" />
              <Btn className="wide">Voir le bilan tactique complet</Btn>
            </div>
          </section>
          <FoldSkeleton title="Parcours et vent" hint="Bouées, lignes, vent, courant" />
          <FoldSkeleton title="Météo historique" hint="Vent et conditions de la date" />
          <FoldSkeleton title="Qualité de la trace" hint="Précision GPS, trous, anomalies" />
          <FoldSkeleton title="Notes" hint="Conditions, réglages, ressenti" />
        </div>
      </div>
    </SkRegion>
  )
}

// ---------- Onglets de l'analyse ----------

const PillsSkeleton = ({ items }) => (
  <div className="pills" aria-hidden="true">
    {items.map((text) => (
      <Btn key={text}>{text}</Btn>
    ))}
  </div>
)

// Carte dont le titre et l'introduction sont connus ; le contenu est fait de lignes grises
const CardSkeleton = ({ title, intro, lines = 3, children }) => (
  <section className="card pad">
    <h2>
      <G>{title}</G>
    </h2>
    {intro && (
      <p className="muted">
        <G>{intro}</G>
      </p>
    )}
    {children ?? (
      <div className="sk-stack" style={{ marginTop: 12 }}>
        {Array.from({ length: lines }, (_, i) => (
          <SkLine key={i} w={i === lines - 1 ? '65%' : '100%'} />
        ))}
      </div>
    )}
  </section>
)

const BestRows = ({ labels }) => (
  <ul className="best-list">
    {labels.map((text) => (
      <li key={text} className="best-row">
        <span className="best-label">
          <G>{text}</G>
        </span>
        <strong>
          <G>24,8 nd</G>
        </strong>
        <span className="muted best-extra">
          <G>14:32:10</G>
        </span>
        <button type="button" tabIndex={-1} disabled className="link">
          <G>Voir</G>
        </button>
      </li>
    ))}
  </ul>
)

export const PerformanceSkeleton = () => (
  <SkRegion label="Chargement des performances" className="view">
    <PillsSkeleton items={['Vitesses', 'VMG et angles', 'Polaires', 'Bâbord / tribord', 'Bords et runs']} />
    <CardSkeleton title="Meilleures vitesses moyennes" intro="Meilleure fenêtre continue de chaque durée, sur la distance parcourue.">
      <BestRows labels={['2 s', '10 s', '30 s', '1 min', '5 min', '10 min']} />
    </CardSkeleton>
    <CardSkeleton title="Meilleurs temps sur distance" intro="Meilleur tronçon continu de chaque distance, sans trou de signal.">
      <BestRows labels={['100 m', '250 m', '500 m', '1 km', '1 mille nautique']} />
    </CardSkeleton>
    <FoldSkeleton title="Statistiques de la trace complète" />
    <FoldSkeleton title="Allures, VMG et bords du parcours" hint="Résumé de performance détaillé" />
  </SkRegion>
)

export const TacticsSkeleton = () => (
  <SkRegion label="Chargement de la tactique" className="view">
    <PillsSkeleton items={['Bilan', 'Départ', 'Bords', 'Bouées']} />
    <CardSkeleton title="Points forts">
      <div className="points">
        <PointSkeleton tone="good" />
        <PointSkeleton tone="good" />
      </div>
    </CardSkeleton>
    <CardSkeleton title="Erreurs détectées">
      <div className="points">
        <PointSkeleton tone="bad" />
        <PointSkeleton tone="bad" />
      </div>
    </CardSkeleton>
    <CardSkeleton title="Axes de progression" lines={3} />
  </SkRegion>
)

const VersusSkeleton = ({ title }) => (
  <CardSkeleton title={title}>
    <div className="versus">
      {['Entrée bâbord', 'Entrée tribord'].map((side) => (
        <div key={side} className="versus-col">
          <h3>
            <G>{side}</G>
          </h3>
          <StatSkeleton label="Distance perdue" value="4,2 m" />
          <StatSkeleton label="Vitesse mini" value="6,1 nd" />
        </div>
      ))}
    </div>
  </CardSkeleton>
)

export const ManeuversSkeleton = () => (
  <SkRegion label="Chargement des manœuvres" className="view">
    <VersusSkeleton title="Virements par amure" />
    <VersusSkeleton title="Empannages par amure" />
    <CardSkeleton title="Détail des manœuvres" lines={6} />
  </SkRegion>
)

export const ComparisonSkeleton = () => (
  <SkRegion label="Chargement de la comparaison" className="view">
    <CardSkeleton
      title="Régates à comparer"
      intro="Choisissez d'autres régates enregistrées : elles sont comparées à celle-ci, chacune avec son vent et son parcours."
    >
      <ul className="pick-list">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <label className="check">
              <Sk w={22} h={22} style={{ flex: 'none', borderRadius: 7 }} />
              <span>
                <G>Entraînement du samedi matin · 12 juin 2026</G>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Btn className="btn">Comparer les trajectoires sur la carte</Btn>
    </CardSkeleton>
  </SkRegion>
)

const SECTION_SKELETONS = {
  performance: PerformanceSkeleton,
  tactics: TacticsSkeleton,
  maneuvers: ManeuversSkeleton,
  comparison: ComparisonSkeleton,
}

// Un squelette propre à chaque onglet de l'analyse
export function SectionSkeleton({ section }) {
  const Section = SECTION_SKELETONS[section] ?? PerformanceSkeleton
  return <Section />
}
