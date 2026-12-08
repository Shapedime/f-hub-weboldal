import { useCanvas } from './useCanvas'

interface Thing { x: number; y: number; w: number; h: number; v: number; coin: boolean }

function drawRunner(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lean: number, time: number, flash: number) {
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.scale(w / 58, h / 48)
  ctx.fillStyle = '#0008'
  ctx.beginPath(); ctx.ellipse(0, 25, 28, 4, 0, 0, Math.PI * 2); ctx.fill()
  ctx.rotate(lean * .2)
  const stride = Math.sin(time * 16) * Math.abs(lean) * 4
  ctx.fillStyle = '#209f9c'
  ctx.beginPath(); ctx.roundRect(-20, 12 + stride, 14, 12, 4); ctx.roundRect(6, 12 - stride, 14, 12, 4); ctx.fill()
  ctx.shadowColor = '#f6cc78'; ctx.shadowBlur = 12 + flash * 65
  ctx.fillStyle = flash ? '#fff1be' : '#f6cc78'
  ctx.beginPath(); ctx.roundRect(-28, -16, 56, 32, 12); ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = '#16a7a5'
  ctx.beginPath(); ctx.roundRect(-25, -5, 50, 20, 9); ctx.fill()
  ctx.strokeStyle = '#f6cc78'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(13, -15); ctx.lineTo(17, -23); ctx.stroke()
  ctx.fillStyle = '#86f7e7'
  ctx.beginPath(); ctx.arc(17, -23, 3.5, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#0a2432'
  ctx.beginPath(); ctx.roundRect(-21, -11, 42, 21, 8); ctx.fill()
  ctx.fillStyle = '#a4ffef'
  const eyes = lean * 4
  ctx.beginPath(); ctx.roundRect(-12 + eyes, -5, 6, 8, 3); ctx.roundRect(6 + eyes, -5, 6, 8, 3); ctx.fill()
  ctx.restore()
}

export default function Drop({ onEnd, mode = '' }: { onEnd: (score: number) => void; mode?: string }) {
  const meteor = mode === 'drop-meteor'
  const drift = mode === 'drop-drift'
  const lanes = mode === 'drop-lanes'
  const ref = useCanvas(canvas => {
    const g = { t: 0, x: -1, target: -1, keys: { left: false, right: false }, items: [] as Thing[], spawn: 0.6, coinIn: 1.5, coins: 0, done: false, flash: 0 }
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') { g.keys.left = true; e.preventDefault() }
      if (e.key === 'ArrowRight' || e.key === 'd') { g.keys.right = true; e.preventDefault() }
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') g.keys.left = false
      if (e.key === 'ArrowRight' || e.key === 'd') g.keys.right = false
    }
    const move = (e: PointerEvent) => { g.target = e.clientX - canvas.getBoundingClientRect().left }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerdown', move)
    const dispose = () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerdown', move)
    }

    return {
      dispose,
      frame(ctx, w, h, dt) {
          if (g.x < 0) { g.x = w / 2; g.target = w / 2 }
          g.t += dt
          const speedUp = 1 + g.t / (meteor ? 15 : 25)
          const pw = Math.max(48, Math.min(64, w * 0.12)), ph = 44, py = h - 58
          if (g.keys.left) g.target -= 520 * dt
          if (g.keys.right) g.target += 520 * dt
          g.target = Math.max(pw / 2, Math.min(w - pw / 2, g.target))
          g.x += (g.target - g.x) * Math.min(1, dt * 18)
          g.spawn -= dt
          if (g.spawn <= 0) {
            const v = (meteor ? 210 : 160) * speedUp
            if (lanes) {
              const gap = Math.min(w * .5, Math.max(pw * 1.56, w * .17))
              const left = 20 + Math.random() * Math.max(0, w - gap - 40)
              g.items.push({ x: 0, y: -20, w: left, h: 18, v, coin: false },
                { x: left + gap, y: -20, w: w - left - gap, h: 18, v, coin: false })
              g.spawn = Math.max(.7, 1.65 - g.t / 90)
            } else {
              const width = 40 + Math.random() * Math.min(140, w * 0.18)
              g.items.push({ x: Math.random() * (w - width), y: -20, w: width, h: 18, v: v + Math.random() * 90 * speedUp, coin: false })
              g.spawn = Math.max(0.22, (meteor ? .57 : .75) - g.t / 70)
            }
          }
          g.coinIn -= dt
          if (g.coinIn <= 0) {
            g.items.push({ x: 20 + Math.random() * (w - 40), y: -20, w: 22, h: 22, v: 190 * speedUp, coin: true })
            g.coinIn = 1.1 + Math.random() * 1.4
          }
          const wind = drift ? Math.sin(g.t / 1.7) * 112 : 0
          for (const it of g.items) {
            it.y += it.v * dt
            if (drift) it.x = Math.max(0, Math.min(w - it.w, it.x + wind * dt))
          }
          const left = g.x - pw / 2
          for (const it of g.items) {
            const overlap = it.x < left + pw && it.x + it.w > left && it.y < py + ph && it.y + it.h > py
            if (!overlap) continue
            if (it.coin) { g.coins++; it.y = h + 100; g.flash = 0.25 }
            else if (!g.done) {
              g.done = true
              onEnd(Math.floor(g.t) + g.coins * 5)
              return false
            }
          }
          g.items = g.items.filter(it => it.y < h + 40)
          g.flash = Math.max(0, g.flash - dt)

          const bg = ctx.createLinearGradient(0, 0, 0, h)
          bg.addColorStop(0, '#071a22'); bg.addColorStop(1, '#0a0f1d')
          ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
          for (const it of g.items) {
            ctx.shadowBlur = 18
            if (it.coin) {
              ctx.shadowColor = '#f6cc78'; ctx.fillStyle = '#f6cc78'
              const cx = it.x + 11, cy = it.y + 11
              ctx.beginPath(); ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 10, cy - 3); ctx.lineTo(cx + 6, cy + 10); ctx.lineTo(cx - 6, cy + 10); ctx.lineTo(cx - 10, cy - 3); ctx.closePath(); ctx.fill()
            } else {
              ctx.shadowColor = '#2dd4bf'; ctx.fillStyle = '#2dd4bf'
              ctx.beginPath(); ctx.roundRect(it.x, it.y, it.w, it.h, 6); ctx.fill()
            }
          }
          ctx.shadowBlur = 0
          drawRunner(ctx, left, py, pw, ph, Math.max(-1, Math.min(1, (g.target - g.x) / 30)), g.t, g.flash)
          ctx.fillStyle = '#fff'; ctx.font = '800 22px system-ui'; ctx.textAlign = 'left'
          ctx.fillText(`${Math.floor(g.t) + g.coins * 5} pont`, 16, 34)
          ctx.textAlign = 'right'; ctx.fillStyle = '#f6cc78'
          ctx.fillText(`◆ ${g.coins}`, w - 16, 34)
          if (drift) {
            ctx.fillStyle = '#99f6e4'; ctx.font = '650 14px system-ui'; ctx.textAlign = 'center'
            ctx.fillText(wind >= 0 ? 'Szél →' : '← Szél', w / 2, 60)
          }
      },
    }
  })

  return <canvas ref={ref} className="arcade-canvas" tabIndex={0} />
}
