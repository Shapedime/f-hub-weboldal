import { useEffect, useRef } from 'react'

export interface CanvasGame {
  frame: (ctx: CanvasRenderingContext2D, w: number, h: number, dt: number) => boolean | void
  dispose?: () => void
}

/**
 * Creates the game when the canvas mounts, keeps the canvas sized to its box at the
 * device pixel ratio, and runs the frame loop until the game returns false.
 */
export function useCanvas(setup: (canvas: HTMLCanvasElement) => CanvasGame) {
  const ref = useRef<HTMLCanvasElement>(null)
  const create = useRef(setup)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const game = create.current(canvas)
    let w = 0, h = 0, raf = 0, last = performance.now(), stopped = false
    const resize = () => {
      const box = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = box.width; h = box.height
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    const loop = (t: number) => {
      if (stopped) return
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      if (game.frame(ctx, w, h, dt) === false) return
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { stopped = true; cancelAnimationFrame(raf); observer.disconnect(); game.dispose?.() }
  }, [])
  return ref
}
