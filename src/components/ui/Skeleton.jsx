// Chargement « squelette » : un seul composant de base (Sk) et des gabarits qui reprennent la mise en page
// réelle des écrans (mêmes classes CSS), pour que le contenu remplace le squelette sans décalage.
// Les squelettes sont purement visuels : la zone annonce « chargement » une seule fois aux lecteurs d'écran.

import { useAuth } from '../../hooks/useCloud.js'
import { cloudConfigured } from '../../lib/cloud/config.js'
import { isGuestDevice } from '../../lib/session.js'

export function Sk({ w, h, className = '', style }) {
  return <span className={`sk ${className}`} style={{ width: w, height: h, ...style }} aria-hidden="true" />
}

export const SkLine = ({ w = '100%', h = 12, className = '' }) => <Sk w={w} h={h} className={`sk-line ${className}`} />

// Enveloppe d'une zone en chargement.
export function SkRegion({ label = 'Chargement en cours', className = '', children, note }) {
  return (
    <div className={`sk-region ${className}`} role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
      {note && (
        <p className="muted sk-note" aria-hidden="true">
          {note}
        </p>
      )}
    </div>
  )
}

export const StatSkeleton = ({ w = 80, h = 28 }) => (
  <div className="stat">
    <SkLine w={70} h={11} />
    <strong>
      <Sk w={w} h={h} />
    </strong>
  </div>
)

export const StatsSkeleton = ({ count = 3, className = 'stats three' }) => (
  <div className={className}>
    {Array.from({ length: count }, (_, i) => (
      <StatSkeleton key={i} />
    ))}
  </div>
)

// Navigation du haut (Régates, Bibliothèque, Comparer) et avatar : mêmes classes que la vraie barre.
// Chaque pastille contient le vrai libellé, rendu invisible : elle prend exactement la taille du vrai lien,
// donc la barre ne bouge pas quand elle est remplacée (sur mobile, la barre d'onglets flottante aussi).
export const NavSkeleton = ({ guest = false }) => (
  <>
    <div className="nav sk-nav" aria-hidden="true">
      {['Régates', 'Bibliothèque', 'Comparer'].map((label) => (
        <span key={label} className="sk sk-pill">
          <i />
          <span>{label}</span>
        </span>
      ))}
    </div>
    <div className="account-side" aria-hidden="true">
      {guest ? (
        <>
          {/* Mode sans compte : badge « données locales » et bouton Google, comme la vraie barre */}
          <span className="sk sk-pill sk-local">
            <i />
            <span>Données locales · non synchronisées</span>
          </span>
          <span className="sk sk-pill sk-google small">
            <i />
            <span>Se connecter avec Google</span>
          </span>
        </>
      ) : (
        <Sk w={34} h={34} className="sk-round" />
      )}
    </div>
  </>
)

// Bandeau de synchronisation (CloudBanner compact) : même cadre et mêmes classes que le vrai bandeau ; les textes,
// invisibles mais présents, fixent la hauteur exacte. Seules les barres grises sont visibles.
export const SyncBannerSkeleton = () => (
  <aside className="cloud-banner compact sk-banner" aria-hidden="true">
    <Sk w={20} h={20} className="sk-round" />
    <div>
      <span className="sync-badge">
        <i className="sync-dot" />
        <span>Synchronisé</span>
        <small>· dernière synchro à l’instant</small>
        <Sk className="sk-line sk-banner-bar" />
      </span>
    </div>
  </aside>
)

