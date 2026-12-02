import { useCallback, useEffect, useState } from 'react'

// Le replay met l'état à jour au plus ~30 fois par seconde (au lieu de 60 à 120 selon l'écran) : l'horloge reste exacte,
// car chaque mise à jour avance du temps réellement écoulé, mais les panneaux et la carte sont rendus deux fois moins.
const MIN_FRAME_MS = 32

export function useReplay(start, end) {
  const [time, setTime] = useState(start)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(10)

  useEffect(() => {
    if (!playing) return undefined
    let previous = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick)
      if (now - previous < MIN_FRAME_MS) return
      const elapsed = now - previous
      previous = now
      setTime((value) => Math.min(end, value + elapsed * rate))
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, end])

  useEffect(() => {
    if (playing && time >= end) setPlaying(false)
  }, [playing, time, end])

  const seek = useCallback((value) => setTime(Math.min(end, Math.max(start, value))), [start, end])

  const pause = useCallback(() => setPlaying(false), [])

  const toggle = useCallback(() => {
    if (!playing && time >= end) setTime(start)
    setPlaying(!playing)
  }, [playing, time, start, end])

  return { time, playing, rate, setRate, seek, toggle, pause }
}
