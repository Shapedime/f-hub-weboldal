import { useCanvas } from './useCanvas'

interface Target { x: number; y: number; born: number; life: number; r: number; hue: number; decoy: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; hue: number }
const DURATION = 30

export default function Reflex({ onEnd, mode = '' }: { onEnd: (score: number) => void; mode?: string }) {
  const focus = mode === 'reflex-focus'
  const rush = mode === 'reflex-rush'
  const decoys = mode === 'reflex-decoys'
  const ref = useCanvas(canvas => {
    const g = { t: 0, score: 0, misses: 0, next: 0.4, targets: [] as Target[], sparks: [] as Spark[], done: false }

    const hit = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      const x = e.clientX - box.left, y = e.clientY - box.top
      const index = g.targets.findLastIndex(t => (t.x - x) ** 2 + (t.y - y) ** 2 <= (t.r + (focus ? 2 : 6)) ** 2)
      if (index < 0) { g.misses++; return }
      const [t] = g.targets.splice(index, 1)
      if (t.decoy) { g.score = Math.max(0, g.score - 2); return }
      g.score++
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 160
        g.sparks.push({ x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, hue: t.hue })
      }
    }
    canvas.addEventListener('pointerdown', hit)

    return {
      dispose: () => canvas.removeEventListener('pointerdown', hit),
      frame(ctx, w, h, dt) {
          g.t += dt
          const p = Math.min(1, g.t / DURATION)
          g.next -= dt
          if (g.next <= 0 && g.targets.length < 4) {
            const r = (34 - p * 14) * (focus ? 0.65 : 1)
            const decoy = decoys && Math.random() < 0.3
            g.targets.push({ x: r + Math.random() * (w - 2 * r), y: 50 + r + Math.random() * (h - 60 - 2 * r),
              born: g.t, life: (1.7 - p * 0.8) * (rush ? .68 : 1), r, decoy, hue: decoy ? 0 : [320, 280, 190, 45][Math.floor(Math.random() * 4)] })
            g.next = (0.85 - p * 0.45) * (rush ? .68 : 1)
          }
          g.targets = g.targets.filter(t => g.t - t.born < t.life)
          ctx.fillStyle = '#080b16'
          ctx.fillRect(0, 0, w, h)
          ctx.strokeStyle = 'rgba(255,255,255,.04)'
          for (let x = 0; x < w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
          for (let y = 0; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
          for (const t of g.targets) {
            const k = 1 - (g.t - t.born) / t.life
            ctx.shadowBlur = 24; ctx.shadowColor = `hsl(${t.hue} 90% 60%)`
            ctx.strokeStyle = `hsl(${t.hue} 90% 65%)`; ctx.lineWidth = 4
            ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.stroke()
            ctx.fillStyle = `hsla(${t.hue} 90% 60% / .85)`
            ctx.beginPath()
            if (t.decoy) {
              const mark = t.r * .46
              ctx.moveTo(t.x - mark, t.y - mark); ctx.lineTo(t.x + mark, t.y + mark)
              ctx.moveTo(t.x - mark, t.y + mark); ctx.lineTo(t.x + mark, t.y - mark); ctx.stroke()
            } else {
              ctx.arc(t.x, t.y, Math.max(2, t.r * k), 0, Math.PI * 2); ctx.fill()
            }
            ctx.shadowBlur = 0
          }
          g.sparks = g.sparks.filter(sp => (sp.life -= dt) > 0)
          for (const sp of g.sparks) {
            sp.x += sp.vx * dt; sp.y += sp.vy * dt
            ctx.fillStyle = `hsla(${sp.hue} 90% 65% / ${sp.life * 2})`
            ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4)
          }
          ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, 0, w, 6)
          ctx.fillStyle = '#f472b6'; ctx.fillRect(0, 0, w * (1 - p), 6)
          ctx.fillStyle = '#fff'; ctx.font = '800 22px system-ui'; ctx.textAlign = 'left'
          ctx.fillText(`${g.score} pont`, 16, 38)
          ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.7)'
          ctx.fillText(`${Math.ceil(DURATION - g.t)} mp`, w - 16, 38)
          if (g.t >= DURATION && !g.done) {
            g.done = true
            onEnd(g.score)
            return false
          }
      },
    }
  })

  return <canvas ref={ref} className="arcade-canvas crosshair" />
}
