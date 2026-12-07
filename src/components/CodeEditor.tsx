import { useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'

const KEYWORDS = new Set(['def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'import', 'from', 'as', 'class', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'pass', 'break', 'continue', 'global', 'nonlocal', 'yield', 'is', 'del', 'assert'])
const CONSTANTS = new Set(['True', 'False', 'None'])
const BUILTINS = new Set(['print', 'input', 'int', 'float', 'str', 'len', 'range', 'list', 'dict', 'set', 'tuple', 'sorted', 'sum', 'min', 'max', 'abs', 'enumerate', 'zip', 'map', 'filter', 'round', 'isinstance', 'ValueError', 'ZeroDivisionError', 'Exception'])
const TOKEN = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(\b\d+(?:\.\d*)?\b|\.\d+\b)|([A-Za-z_À-ɏ][\wÀ-ɏ]*)/g

function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of code.matchAll(TOKEN)) {
    if (m.index! > last) out.push(code.slice(last, m.index))
    const [text, comment, string, number, word] = m
    let cls = ''
    if (comment) cls = 'tk-comment'
    else if (string) cls = 'tk-string'
    else if (number) cls = 'tk-number'
    else if (word && KEYWORDS.has(word)) cls = 'tk-keyword'
    else if (word && CONSTANTS.has(word)) cls = 'tk-constant'
    else if (word && BUILTINS.has(word)) cls = 'tk-builtin'
    else if (word && code.slice(m.index! + text.length).trimStart().startsWith('(')) cls = 'tk-call'
    out.push(cls ? <span key={i++} className={cls}>{text}</span> : text)
    last = m.index! + text.length
  }
  out.push(code.slice(last) + '\n')
  return out
}

export function CodeEditor({ value, onChange, onRun }: { value: string; onChange: (v: string) => void; onRun?: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const pre = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const lines = value.split('\n').length
  const colored = useMemo(() => highlight(value), [value])

  const edit = (text: string, start: number, end: number, insert: string, caret: number) => {
    onChange(text.slice(0, start) + insert + text.slice(end))
    requestAnimationFrame(() => area.current?.setSelectionRange(caret, caret))
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget
    const { selectionStart: s, selectionEnd: t, value: v } = el
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onRun?.(); return }
    if (e.key === 'Tab') {
      e.preventDefault()
      const lineStart = v.lastIndexOf('\n', s - 1) + 1
      if (e.shiftKey) {
        const removable = v.slice(lineStart, lineStart + 4).match(/^ {1,4}/)?.[0].length ?? 0
        if (removable) edit(v, lineStart, lineStart + removable, '', Math.max(lineStart, s - removable))
      } else if (s !== t && v.slice(s, t).includes('\n')) {
        const block = v.slice(lineStart, t).replace(/^/gm, '    ')
        onChange(v.slice(0, lineStart) + block + v.slice(t))
      } else {
        edit(v, s, t, '    ', s + 4)
      }
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const lineStart = v.lastIndexOf('\n', s - 1) + 1
      const line = v.slice(lineStart, s)
      let indent = line.match(/^ */)![0]
      if (/:\s*(#.*)?$/.test(line)) indent += '    '
      if (/^\s*(return|pass|break|continue|raise)\b/.test(line)) indent = indent.slice(4)
      edit(v, s, t, '\n' + indent, s + 1 + indent.length)
      return
    }
    if (e.key === 'Backspace' && s === t && s > 0) {
      const lineStart = v.lastIndexOf('\n', s - 1) + 1
      const before = v.slice(lineStart, s)
      if (before.length && /^ +$/.test(before) && before.length % 4 === 0) {
        e.preventDefault()
        edit(v, s - 4, s, '', s - 4)
      }
    }
  }

  const sync = () => {
    if (!area.current) return
    if (pre.current) { pre.current.scrollTop = area.current.scrollTop; pre.current.scrollLeft = area.current.scrollLeft }
    if (gutter.current) gutter.current.scrollTop = area.current.scrollTop
  }

  return (
    <div className="editor">
      <div className="gutter" ref={gutter} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}
      </div>
      <div className="editor-body">
        <pre ref={pre} aria-hidden="true">{colored}</pre>
        <textarea ref={area} value={value} onChange={e => onChange(e.target.value)} onKeyDown={onKey} onScroll={sync}
          spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Python-kód szerkesztő" />
      </div>
    </div>
  )
}
