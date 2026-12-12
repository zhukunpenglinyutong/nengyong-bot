import { useSyncExternalStore } from 'react'

export type StreamedReplies = ReturnType<typeof createStreamedReplies>

/**
 * The text of each bot's reply as it streams in, outside React state so that a token renders only the bubble that shows
 * it. `set` says when a reply starts or ends, for the thread's `isStreaming`; '' ends it and keeps the last text, so the
 * bubble never blanks before it goes.
 */
export function createStreamedReplies() {
  let texts: Record<string, string> = {}
  let streamingIds: ReadonlySet<string> = new Set()
  const listeners = new Set<() => void>()
  return {
    of: (botId: string) => texts[botId] ?? '',
    set(botId: string, text: string): boolean {
      const wasStreaming = streamingIds.has(botId)
      if (!text) {
        streamingIds = new Set([...streamingIds].filter((id) => id !== botId))
        return wasStreaming
      }
      streamingIds = new Set([...streamingIds, botId])
      texts = { ...texts, [botId]: text }
      for (const listener of listeners) listener()
      return !wasStreaming
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function useStreamedReply(replies: StreamedReplies, botId: string): string {
  const text = useSyncExternalStore(replies.subscribe, () => replies.of(botId))
  return previewTableHeader(text)
}

function previewTableHeader(text: string) {
  const line = text.lastIndexOf('\n') + 1
  if (!line || text[line] !== '|') return text
  const divider = text.slice(line)
  if (!/^\|[ |:\t-]*$/.test(divider) || !divider.includes('-')) return text
  const start = text.lastIndexOf('\n', line - 2) + 1
  if (start && text[start - 2] !== '\n') return text
  const header = text.slice(start, line - 1).trimEnd()
  if (!/^\|[^\\`]+\|$/.test(header) || /```|~~~/.test(text)) return text
  const columns = header.split('|').length - 2
  const cells = divider.trimEnd().replace(/\|$/, '').split('|').slice(1)
  if (
    columns < 2 ||
    cells.length > columns ||
    (cells.length === columns && cells.every((cell) => /^:?-+:?$/.test(cell.trim())))
  )
    return text
  return text.slice(0, line) + '|' + '---|'.repeat(columns)
}
