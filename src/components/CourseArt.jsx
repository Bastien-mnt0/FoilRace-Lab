// Illustration d'accueil : un parcours de régate (lignes de vent, bouées, trace GPS).
const FLOW = Array.from({ length: 9 }, (_, i) => {
  const y = 64 + i * 54
  const a = 22 + (i % 3) * 12
  return `M-20 ${y} C 130 ${y - a}, 250 ${y + a}, 370 ${y} S 570 ${y - a}, 640 ${y + a / 2}`
})

export default function CourseArt() {
  return (
    <svg viewBox="0 0 600 540" role="img" aria-label="Parcours de régate avec trace GPS, bouées et vent">
      {FLOW.map((d, i) => (
        <path key={d} className="art-flow" d={d} opacity={0.35 + (i % 3) * 0.22} />
      ))}

      <path className="art-course" d="M232 452 L398 124 L474 330 Z" />

      <path
        className="art-track"
        d="M236 450 C 262 408, 292 392, 306 350 C 318 312, 268 292, 282 250 C 296 208, 350 196, 370 160 C 380 142, 388 132, 398 124 C 446 156, 478 238, 474 330 C 468 392, 382 448, 266 458"
      />

      <line className="art-start" x1="196" y1="462" x2="304" y2="470" />

      <circle className="art-buoy" cx="398" cy="124" r="15" />
      <text className="art-label" x="398" y="129">
        1
      </text>
      <circle className="art-buoy" cx="474" cy="330" r="15" />
      <text className="art-label" x="474" y="335">
        2
      </text>

      <path className="art-boat" d="M266 458 L254 436 L270 443 L286 436 Z" transform="rotate(-96 266 450)" />

      <g transform="translate(70 92)">
        <path className="art-wind" d="M0 0 12 22H5v30H-5V22h-12z" />
        <text className="art-note" x="0" y="76">
          VENT
        </text>
      </g>
    </svg>
  )
}
