import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { CodeEditor } from '../components/CodeEditor'
import { DimeIcon } from '../components/Dime'
import { Icon } from '../components/Icons'
import challengesData from '../data/challenges.json'
import { api } from '../lib/api'
import { dime } from '../lib/format'
import { bootPython, runPython, type RunResult } from '../lib/python'
import { Link } from '../lib/router'
import { useSession } from '../lib/session-context'
import '../styles/code.css'

type Level = 'beginner' | 'medium' | 'hard' | 'pro'
interface Test { label: string; out?: string; call?: string; expect?: string; check?: string; stdin?: string[] }
interface Challenge { id: string; level: Level; title: string; summary: string; description: string; starter: string; hint: string; tests: Test[] }
interface Status { solved: Record<string, { code: string; reward: number; at: number }>; solvers: Record<string, number>; rewards: Record<string, number> }

const challenges = challengesData as Challenge[]
const LEVELS: { id: Level; name: string; blurb: string; reward: number }[] = [
  { id: 'beginner', name: 'Kezdő', blurb: 'Kiírás, változók, ciklusok és az első függvények.', reward: 50 },
  { id: 'medium', name: 'Közepes', blurb: 'Szövegfeldolgozás, szótárak, rekurzió és hatékonyság.', reward: 150 },
  { id: 'hard', name: 'Nehéz', blurb: 'Klasszikus algoritmusok és adatszerkezetek.', reward: 400 },
  { id: 'pro', name: 'Ultra giga mega pro', blurb: 'Csak a legelszántabbaknak. Írj saját mini-fordítót!', reward: 2500 },
]

