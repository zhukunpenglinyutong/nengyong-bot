import { expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { createStreamedReplies, useStreamedReply } from './streamedReplies'

it('says when a reply starts or ends, and keeps its last text after it ended', () => {
  const replies = createStreamedReplies()
  expect(replies.set('chief', '正')).toBe(true)
  expect(replies.set('chief', '正在')).toBe(false)
  expect(replies.set('chief', '')).toBe(true)
  expect(replies.set('chief', '')).toBe(false)
  expect(replies.of('chief')).toBe('正在')
  expect(replies.of('secretary')).toBe('')
})

it('previews a table header while its divider streams in without changing the stored text', () => {
  const replies = createStreamedReplies()
  const partial = '周报\n\n| 仓库 | 数量 |\n| --- | :'
  replies.set('chief', partial)
  const { result, unmount } = renderHook(() => useStreamedReply(replies, 'chief'))
  expect(result.current).toBe('周报\n\n| 仓库 | 数量 |\n|---|---|')
  expect(replies.of('chief')).toBe(partial)
  unmount()
})

it.each(['| A | B |\n| --- | ---: |', '```md\n\n| A | B |\n| --- |', '| A | B |\n| --- | --- |\n| -'])(
  'keeps completed dividers, code and partial data rows unchanged: %s',
  (text) => {
    const replies = createStreamedReplies()
    replies.set('chief', text)
    const { result, unmount } = renderHook(() => useStreamedReply(replies, 'chief'))
    expect(result.current).toBe(text)
    unmount()
  },
)
