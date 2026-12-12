// @vitest-environment node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { LOCK_FILE, lockHome } from './homeLock'

let home: string
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-lock-'))
})

it('gives the home to one copy at a time', () => {
  const release = lockHome(home)
  expect(release).not.toBeNull()
  expect(lockHome(home)).toBeNull()
  release?.()
  const next = lockHome(home)
  expect(next).not.toBeNull()
  next?.()
})

it('keeps the new holder safe when the old copy releases the home twice', () => {
  const previous = lockHome(home)
  previous?.()
  const current = lockHome(home)
  expect(current).not.toBeNull()
  previous?.()
  expect(fs.readFileSync(path.join(home, LOCK_FILE), 'utf8')).toBe(String(process.pid))
  expect(lockHome(home)).toBeNull()
  current?.()
})

it('lets only one copy replace a stale lock even if another starts after it reads the old pid', () => {
  const file = path.join(home, LOCK_FILE)
  fs.writeFileSync(file, '')
  const holders: (() => void)[] = []
  const start = () => {
    const release = lockHome(home)
    if (release) holders.push(release)
  }
  const read = fs.readFileSync
  const race = vi.spyOn(fs, 'readFileSync').mockImplementationOnce(() => {
    const old = read(file, 'utf8')
    start()
    return old
  })
  try {
    start()
    expect(race).toHaveBeenCalled()
    expect(holders).toHaveLength(1)
  } finally {
    race.mockRestore()
    for (const release of holders) release()
  }
})

it('respects an older running copy that holds only the pid file', () => {
  const file = path.join(home, LOCK_FILE)
  fs.writeFileSync(file, String(process.pid))
  expect(lockHome(home)).toBeNull()
  fs.rmSync(file)
  const release = lockHome(home)
  expect(release).not.toBeNull()
  release?.()
})

it('takes over a lock left behind by a copy that is gone', () => {
  const { stdout } = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], {
    encoding: 'utf8',
  })
  fs.writeFileSync(path.join(home, LOCK_FILE), stdout)
  const release = lockHome(home)
  expect(release).not.toBeNull()
  release?.()
})

it('keeps a lock per home', () => {
  const first = lockHome(home)
  const second = lockHome(fs.mkdtempSync(path.join(os.tmpdir(), 'home-lock-')))
  expect(first).not.toBeNull()
  expect(second).not.toBeNull()
  first?.()
  second?.()
})
