// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { loginShellPath, rereadLoginShellEnv } from './loginShellEnv'

const MARKER = '__NENGYONGBOT_ENV__'

/** A stand-in login shell that prints `output` whatever it is asked to run. */
function fakeShell(output: string) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'login-shell-')), 'shell')
  fs.writeFileSync(file, `#!/bin/sh\nprintf '${output}'\n`, { mode: 0o755 })
  vi.stubEnv('SHELL', file)
}

afterEach(() => vi.unstubAllEnvs())

it('reads every variable of the login shell, values with = and line breaks in them included', async () => {
  fakeShell(`hello from .zshrc${MARKER}/opt/bin:/usr/bin${MARKER}A=1\\000B=x=y\\nz\\000${MARKER}`)
  expect(await rereadLoginShellEnv()).toEqual({ A: '1', B: 'x=y\nz', PATH: '/opt/bin:/usr/bin' })
  expect(await loginShellPath()).toBe('/opt/bin:/usr/bin')
})

it('still has the PATH when the shell lists no variables', async () => {
  fakeShell(`${MARKER}/opt/bin${MARKER}${MARKER}`)
  expect(await rereadLoginShellEnv()).toEqual({ PATH: '/opt/bin' })
})

it('has nothing when the shell prints no PATH', async () => {
  fakeShell('nothing here')
  expect(await rereadLoginShellEnv()).toBeUndefined()
})
