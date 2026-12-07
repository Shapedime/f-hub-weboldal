/// <reference lib="webworker" />
import harness from './harness.py?raw'

interface Pyodide {
  runPython: (code: string) => unknown
  globals: { get: (name: string) => (...args: unknown[]) => string }
}

let ready: Promise<Pyodide> | null = null

function boot(base: string) {
  if (!ready) {
    ready = (async () => {
      const url = new URL(base + 'pyodide/', self.location.origin).href
      const mod = await import(/* @vite-ignore */ url + 'pyodide.mjs')
      const py: Pyodide = await mod.loadPyodide({ indexURL: url, stdout: () => {}, stderr: () => {} })
      py.runPython(harness)
      return py
    })()
  }
  return ready
}

self.onmessage = async (event: MessageEvent) => {
  const { id, type, base, code, tests } = event.data
  try {
    const py = await boot(base)
    if (type === 'boot') return self.postMessage({ id, ready: true })
    const raw = py.globals.get('sv_run')(code, JSON.stringify(tests))
    self.postMessage({ id, result: JSON.parse(raw) })
  } catch (error) {
    ready = null
    self.postMessage({ id, error: String((error as Error)?.message ?? error) })
  }
}
