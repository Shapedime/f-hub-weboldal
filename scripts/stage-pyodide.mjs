// Copies the Pyodide runtime from node_modules into public/pyodide so the site serves it itself.
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const from = fileURLToPath(new URL('../node_modules/pyodide/', import.meta.url))
const to = fileURLToPath(new URL('../public/pyodide/', import.meta.url))
const files = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']
await mkdir(to, { recursive: true })
for (const file of files) await copyFile(from + file, to + file)
await writeFile(to + '.htaccess', [
  'AddType application/wasm .wasm',
  'AddType text/javascript .mjs',
  '<IfModule mod_headers.c>',
  '  Header set Cache-Control "public, max-age=604800"',
  '</IfModule>',
  '',
].join('\n'))
console.log('Pyodide staged in public/pyodide')
