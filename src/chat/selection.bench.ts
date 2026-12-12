import { it } from 'vitest'
import type { Entry } from '../../shared/bridge'
import { EMPTY_THREAD, harnessState, type ThreadEvent } from '../harnessState'
import { type SelectionEvent, selectionOf } from './selection'

const entries: Entry[] = Array.from({ length: 30_000 }, (_, index) => ({
  kind: index % 2 === 0 ? 'user' : 'bot',
  at: index,
  seq: index * 2 + 1,
  text: `Message ${index}`,
}))
const state = { chief: { ...EMPTY_THREAD, entries } }
const next: ThreadEvent = {
  kind: 'entry',
  botId: 'chief',
  entry: { kind: 'user', at: entries.length, seq: entries.length * 2 + 1, text: 'Next' },
}
const first = selectionOf(null, { kind: 'start', seq: 1 }, entries)
const all: SelectionEvent = { kind: 'all' }

const operations: [string, () => void][] = [
  ['select all and clear 30,000 messages', () => selectionOf(selectionOf(first, all, entries), all, entries)],
  ['append a message after 30,000 entries', () => harnessState(state, next)],
]

for (const [name, run] of operations)
  it(name, async ({ bench }) => {
    await bench(name, run).run({ time: 350, warmupTime: 75, iterations: 10, warmupIterations: 3 })
  })