// Même chose pour le mode sans compte : invitation à se connecter (texte long + bouton Google).
export const GuestBannerSkeleton = () => (
  <aside className="cloud-banner compact sk-banner sk-banner-guest" aria-hidden="true">
    <Sk w={20} h={20} className="sk-round" />
    <div className="sk-banner-text">
      <strong>Utilisation sans compte : données uniquement sur cet appareil</strong>
      <p className="muted">
        Vos régates sont enregistrées dans ce navigateur, sans synchronisation : elles ne sont pas disponibles sur vos autres appareils. Connectez-vous avec Google pour les sauvegarder dans le cloud ; rien n’est transféré sans votre accord.{' '}
        <a href="/confidentialite.html" tabIndex={-1}>Données et confidentialité</a>
      </p>
      <Sk className="sk-line sk-banner-bar" style={{ top: 6, width: 'min(380px, 70%)' }} />
      <Sk className="sk-line sk-banner-bar" style={{ top: 34 }} />
      <Sk className="sk-line sk-banner-bar" style={{ top: 54, width: '72%' }} />
    </div>
    <span className="sk sk-pill sk-google">
      <i />
      <span>Se connecter avec Google</span>
    </span>
  </aside>
)

export const PageHeadSkeleton = ({ action = true }) => (
  <header className="page-head">
    <div className="sk-stack">
      <SkLine w={110} h={11} />
      <Sk w={220} h={34} className="sk-title" />
    </div>
    {action && <Sk w={190} h={44} className="sk-pill" />}
  </header>
)

export const RaceRowsSkeleton = ({ rows = 4 }) => (
  <ul className="race-list card">
    {Array.from({ length: rows }, (_, i) => (
      <li key={i} className="race-row">
        <Sk className="sk-preview" />
        <div className="sk-stack">
          <SkLine w="55%" h={16} />
          <SkLine w="30%" />
        </div>
        <div className="sk-metrics">
          {[0, 1, 2].map((n) => (
            <div key={n}>
              <SkLine w={44} h={10} />
              <SkLine w={60} h={14} />
            </div>
          ))}
        </div>
        <Sk w={120} h={32} className="sk-pill" />
      </li>
    ))}
  </ul>
)

// Tableau de bord : en-tête, bilan de saison, dernière régate, historique.
export function DashboardSkeleton({ label = 'Chargement des régates' }) {
  const { status } = useAuth()
  // Sans compte : le bandeau d'invitation (plus haut) ; sinon le bandeau de synchronisation.
  const guest = status === 'signed-out' || (status === 'loading' && isGuestDevice())
  return (
    <SkRegion label={label} className="dashboard">
      <PageHeadSkeleton />
      {cloudConfigured && status !== 'disabled' && (guest ? <GuestBannerSkeleton /> : <SyncBannerSkeleton />)}
      <section className="season">
        {[0, 1, 2].map((i) => (
          <StatSkeleton key={i} w={110} h={34} />
        ))}
      </section>
      <article className="feature card">
        <Sk className="sk-preview" />
        <div className="feature-body">
          <SkLine w={100} h={11} />
          <Sk w="70%" h={30} className="sk-title" />
          <SkLine w="40%" />
          <StatsSkeleton />
          <div className="feature-actions">
            <SkLine w={140} h={16} />
            <Sk w={200} h={32} className="sk-pill" />
          </div>
        </div>
      </article>
      <div className="list-head">
        <SkLine w={110} h={20} />
        <SkLine w={120} h={11} />
      </div>
      <RaceRowsSkeleton />
    </SkRegion>
  )
}

export const MapSkeleton = () => (
  <div className="map-frame">
    <div className="map-stage">
      <Sk className="map sk-map" style={{ borderRadius: 0 }} />
    </div>
  </div>
)

export const ChartSkeleton = ({ height = 124, title = true }) => (
  <figure className="chart card">
    {title && (
      <figcaption>
        <SkLine w={90} h={14} />
        <SkLine w={70} h={12} />
      </figcaption>
    )}
    <Sk className="sk-chart" h={height} />
  </figure>
)

export const CardSkeleton = ({ lines = 4, titleWidth = '40%', children }) => (
  <section className="card pad">
    <div className="sk-stack">
      <SkLine w={titleWidth} h={18} />
      {Array.from({ length: lines }, (_, i) => (
        <SkLine key={i} w={i === lines - 1 ? '65%' : '100%'} />
      ))}
    </div>
    {children}
  </section>
)

