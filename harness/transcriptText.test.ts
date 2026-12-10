import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { entryText, toMessages } from './transcriptText'
import type { HarnessState } from './types'
import { createWorkspace } from './workspace'

const emptyLibrary = () => createWorkspace(fs.mkdtempSync(path.join(os.tmpdir(), 'transcript-')))

const stamp = { seq: 1, at: 0 }
const state: HarnessState = { userFacts: [], bots: {}, roster: [], pending: [], onboardedAt: null }

it('gives back a tool record as the call it made and the result it got, not a note about them', () => {
  const messages = toMessages(
    'chief',
    [{ ...stamp, kind: 'tool', name: 'read_file', input: { path: 'a.md' }, output: 'z'.repeat(500), toolCallId: 'c1' }],
    state,
    emptyLibrary(),
  )
  expect(messages).toEqual([
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 'c1_1', toolName: 'read_file', input: { path: 'a.md' } }],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 'c1_1',
          toolName: 'read_file',
          output: { type: 'text', value: 'z'.repeat(500) },
        },
      ],
    },
  ])
})

it('merges what a bot said and the calls right after it into one assistant message, then their results', () => {
  const messages = toMessages(
    'chief',
    [
      { ...stamp, seq: 1, kind: 'bot', text: '我先查一下' },
      { ...stamp, seq: 2, kind: 'tool', name: 'read_file', input: { path: 'a.md' }, output: '甲', toolCallId: 'c1' },
      { ...stamp, seq: 3, kind: 'tool', name: 'read_file', input: { path: 'b.md' }, output: '乙', toolCallId: 'c2' },
    ],
    state,
    emptyLibrary(),
  )
  expect(messages).toEqual([
    {
      role: 'assistant',
      content: [
        { type: 'text', text: '我先查一下' },
        { type: 'tool-call', toolCallId: 'c1_2', toolName: 'read_file', input: { path: 'a.md' } },
        { type: 'tool-call', toolCallId: 'c2_3', toolName: 'read_file', input: { path: 'b.md' } },
      ],
    },
    {
      role: 'tool',
      content: [
        { type: 'tool-result', toolCallId: 'c1_2', toolName: 'read_file', output: { type: 'text', value: '甲' } },
      ],
    },
    {
      role: 'tool',
      content: [
        { type: 'tool-result', toolCallId: 'c2_3', toolName: 'read_file', output: { type: 'text', value: '乙' } },
      ],
    },
  ])
})

it('keeps the call ids of two turns apart, since the provider starts numbering them again in every request', () => {
  const messages = toMessages(
    'chief',
    [
      { ...stamp, seq: 1, kind: 'bot', text: '我先查一下' },
      { ...stamp, seq: 2, kind: 'tool', name: 'read_file', input: { path: 'a.md' }, output: '甲', toolCallId: 'c1' },
      { ...stamp, seq: 3, kind: 'bot', text: '查完了' },
      { ...stamp, seq: 6, kind: 'tool', name: 'read_file', input: { path: 'b.md' }, output: '乙', toolCallId: 'c1' },
    ],
    state,
    emptyLibrary(),
  )
  const callIds = messages.flatMap((message) =>
    Array.isArray(message.content)
      ? message.content.flatMap((part) => (part.type === 'tool-call' ? [part.toolCallId] : []))
      : [],
  )
  expect(callIds).toEqual(['c1_2', 'c1_6'])
  const resultIds = messages.flatMap((message) =>
    Array.isArray(message.content)
      ? message.content.flatMap((part) => (part.type === 'tool-result' ? [part.toolCallId] : []))
      : [],
  )
  expect(resultIds).toEqual(callIds)
})

it('rebuilds the call of a record from before call ids were kept, named by its seq', () => {
  const messages = toMessages(
    'chief',
    [{ ...stamp, seq: 5, kind: 'tool', name: 'start_task', input: { title: '日报' }, output: '已开始' }],
    state,
    emptyLibrary(),
  )
  expect(messages).toEqual([
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 'h_5', toolName: 'start_task', input: { title: '日报' } }],
    },
    {
      role: 'tool',
      content: [
        { type: 'tool-result', toolCallId: 'h_5', toolName: 'start_task', output: { type: 'text', value: '已开始' } },
      ],
    },
  ])
})

it('clips a long failure message, which can carry the whole rejected input', () => {
  const error = `Invalid input for tool write_file: ${'x'.repeat(30_000)}`
  const note = entryText({ ...stamp, kind: 'tool', name: 'write_file', input: {}, output: { error } })
  expect(note.startsWith('调用 write_file 失败（参数 {}）：Invalid input for tool write_file')).toBe(true)
  expect(note.length).toBeLessThan(300)
})

it('tells the model a task result is not from the user and where its run is recorded', () => {
  const [message] = toMessages(
    'chief',
    [{ ...stamp, kind: 'task-result', taskId: 't1', title: '日报', status: 'failed', text: '网页打不开' }],
    state,
    emptyLibrary(),
  )
  expect(message).toEqual({
    role: 'user',
    content:
      '（任务「日报」[t1] 失败了，这是任务交回的结论，不是用户发的；过程从 t1#1 开始，可以用 read_history 打开）\n网页打不开',
  })
})

it('tells the model which of its asks the user ignored, and that it was not the user writing', () => {
  const [message] = toMessages('chief', [{ ...stamp, kind: 'ask-ignored', ask: 7 }], state, emptyLibrary())
  expect(message).toEqual({
    role: 'user',
    content:
      '（系统记录，不是用户发的）用户忽略了你在 chief#7 放到他面前的那件事：没有选，也不用再等他；除非情况变了，别再问同一件。',
  })
})

it('names attached files by their library path and sends the images that are still there as images', () => {
  const library = emptyLibrary()
  library.write('uploads/a/图.png', new Uint8Array([1, 2]))
  const [message] = toMessages(
    'chief',
    [
      {
        ...stamp,
        kind: 'user',
        text: '看看',
        attachments: ['uploads/a/图.png', 'uploads/b/表.csv', 'uploads/c/删了.jpg'],
      },
    ],
    state,
    library,
  )
  expect(message).toEqual({
    role: 'user',
    content: [
      {
        type: 'text',
        text: '看看\n\n（用户附上的文件，已存进本地资料库：uploads/a/图.png、uploads/b/表.csv、uploads/c/删了.jpg）',
      },
      { type: 'file', data: Buffer.from([1, 2]), mediaType: 'image/png' },
    ],
  })
})

it('tells the model which mini app the user had open, and which one sent a message for them', () => {
  const sent = (isSentByApp: boolean) =>
    toMessages(
      'chief',
      [{ ...stamp, kind: 'user', text: '改一下', miniApp: { id: 'a1', name: '收入汇总', version: 2, isSentByApp } }],
      state,
      emptyLibrary(),
    )[0]
  expect(sent(false)).toEqual({ role: 'user', content: '（用户发这条消息时开着小程序「收入汇总」[a1] v2）\n改一下' })
  expect(sent(true)).toEqual({ role: 'user', content: '（这条是用户在小程序「收入汇总」[a1] 里点按钮发出的）\n改一下' })
})
