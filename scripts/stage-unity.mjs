import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { dataDir, fileExists, fingerprint, gameDir, partFilename, partLimit, playerPaths, relativePath } from './unity-release.mjs'

const release = join(dataDir, 'release')
const packed = await fileExists(join(release, 'manifest.json'))
const outputs = resolve(gameDir, '_unity')
await mkdir(outputs, { recursive: true })
const staging = await mkdtemp(join(outputs, 'stage-'))

try {
  const { config, files } = packed ? await stagePacked() : await stageLegacy()
  const revision = await fingerprint(staging, files)
  const destination = join(outputs, revision)
  try { await rename(staging, destination) }
  catch (error) {
    if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code) || !(await stat(destination)).isDirectory()) throw error
  }
  await writeFile(join(gameDir, 'unity-build.json'), JSON.stringify({ ...config, revision, files }) + '\n')
  // Earlier versions reassembled the monolithic file at this path, outside the revision folder.
  await rm(join(gameDir, 'Build', 'WebGL.data.unityweb'), { force: true })
  for (const entry of await readdir(outputs, { withFileTypes: true })) {
    if (entry.isDirectory() && /^[a-f0-9]{20}$/.test(entry.name) && entry.name !== revision)
      await rm(join(outputs, entry.name), { recursive: true })
  }
  const initial = config.data ? [config.data] : config.primary
  const initialFiles = [...initial, config.code, config.framework, config.loader]
  const initialBytes = await Promise.all(initialFiles.map(async file => (await stat(join(destination, file))).size))
  console.log(`Unity release ${revision}: ${(initialBytes.reduce((sum, size) => sum + size, 0) / 1024 ** 2).toFixed(1)} MiB at startup`)
} finally {
  await rm(staging, { recursive: true, force: true })
}

async function assemble(file, sources) {
  const destination = join(staging, relativePath(file))
  await mkdir(dirname(destination), { recursive: true })
  for (const [index, path] of sources.entries())
    await pipeline(createReadStream(path), createWriteStream(destination, { flags: index ? 'a' : 'w' }))
}

async function stagePacked() {
  const { partCounts, ...config } = JSON.parse(await readFile(join(release, 'manifest.json'), 'utf8'))
  const files = Object.keys(partCounts).map(relativePath)
  if (playerPaths(config).some(file => !Object.hasOwn(partCounts, file)))
    throw new Error('The imported Unity release is missing a player file.')
  for (const [file, count] of Object.entries(partCounts)) {
    if (!Number.isInteger(count) || count < 1 || count > 100)
      throw new Error(`Invalid file part count for ${file}`)
    const parts = Array.from({ length: count }, (_, index) => partFilename(release, file, index))
    for (const [index, path] of parts.entries()) {
      const size = (await stat(path)).size
      if (size > partLimit || (index < parts.length - 1 && size !== partLimit) || (parts.length > 1 && !size))
        throw new Error(`Invalid Unity file part: ${file} (${index})`)
    }
    await assemble(file, parts)
  }
  return { config, files }
}

async function stageLegacy() {
  const config = {
    loader: 'Build/WebGL.loader.js',
    framework: 'Build/WebGL.framework.js.unityweb',
    code: 'Build/WebGL.wasm.unityweb',
    data: 'Build/WebGL.data.unityweb',
  }
  const parts = (await readdir(dataDir)).filter(name => /^part-\d\d$/.test(name)).sort()
  if (!parts.length || parts.some((file, i) => file !== `part-${String(i).padStart(2, '0')}`))
    throw new Error('The Unity data parts are missing or incomplete.')
  const sources = parts.map(file => join(dataDir, file))
  if ((await Promise.all(sources.map(async file => (await stat(file)).size))).some(size => !size))
    throw new Error('An existing Unity data part is empty.')
  await assemble(config.data, sources)
  for (const file of [config.loader, config.framework, config.code])
    await copyFile(join(gameDir, file), join(staging, file))
  return { config, files: playerPaths(config) }
}