/** A tiny renderer for the statements: paragraphs, lists, `code` and **bold**. */
function Rich({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] =>
    s.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code>
        : part.startsWith('**') ? <b key={i}>{part.slice(2, -2)}</b>
          : <Fragment key={i}>{part}</Fragment>)
  return (
    <>
      {text.split('\n\n').map((block, i) => {
        const lines = block.split('\n')
        const list = lines.filter(l => l.startsWith('- '))
        if (list.length === lines.length) return <ul key={i}>{list.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>
        if (list.length) {
          const head = lines.filter(l => !l.startsWith('- '))
          return <div key={i}><p>{inline(head.join(' '))}</p><ul>{list.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul></div>
        }
        return <p key={i}>{inline(block.replace(/\n/g, ' '))}</p>
      })}
    </>
  )
}

export default function Code({ id }: { id?: string }) {
  const [status, setStatus] = useState<Status | null>(null)
  const load = useCallback(() => api<Status>('code.status').then(setStatus).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  const challenge = challenges.find(c => c.id === id)
  if (id && challenge) return <Solve key={challenge.id} challenge={challenge} status={status} reload={load} />
  return <Overview status={status} />
}

function Overview({ status }: { status: Status | null }) {
  const solved = status ? Object.keys(status.solved).length : 0
  const earned = status ? Object.values(status.solved).reduce((s, x) => s + x.reward, 0) : 0
  const total = challenges.reduce((s, c) => s + (status?.rewards[c.id] ?? 0), 0)
  return (
    <div className="code-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">Shape Volley Akadémia</span>
          <h1>Kódolj Dime-ért</h1>
          <p>Oldj meg Python-feladatokat közvetlenül a böngészőben, és minden helyes megoldásért egyszer Dime jár. A kódod a gépeden fut, egy igazi Python 3 értelmezőben.</p>
        </div>
        <div className="code-progress card">
          <div className="progress-ring" style={{ '--p': `${(solved / challenges.length) * 100}%` } as CSSProperties}><b>{solved}</b><small>/{challenges.length}</small></div>
          <div><small className="muted">Megszerzett jutalom</small><b className="amount"><DimeIcon /> {dime(earned)} / {dime(total)}</b></div>
        </div>
      </header>
      {LEVELS.map(level => {
        const list = challenges.filter(c => c.level === level.id)
        const done = list.filter(c => status?.solved[c.id]).length
        return (
          <section key={level.id} className={'level level-' + level.id}>
            <div className="level-head">
              <div>
                <h2>{level.name} <span className="pill gold"><DimeIcon size={13} /> {level.reward} / feladat</span></h2>
                <p className="muted">{level.blurb}</p>
              </div>
              <span className="pill">{done}/{list.length} kész</span>
            </div>
            <div className="challenge-grid">
              {list.map((c, i) => {
                const ok = !!status?.solved[c.id]
                return (
                  <Link key={c.id} to={'/kodolas/' + c.id} className={'challenge-card' + (ok ? ' solved' : '')}>
                    <span className="challenge-no">{level.id === 'pro' ? '∞' : String(i + 1).padStart(2, '0')}</span>
                    <div>
                      <h3>{c.title}</h3>
                      <p>{c.summary}</p>
                      <small className="muted">{status?.solvers[c.id] ?? 0} játékos oldotta meg</small>
                    </div>
                    {ok ? <span className="solved-badge"><Icon name="check" size={18} /></span> : <span className="reward"><DimeIcon size={14} />{level.reward}</span>}
                  </Link>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function Solve({ challenge, status, reload }: { challenge: Challenge; status: Status | null; reload: () => void }) {
  const { setBalance, toast } = useSession()
  const storageKey = 'sv-code-' + challenge.id
  const solved = status?.solved[challenge.id]
  const [code, setCode] = useState(() => localStorage.getItem(storageKey) ?? challenge.starter)
  const [result, setResult] = useState<RunResult | null>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'running' | 'failed'>('loading')
  const [bootError, setBootError] = useState('')
  const [hint, setHint] = useState(false)
  const [celebrate, setCelebrate] = useState(0)
  const index = challenges.indexOf(challenge)
  const next = challenges[index + 1]
  const level = LEVELS.find(l => l.id === challenge.level)!

  useEffect(() => {
    let alive = true
    bootPython().then(() => alive && setPhase('ready')).catch(e => { if (alive) { setPhase('failed'); setBootError((e as Error).message) } })
    return () => { alive = false }
  }, [])
  useEffect(() => { localStorage.setItem(storageKey, code) }, [code, storageKey])

  const passed = useMemo(() => !!result && !result.error && result.results.length > 0 && result.results.every(r => r.ok), [result])

  const run = async () => {
    if (phase === 'running' || phase === 'loading') return
    setPhase('running')
    try {
      const r = await runPython(code, challenge.tests)
      setResult(r)
      if (!r.error && r.results.every(x => x.ok)) {
        const reply = await api<{ reward: number; already: boolean; balance: number }>('code.solve', { challenge: challenge.id, code })
        setBalance(reply.balance)
        if (reply.reward > 0) {
          toast('win', `Helyes megoldás! +${dime(reply.reward)} Dime`, challenge.title)
          setCelebrate(c => c + 1)
        } else toast('success', 'Minden teszt átment!', 'Ezt már korábban is megoldottad, ezért most nem jár újabb jutalom.')
        reload()
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setPhase('ready')
    }
  }

  const reset = () => {
    if (confirm('Visszaállítod a kezdő kódot? A mostani kódod elveszik.')) { setCode(challenge.starter); setResult(null) }
  }

  return (
    <div className={'solve level-' + challenge.level}>
      {celebrate > 0 && <Confetti key={celebrate} />}
      <header className="page-head compact">
        <div>
          <Link to="/kodolas" className="back-link">← Összes feladat</Link>
          <h1>{challenge.title}</h1>
        </div>
        <div className="row">
          <span className="pill violet">{level.name}</span>
          <span className="pill gold"><DimeIcon size={13} /> {level.reward}</span>
          {solved && <span className="pill teal"><Icon name="check" size={14} /> Megoldva</span>}
        </div>
      </header>
      <div className="solve-grid">
        <section className="card statement">
          <Rich text={challenge.description} />
          <button className="button ghost small" onClick={() => setHint(h => !h)}><Icon name="spark" size={16} /> {hint ? 'Tipp elrejtése' : 'Kérek egy tippet'}</button>
          {hint && <p className="hint">{challenge.hint}</p>}
          <h3>Tesztek</h3>
          <ul className="tests">
            {challenge.tests.map((t, i) => {
              const r = result?.results[i]
              return (
                <li key={i} className={r ? (r.ok ? 'ok' : 'fail') : ''}>
                  <span className="dot">{r ? (r.ok ? '✓' : '✗') : '•'}</span>
                  <div>
                    <b>{t.label}</b>
                    {t.stdin && <small> bemenet: {t.stdin.join(', ')}</small>}
                    {r && !r.ok && (r.got || r.expected) && (
                      <div className="diff">
                        {r.expected && <span>Várt: <code>{r.expected}</code></span>}
                        <span>Kapott: <code>{r.got || '(semmi)'}</code></span>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
        <section className="workbench">
          <CodeEditor value={code} onChange={setCode} onRun={run} />
          <div className="run-bar">
            <button className="button primary large" onClick={run} disabled={phase !== 'ready'}>
              <Icon name="play" size={18} /> {phase === 'loading' ? 'Python betöltése…' : phase === 'running' ? 'Futtatás…' : 'Futtatás és ellenőrzés'}
            </button>
            <span className="muted kbd-hint">Ctrl + Enter</span>
            <button className="button ghost small" onClick={reset}><Icon name="undo" size={16} /> Kezdő kód</button>
          </div>
          {phase === 'failed' && <p className="error-text">Nem sikerült betölteni a Pythont: {bootError}</p>}
          <div className={'console' + (passed ? ' passed' : result?.error ? ' errored' : '')}>
            {!result && <span className="muted">A kimenet itt jelenik meg. Írd meg a kódot, majd futtasd!</span>}
            {result?.error && <pre className="err">{result.error}</pre>}
            {result && !result.error && (
              <>
                <b>{passed ? '🎉 Minden teszt átment!' : `${result.results.filter(r => r.ok).length}/${result.results.length} teszt ment át.`}</b>
                {result.results.find(r => r.stdout) && <pre>{result.results.find(r => r.stdout)!.stdout}</pre>}
              </>
            )}
          </div>
          {passed && next && <Link to={'/kodolas/' + next.id} className="button teal">Következő feladat: {next.title} →</Link>}
        </section>
      </div>
    </div>
  )
}

function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    left: (i * 37) % 100, delay: (i % 10) * 0.08, hue: [45, 170, 320, 260, 20][i % 5], rot: (i * 53) % 360,
  })), [])
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => <i key={i} style={{ left: p.left + '%', animationDelay: p.delay + 's', background: `hsl(${p.hue} 90% 60%)`, rotate: p.rot + 'deg' }} />)}
    </div>
  )
}
