import { useCallback, useEffect, useState } from 'react'

export function useReplay(start, end) {
  const [time, setTime] = useState(start)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(10)

  useEffect(() => {
    if (!playing) return undefined
    let previous = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = Math.max(0, now - previous)
      previous = now
      setTime((value) => Math.min(end, value + elapsed * rate))
      frame = requestAnimationFrame(tick)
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
