import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { Entry } from '../shared/bridge'
import type { Decision } from '../shared/decisions'
import { nextAfter, useDecisions } from './useDecisions'

const ask = (seq: number): Decision => ({
  seq,
  at: 0,
  ask: { kind: 'question', question: { question: `第 ${seq} 件？`, answers: ['好'] } },
})
const pending = [ask(3), ask(5), ask(8)]

it('shows the ask after the one that left, or the one before it when the last one left', () => {
  expect(nextAfter(pending, 3)?.seq).toBe(5)
  expect(nextAfter(pending, 5)?.seq).toBe(8)
  expect(nextAfter(pending, 8)?.seq).toBe(5)
})

it('has nothing to show once the only ask left', () => {
  expect(nextAfter([ask(3)], 3)).toBeUndefined()
})

const asked = (seq: number): Entry => ({
  seq,
  at: 0,
  kind: 'tool',
  name: 'ask_user',
  input: {},
  output: { question: `第 ${seq} 件？`, answers: ['好', '不好'] },
})
const decisionsOf = (onIgnore: () => Promise<boolean>) =>
  renderHook<ReturnType<typeof useDecisions>, number[]>(
    (answering: number[]) =>
      useDecisions({ botId: 'chief', entries: [asked(1), asked(2)], answering, onReply: () => true, onIgnore }),
    { initialProps: [] },
  )

it('moves the island on to the next ask once the one shown is answered', () => {
  const { result, rerender } = decisionsOf(async () => true)
  act(() => result.current.show(1))
  act(() => {
    result.current.answer(1, '好')
  })
  rerender([1])
  expect(result.current.shown?.seq).toBe(2)
  expect(result.current.pending.map((decision) => decision.seq)).toEqual([2])
})

it('brings an ask back when ignoring it fails', async () => {
  const { result } = decisionsOf(async () => false)
  await act(async () => result.current.ignore(1))
  expect(result.current.pending.map((decision) => decision.seq)).toEqual([1, 2])
  expect(result.current.ignored).toBeUndefined()
})
