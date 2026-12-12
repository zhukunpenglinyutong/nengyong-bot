import type { Entry } from '../../shared/bridge'
import {
  CHAT_SEARCH_BOT_HITS,
  CHAT_SEARCH_OVERVIEW_BOTS,
  type ChatSearchGroup,
  type ChatSearchHit,
  ChatSearchRequest,
  type ChatSearchResult,
  searchTokens,
  snippetOf,
} from '../../shared/chatSearch'

/** In-memory search over the demo's transcripts, matching the same semantics as the SQLite index. */
export function demoSearchChats(
  transcripts: ReadonlyMap<string, Entry[]>,
  rawRequest: ChatSearchRequest,
  roster?: readonly string[],
): ChatSearchResult {
  const startedAt = performance.now()
  const request = ChatSearchRequest.parse(rawRequest)
  const tokens = searchTokens(request.query)
  const lowerTokens = tokens.map((token) => token.toLowerCase())
  if (lowerTokens.length === 0) return { groups: [], elapsedMs: 0 }

  const allowed = roster ? new Set(roster) : null
  const botIds = request.botId
    ? allowed && !allowed.has(request.botId)
      ? []
      : [request.botId]
    : [...transcripts.keys()].filter((id) => !allowed || allowed.has(id))

  const groups: ChatSearchGroup[] = []
  for (const botId of botIds) {
    const entries = transcripts.get(botId) ?? []
    const matched = entries
      .filter((entry): entry is Extract<Entry, { kind: 'user' | 'bot' }> => {
        if (entry.kind !== 'user' && entry.kind !== 'bot') return false
        const lower = entry.text.toLowerCase()
        return lowerTokens.every((token) => lower.includes(token))
      })
      .toSorted((a, b) => b.at - a.at || b.seq - a.seq)
    if (matched.length === 0) continue
    const limit = request.botId ? CHAT_SEARCH_BOT_HITS : 1
    const hits: ChatSearchHit[] = matched.slice(0, limit).map((entry) => ({
      botId,
      seq: entry.seq,
      at: entry.at,
      kind: entry.kind,
      snippet: snippetOf(entry.text, request.query),
    }))
    groups.push({ botId, count: matched.length, latestAt: matched[0].at, hits })
  }

  groups.sort((a, b) => b.latestAt - a.latestAt)
  return {
    groups: request.botId ? groups : groups.slice(0, CHAT_SEARCH_OVERVIEW_BOTS),
    elapsedMs: Math.round((performance.now() - startedAt) * 100) / 100,
  }
}
