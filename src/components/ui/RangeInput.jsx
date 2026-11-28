// Curseur dont la partie parcourue est colorée (la variable --p pilote le dégradé du rail).
export default function RangeInput({ style, ...props }) {
  const min = Number(props.min ?? 0)
  const max = Number(props.max ?? 100)
  const value = Number(props.value ?? min)
  const percent = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0

  return <input type="range" {...props} style={{ ...style, '--p': `${percent}%` }} />
}
