import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const LOCK_FILE = 'nengyongbot.lock'
const SQLITE_BUSY = 5

// Electron's single-instance lock is per profile. Older builds check only the PID file inside the shared home.
export function lockHome(home: string): (() => void) | null {
  fs.mkdirSync(home, { recursive: true })
  const file = path.join(home, LOCK_FILE)
  const guard = new DatabaseSync(`${file}.db`)
  try {
    guard.exec('begin exclusive')
    if (fs.existsSync(file)) {
      if (isHeldByRunningCopy(file)) {
        guard.close()
        return null
      }
      fs.rmSync(file, { force: true })
    }
    fs.writeFileSync(file, String(process.pid), { flag: 'wx' })
  } catch (error) {
    guard.close()
    if (error instanceof Error && 'errcode' in error && error.errcode === SQLITE_BUSY) return null
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return null
    throw error
  }
  return () => {
    if (!guard.isOpen) return
    try {
      fs.rmSync(file, { force: true })
    } finally {
      guard.close()
    }
  }
}

function isHeldByRunningCopy(file: string): boolean {
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }
  const holder = Number(text)
  if (!Number.isInteger(holder) || holder <= 0) return false
  try {
    process.kill(holder, 0)
    return true
  } catch (error) {
    // EPERM: the process is there, this one may just not signal it
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EPERM'
  }
}
