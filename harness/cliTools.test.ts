// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { CLI_TOOLS, createCliTools } from './cliTools'

vi.mock('./loginShellEnv', () => ({ loginShellEnv: async () => undefined, rereadLoginShellEnv: async () => undefined }))

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-tools-bin-'))

beforeAll(() => {
  fs.writeFileSync(path.join(bin, 'ego-browser'), '#!/bin/sh\necho "ego lite 2.2.1"\n', { mode: 0o755 })
  vi.stubEnv('PATH', `${bin}:/usr/bin:/bin`)
})

afterAll(() => {
  vi.unstubAllEnvs()
  fs.rmSync(bin, { recursive: true })
})

it('uses only added CLI tools in task prompts and remembers them after reopening', async () => {
  const home = fs.mkdtempSync(path.join(bin, 'home-'))
  const tools = createCliTools({ home })
  expect(await tools.rules()).toEqual([])
  expect(fs.existsSync(path.join(home, 'cli-tools.json'))).toBe(false)
  expect(() => tools.setAdded('claude', true)).toThrow()
  expect(await tools.setAdded('ego-lite', true)).toContainEqual({
    kind: 'installed',
    id: 'ego-lite',
    name: 'ego lite',
    version: '2.2.1',
    path: path.join(bin, 'ego-browser'),
    isAdded: true,
  })
  const reopened = createCliTools({ home })
  expect(await reopened.rules()).toEqual(CLI_TOOLS.filter(({ id }) => id === 'ego-lite').map(({ rule }) => rule))
  await reopened.setAdded('ego-lite', false)
  expect(await reopened.rules()).toEqual([])
})

it('keeps a CLI tool out of task prompts if adding it could not be saved', async () => {
  const home = fs.mkdtempSync(path.join(bin, 'home-'))
  const tools = createCliTools({ home })
  fs.mkdirSync(path.join(home, 'cli-tools.json'))
  expect(() => tools.setAdded('ego-lite', true)).toThrow(/EISDIR/)
  expect(await tools.rules()).toEqual([])
})
