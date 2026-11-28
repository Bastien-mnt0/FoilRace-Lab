// Cadran compact : rose graduée et aiguille orientée. Utilisé pour le vent et le courant.
const TICKS = Array.from({ length: 12 }, (_, i) => i * 30)

export default function Dial({ label, value, angle, flow = false, title }) {
  return (
    <div className={`dial${flow ? ' flow' : ''}`} title={title}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle className="ring" cx="22" cy="22" r="20.5" />
        {TICKS.filter((deg) => deg !== 0).map((deg) => (
          <line
            key={deg}
            className="tick"
            x1="22"
            x2="22"
            y1={deg % 90 === 0 ? 3 : 3.6}
            y2={deg % 90 === 0 ? 6.4 : 5.4}
            transform={`rotate(${deg} 22 22)`}
          />
        ))}
        <text className="north" x="22" y="9.2">
          N
        </text>
        <path
          className="needle"
          d="M22 12.5 28 25.5 24 24.2V33h-4v-8.8L16 25.5z"
          transform={`rotate(${angle} 22 22)`}
        />
      </svg>
      <span className="dial-text">
        <small>{label}</small>
        <strong>{value}</strong>
      </span>
    </div>
  )
}
