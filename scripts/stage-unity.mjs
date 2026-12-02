import { createReadStream, createWriteStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'

const parts = new URL('../unity-data/', import.meta.url)
const output = new URL('../public/beach-volley/Build/WebGL.data.unityweb', import.meta.url)
const files = (await readdir(parts)).filter(name => /^part-\d\d$/.test(name)).sort()
if (!files.length || files.some((file, i) => file !== `part-${String(i).padStart(2, '0')}`))
  throw new Error('The Unity data parts are missing or incomplete.')
for (const [index, name] of files.entries()) {
  const source = new URL(name, parts)
  if ((await stat(source)).size === 0) throw new Error(`Empty Unity data part ${name}.`)
  await pipeline(createReadStream(source), createWriteStream(output, { flags: index ? 'a' : 'w' }))
}
