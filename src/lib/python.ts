// Runs Python solutions in a Pyodide Web Worker that can be stopped when it hangs.
export interface TestResult { label: string; ok: boolean; got: string; expected: string; stdout: string }
export interface RunResult { error?: string; results: TestResult[] }

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: { result?: RunResult; ready?: boolean; error?: string }) => void }>()

function spawn() {
  worker = new Worker(new URL('./py.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = e => {
    const entry = waiting.get(e.data.id)
    if (entry) { waiting.delete(e.data.id); entry.resolve(e.data) }
  }
  return worker
}

function send(message: object, timeout: number) {
  const w = worker ?? spawn()
  const id = ++seq
  return new Promise<{ result?: RunResult; ready?: boolean; error?: string }>(resolve => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      w.terminate()
      if (worker === w) worker = null
      resolve({ error: 'timeout' })
    }, timeout)
    waiting.set(id, { resolve: v => { clearTimeout(timer); resolve(v) } })
    w.postMessage({ id, base: import.meta.env.BASE_URL, ...message })
  })
}

let booted = false
export async function bootPython() {
  const r = await send({ type: 'boot' }, 90000)
  if (r.error) throw new Error(r.error === 'timeout' ? 'A Python-futtatókörnyezet betöltése túl sokáig tartott.' : r.error)
  booted = true
}

export async function runPython(code: string, tests: unknown[]): Promise<RunResult> {
  if (!booted) await bootPython()
  const r = await send({ type: 'run', code, tests }, 8000)
  if (r.error === 'timeout') {
    booted = false
    return { error: 'Időtúllépés: a programod 8 másodpercnél tovább futott. Lehet, hogy végtelen ciklus van benne?', results: [] }
  }
  if (r.error) return { error: r.error, results: [] }
  return r.result!
}
