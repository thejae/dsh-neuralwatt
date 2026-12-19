import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const MAX_FILE_BYTES = 16 * 1024 * 1024

export function dataDir(): string {
  return resolve(process.env.DSH_HOME?.trim() || join(homedir(), '.dsh'), 'cache', 'dsh-neuralwatt')
}

export function dataPath(name: string): string {
  return join(dataDir(), name)
}

export async function readJsonFile<T>(path: string): Promise<T | undefined> {
  try {
    const raw = await readFile(path, 'utf8')
    if (raw.length > MAX_FILE_BYTES) return undefined
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

/** Atomic JSON write; failures leave the previous file intact. */
export async function writeJsonFile(path: string, value: unknown): Promise<boolean> {
  const temporary = `${path}.tmp-${randomUUID()}`
  try {
    const content = JSON.stringify(value)
    if (Buffer.byteLength(content) > MAX_FILE_BYTES) return false
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    await writeFile(temporary, content, { flag: 'wx', mode: 0o600 })
    await rename(temporary, path)
    return true
  } catch {
    await rm(temporary, { force: true }).catch(() => {})
    return false
  }
}
