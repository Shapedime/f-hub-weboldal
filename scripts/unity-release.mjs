import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const dataDir = fileURLToPath(new URL('../unity-data/', import.meta.url))
export const gameDir = fileURLToPath(new URL('../public/beach-volley/', import.meta.url))
export const partLimit = 64 * 1024 * 1024

export function relativePath(path) {
  if (typeof path !== 'string' || path.split('/').some(part => !/^(?!\.{1,2}$)[A-Za-z0-9._ -]+$/.test(part)))
    throw new Error(`Invalid Unity file path: ${path}`)
  return path
}

export function playerPaths(config) {
  const core = [config.loader, config.framework, config.code]
  if (!config.data && (!Array.isArray(config.primary) || !config.primary.length || !Array.isArray(config.secondary)))
    throw new Error('The Unity release has no initial data files.')
  return [...new Set([...core, ...(config.data ? [config.data] : [...config.primary, ...config.secondary])].map(relativePath))]
}

export function fromGeneratedIndex(html) {
  const builtFile = key => {
    const match = html.match(new RegExp(`\\b${key}\\s*[:=]\\s*buildUrl\\s*\\+\\s*"\\/([^"]+)"`))
    if (!match) throw new Error(`The generated Unity index is missing ${key}.`)
    return relativePath(`Build/${match[1]}`)
  }
  const files = key => {
    const match = html.match(new RegExp(`\\b${key}\\s*:\\s*(\\[[^\\]]*\\])`))
    return match && JSON.parse(match[1]).map(relativePath)
  }
  const core = { loader: builtFile('loaderUrl'), framework: builtFile('frameworkUrl'), code: builtFile('codeUrl') }
  const primary = files('primaryDataUrls')
  const config = primary
    ? { ...core, primary, secondary: files('secondaryDataUrls') }
    : { ...core, data: builtFile('dataUrl') }
  playerPaths(config)
  return config
}

export async function listFiles(root, folder = root) {
  const entries = await readdir(folder, { withFileTypes: true })
  const branches = await Promise.all(entries.map(entry => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) return listFiles(root, path)
    if (!entry.isFile()) throw new Error(`Unsupported entry: ${path}`)
    return [relativePath(relative(root, path).split(sep).join('/'))]
  }))
  return branches.flat().sort()
}

export async function fileExists(path) {
  try { return (await stat(path)).isFile() }
  catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function fingerprint(root, files) {
  const hash = createHash('sha256')
  for (const file of [...files].sort()) {
    const path = join(root, relativePath(file))
    hash.update(`${file}\0${(await stat(path)).size}\0`)
    for await (const chunk of createReadStream(path)) hash.update(chunk)
  }
  return hash.digest('hex').slice(0, 20)
}

export function partFilename(folder, file, index) {
  return join(folder, relativePath(file), `part-${String(index).padStart(2, '0')}`)
}
