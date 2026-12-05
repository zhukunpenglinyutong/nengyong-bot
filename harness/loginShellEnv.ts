import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const SHELL_TIMEOUT_MS = 10_000
const ENV_MAX_BYTES = 10_000_000
const MARKER = '__NENGYONGBOT_ENV__'
// PATH on its own as well: an `env` without -0 prints nothing, and PATH alone still finds npx and node
const SCRIPT = `printf '${MARKER}%s${MARKER}' "$PATH"; /usr/bin/env -0; printf '${MARKER}'`
let cached: Promise<Record<string, string> | undefined> | null = null

/** The environment of the user's login shell, read once; undefined on Windows or when the shell cannot be read. */
export function loginShellEnv(): Promise<Record<string, string> | undefined> {
  cached ??= readLoginShellEnv()
  return cached
}

/** Reads it again: what the user just installed may have added to their profile. */
export function rereadLoginShellEnv(): Promise<Record<string, string> | undefined> {
  cached = readLoginShellEnv()
  return cached
}

/** The PATH of the user's login shell. */
export async function loginShellPath(): Promise<string | undefined> {
  return (await loginShellEnv())?.PATH
}

// an app opened from Finder or the Dock gets launchd's bare environment, without Homebrew or nvm, so npx and node are missing
async function readLoginShellEnv(): Promise<Record<string, string> | undefined> {
  if (process.platform === 'win32') return undefined
  try {
    const { stdout } = await promisify(execFile)(process.env.SHELL || '/bin/sh', ['-ilc', SCRIPT], {
      timeout: SHELL_TIMEOUT_MS,
      maxBuffer: ENV_MAX_BYTES,
    })
    const [, shellPath, listed = ''] = stdout.split(MARKER)
    if (!shellPath) return undefined
    const variables = listed.split('\0').flatMap((line) => {
      const at = line.indexOf('=')
      return at > 0 ? [[line.slice(0, at), line.slice(at + 1)]] : []
    })
    return { ...Object.fromEntries(variables), PATH: shellPath }
  } catch (error) {
    console.error('could not read the environment of the login shell:', error)
    return undefined
  }
}