// Page d'analyse : en-tête, onglets, carte, indicateurs, courbe et panneaux latéraux.
export function AnalysisSkeleton({ label = 'Ouverture de la régate', note }) {
  return (
    <SkRegion label={label} className="analysis" note={note}>
      <header className="analysis-head">
        <Sk w={110} h={44} className="sk-pill" />
        <div className="title-block sk-stack">
          <Sk w="min(360px, 80%)" h={32} className="sk-title" />
          <SkLine w={170} h={12} />
        </div>
        <div className="head-actions" style={{ display: 'flex', gap: 8 }}>
          <Sk w={96} h={44} className="sk-pill" />
          <Sk w={96} h={44} className="sk-pill" />
        </div>
      </header>
      <div className="section-nav" style={{ position: 'static' }}>
        {[120, 118, 100, 112, 118].map((w, i) => (
          <Sk key={i} w={w} h={44} className="sk-pill" style={{ flex: 'none' }} />
        ))}
      </div>
      <div className="view replay-view overview">
        <div className="replay-main">
          <MapSkeleton />
          <section className="card pad">
            <StatsSkeleton count={4} className="kpis" />
          </section>
          <section className="card pad">
            <StatsSkeleton count={4} className="kpis" />
          </section>
          <ChartSkeleton />
        </div>
        <div className="replay-rail">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={4} titleWidth="55%" />
          <Sk h={56} className="card" style={{ borderRadius: 'var(--r-lg)' }} />
          <Sk h={56} className="card" style={{ borderRadius: 'var(--r-lg)' }} />
        </div>
      </div>
    </SkRegion>
  )
}

// Sections d'analyse chargées à la demande (performance, tactique, manœuvres, comparaison).
export const SectionSkeleton = ({ label = 'Chargement de la section' }) => (
  <SkRegion label={label} className="view">
    <CardSkeleton lines={3} titleWidth="30%">
      <StatsSkeleton count={4} className="kpis" />
    </CardSkeleton>
    <ChartSkeleton height={180} />
    <CardSkeleton lines={5} titleWidth="45%" />
  </SkRegion>
)

export function LibrarySkeleton({ label = 'Chargement de la bibliothèque' }) {
  return (
    <SkRegion label={label} className="library">
      <PageHeadSkeleton action={false} />
      <div className="library-tools">
        <Sk h={44} className="sk-pill" style={{ flex: 1, minWidth: 180 }} />
        <Sk w={150} h={44} className="sk-pill" />
        <Sk w={190} h={44} className="sk-pill" />
      </div>
      <ul className="library-list">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="library-item card">
            <Sk className="sk-preview" />
            <div className="library-main sk-stack">
              <SkLine w="45%" h={16} />
              <SkLine w="65%" />
              <SkLine w="35%" />
            </div>
            <div className="library-side">
              <Sk w={80} h={28} className="sk-pill" />
            </div>
          </li>
        ))}
      </ul>
    </SkRegion>
  )
}

export function CompareSkeleton({ label = 'Chargement des régates' }) {
  return (
    <SkRegion label={label} className="compare">
      <PageHeadSkeleton action={false} />
      <section className="card picker pad">
        <div className="sk-stack">
          <SkLine w="60%" />
          {[0, 1, 2, 3].map((i) => (
            <SkLine key={i} w={`${50 + ((i * 13) % 35)}%`} h={16} />
          ))}
        </div>
      </section>
    </SkRegion>
  )
}

export const PageSkeleton = ({ label = 'Chargement de la page' }) => (
  <SkRegion label={label}>
    <PageHeadSkeleton action={false} />
    <CardSkeleton lines={4} />
    <div style={{ height: 16 }} />
    <CardSkeleton lines={3} titleWidth="30%" />
  </SkRegion>
)
