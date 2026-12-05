// Jeu d'icônes unique : trait de 1,8 px, extrémités arrondies, grille 24 px.
// Un seul style dans toute l'application, les icônes suivent la couleur du texte.

const ICONS = {
  play: (
    <path
      d="M7.5 4.9v14.2a.9.9 0 0 0 1.37.77l11.3-7.1a.9.9 0 0 0 0-1.54L8.87 4.13A.9.9 0 0 0 7.5 4.9Z"
      fill="currentColor"
    />
  ),
  pause: (
    <>
      <rect x="6" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor" stroke="none" />
      <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  'chevron-left': <path d="m15 5-7 7 7 7" />,
  boat: (
    <>
      <path d="M12 3v12M12 3.5 6 13.5h6M12 6.5l5 7h-5" />
      <path d="M4 17.5h16l-2.2 3H6.2l-2.2-3Z" />
    </>
  ),
  crosshair: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
      <circle cx="12" cy="12" r="1.2" />
    </>
  ),
  'chevron-down': <path d="m5 9 7 7 7-7" />,
  'chevron-right': <path d="m9 5 7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  'arrow-up': <path d="M12 19V5m-6 6 6-6 6 6" />,
  'arrow-down': <path d="M12 5v14m-6-6 6 6 6-6" />,
  trash: (
    <path d="M4 7h16M9.5 7V4.8c0-.4.3-.8.8-.8h3.4c.5 0 .8.4.8.8V7M6.5 7l.8 12.1c0 .5.5.9 1 .9h7.4c.5 0 1-.4 1-.9L17.5 7M10 11v5.5M14 11v5.5" />
  ),
  upload: <path d="M12 15.5V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v2.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V15" />,
  download: <path d="M12 4v11.5m0 0L7.5 11M12 15.5l4.5-4.5M5 15v2.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V15" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5A2 2 0 0 0 13.5 4.5h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  edit: <path d="M4.5 19.5l.9-3.7L16.2 5a1.9 1.9 0 0 1 2.7 0l.1.1a1.9 1.9 0 0 1 0 2.7L8.2 18.6l-3.7.9ZM14.5 6.8l2.7 2.7" />,
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  swap: <path d="M7 4 3.5 7.5 7 11M3.5 7.5h14M17 13l3.5 3.5L17 20m3.5-3.5h-14" />,
  anchor: (
    <>
      <circle cx="12" cy="5" r="2.6" />
      <path d="M12 7.6V21M7.5 11.5h9M4 13.5c.4 3.8 3.9 7 8 7s7.6-3.2 8-7" />
    </>
  ),
  chart: <path d="M5 20v-8M12 20V5M19 20v-5" />,
  route: (
    <>
      <circle cx="6" cy="18.5" r="2.6" />
      <circle cx="18" cy="5.5" r="2.6" />
      <path d="M8.6 18.5h7.4a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.4" />
    </>
  ),
  gauge: (
    <>
      <path d="M4.2 17a8.5 8.5 0 1 1 15.6 0" />
      <path d="m12 14.5 3.6-4.6" />
      <circle cx="12" cy="15" r="1.3" fill="currentColor" />
    </>
  ),
  wind: (
    <path d="M3 8.5h10.5a2.7 2.7 0 1 0-2.6-3.4M3 12.5h15.5a2.8 2.8 0 1 1-2.7 3.5M3 16.5h6.5a2.4 2.4 0 1 1-2.3 3" />
  ),
  repeat: (
    <path d="m17 3 3.5 3.5L17 10M3.5 11.5V11A4.5 4.5 0 0 1 8 6.5h12.5M7 21l-3.5-3.5L7 14m13.5-.5v.5a4.5 4.5 0 0 1-4.5 4.5H3.5" />
  ),
  flag: <path d="M5.5 21V4m0 0h11l-2.4 4 2.4 4h-11" />,
  shield: (
    <>
      <path d="M12 3 4.5 6v5.6c0 4.4 3 8 7.5 9.4 4.5-1.4 7.5-5 7.5-9.4V6z" />
      <path d="m8.8 12 2.3 2.3 4.1-4.5" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z" />
      <path d="M14 3v5h5M9 13h6M9 16.5h4" />
    </>
  ),
  library: (
    <>
      <rect x="4" y="4.5" width="16" height="4.5" rx="1.5" />
      <rect x="4" y="10.5" width="16" height="4.5" rx="1.5" />
      <rect x="4" y="16.5" width="16" height="3.5" rx="1.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 20c.7-3.6 3.5-5.6 7.2-5.6s6.5 2 7.2 5.6" />
    </>
  ),
  cloud: <path d="M7 18.5h10.2a4 4 0 0 0 .7-7.94A5.5 5.5 0 0 0 7.3 9.4 4.6 4.6 0 0 0 7 18.5Z" />,
  'cloud-off': <path d="M4 4l16 16M9.2 5.8a5.5 5.5 0 0 1 8.7 4.76A4 4 0 0 1 19 17.6M7 18.5a4.6 4.6 0 0 1-.9-9" />,
  logout: <path d="M10 4.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3M15 8l4 4-4 4M19 12H9.5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.2" />
      <path d="m16 16 4 4" />
    </>
  ),
  refresh: <path d="M19 6v4.5h-4.5M5 18v-4.5h4.5M18.4 10.5A6.8 6.8 0 0 0 6 8.2M5.6 13.5A6.8 6.8 0 0 0 18 15.8" />,
  alert: <path d="M12 4 3.5 19h17L12 4ZM12 10v4M12 16.6v.1" />,
  // Chute : flèche qui plonge dans la vague
  fall: (
    <>
      <path d="M12 3.5v9m0 0-3.6-3.6M12 12.5l3.6-3.6" />
      <path d="M3.5 17c1.7 0 1.7 1.8 3.4 1.8s1.7-1.8 3.4-1.8 1.7 1.8 3.4 1.8 1.7-1.8 3.4-1.8 1.7 1.8 3.4 1.8" />
    </>
  ),
  // Coloration de la trace : trait dégradé
  palette: (
    <>
      <path d="M4 17c3-9 5 3 8-5s5-3 8-8" />
      <path d="M4 21h16" />
    </>
  ),
  maneuver: (
    <>
      <path d="M5 19c0-6 3-8 7-9s7-3 7-6" />
      <path d="m15.5 4 3.5 0-0 3.5" />
    </>
  ),
}

export default function Icon({ name, size = 20, className = '', ...rest }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {ICONS[name]}
    </svg>
  )
}
