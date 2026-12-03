import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { dataDir, fileExists, fromGeneratedIndex, listFiles, partFilename, partLimit, playerPaths } from './unity-release.mjs'

if (process.argv.length !== 3) throw new Error('Usage: npm run import:unity -- <Unity WebGL output directory>')
const source = resolve(process.argv[2])
const config = fromGeneratedIndex(await readFile(join(source, 'index.html'), 'utf8'))
let streaming = []
try { streaming = (await listFiles(join(source, 'StreamingAssets'))).map(file => `StreamingAssets/${file}`) }
catch (error) { if (error.code !== 'ENOENT') throw error }
const files = [...new Set([...playerPaths(config), ...streaming])]
const current = join(dataDir, 'release')
const staging = await mkdtemp(join(dataDir, 'import-'))
const candidate = join(staging, 'release')
const backup = join(staging, 'previous')
let preserveBackup = false

try {
  const partCounts = {}
  for (const file of files) {
    const path = join(source, file)
    const bytes = (await stat(path)).size
    const count = Math.max(1, Math.ceil(bytes / partLimit))
    if (count > 100) throw new Error(`The Unity file has too many parts: ${file}`)
    partCounts[file] = count
    await mkdir(join(candidate, file), { recursive: true })
    for (let index = 0; index < count; index++) {
      const start = index * partLimit
      const destination = partFilename(candidate, file, index)
      if (bytes === 0) { await (await open(destination, 'w')).close(); continue }
      const end = Math.min(start + partLimit, bytes) - 1
      await pipeline(createReadStream(path, { start, end }), createWriteStream(destination))
    }
  }
  await writeFile(join(candidate, 'manifest.json'), JSON.stringify({ ...config, partCounts }, null, 2) + '\n')
  const hadPrevious = await fileExists(join(current, 'manifest.json'))
  if (hadPrevious) await rename(current, backup)
  try { await rename(candidate, current) }
  catch (error) {
    if (hadPrevious) {
      try { await rename(backup, current) }
      catch (restoreError) {
        preserveBackup = true
        throw new AggregateError([error, restoreError], `Previous Unity release is in ${backup}`)
      }
    }
    throw error
  }
  console.log(`Imported ${files.length} Unity files. Run npm run build to stage the website.`)
} finally {
  if (!preserveBackup) await rm(staging, { recursive: true, force: true })
}
