import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { z } from 'zod'
import {
  CHAT_SEARCH_BOT_HITS,
  CHAT_SEARCH_OVERVIEW_BOTS,
  CHAT_TEXT_KINDS,
  type ChatSearchGroup,
  type ChatSearchHit,
  type ChatSearchRequest,
  type ChatSearchResult,
  type ChatTextKind,
  SIDEBAR_SEARCH_KINDS,
  searchTokens,
  snippetOf,
} from '../shared/chatSearch'

const TRIGRAM_MIN_CHARS = 3

const ChatTextRow = z.object({
  transcriptId: z.string(),
  seq: z.number(),
  kind: z.enum(CHAT_TEXT_KINDS),
  at: z.number(),
  text: z.string(),
})
type ChatTextRow = z.infer<typeof ChatTextRow>

const HitRow = ChatTextRow.extend({ total: z.number() })
const GroupRow = ChatTextRow.extend({ hitCount: z.number() })

interface ChatSearchOptions {
  query: string
  kinds: readonly ChatTextKind[]
  transcriptIds?: readonly string[]
  limit: number
}

interface ChatSearchHits {
  rows: ChatTextRow[]
  total: number
}

interface ChatSearchGroupRow {
  transcriptId: string
  count: number
  latestAt: number
  latest: ChatTextRow
}

interface ChatSearch {
  hits: (options: ChatSearchOptions) => ChatSearchHits
  groups: (options: ChatSearchOptions) => ChatSearchGroupRow[]
}

export function createChatSearch(db: DatabaseSync): ChatSearch {
  return {
    hits(options) {
      const built = buildFilter(options)
      if (!built || options.limit <= 0) return { rows: [], total: 0 }
      const sql = `select c.transcript_id as transcriptId, c.seq, c.kind, c.at, c.text, count(*) over () as total from ${built.from} where ${built.where} order by c.at desc, c.seq desc limit ?`
      const rows = HitRow.array().parse(db.prepare(sql).all(...built.params, options.limit))
      return {
        rows: rows.map(({ total: _total, ...row }) => row),
        total: rows[0]?.total ?? 0,
      }
    },
    groups(options) {
      const built = buildFilter(options)
      if (!built || options.limit <= 0) return []
      const sql = `with matched as (
        select c.transcript_id as transcriptId, c.seq, c.kind, c.at, c.text
        from ${built.from}
        where ${built.where}
      ), ranked as (
        select transcriptId, seq, kind, at, text,
          count(*) over (partition by transcriptId) as hitCount,
          row_number() over (partition by transcriptId order by at desc, seq desc) as rn
        from matched
      )
      select transcriptId, seq, kind, at, text, hitCount
      from ranked
      where rn = 1
      order by at desc, seq desc
      limit ?`
      return GroupRow.array()
        .parse(db.prepare(sql).all(...built.params, options.limit))
        .map(({ hitCount, ...latest }) => ({
          transcriptId: latest.transcriptId,
          count: hitCount,
          latestAt: latest.at,
          latest,
        }))
    },
  }
}

/** Sidebar search over active roster bots: overview returns up to 30 bots with their latest hit, botId returns up to 200 hits. */
export function searchChatsFor(
  search: ChatSearch,
  request: ChatSearchRequest,
  roster: readonly string[],
): ChatSearchResult {
  const startedAt = performance.now()
  const tokens = searchTokens(request.query)
  if (tokens.length === 0 || roster.length === 0) return { groups: [], elapsedMs: elapsed(startedAt) }

  if (request.botId) {
    if (!roster.includes(request.botId)) return { groups: [], elapsedMs: elapsed(startedAt) }
    const { rows, total } = search.hits({
      query: request.query,
      kinds: SIDEBAR_SEARCH_KINDS,
      transcriptIds: [request.botId],
      limit: CHAT_SEARCH_BOT_HITS,
    })
    const hits = rows.flatMap((row) => toHit(row, request.query))
    if (hits.length === 0) return { groups: [], elapsedMs: elapsed(startedAt) }
    const group: ChatSearchGroup = { botId: request.botId, count: total, latestAt: hits[0].at, hits }
    return { groups: [group], elapsedMs: elapsed(startedAt) }
  }

  const found = search.groups({
    query: request.query,
    kinds: SIDEBAR_SEARCH_KINDS,
    transcriptIds: roster,
    limit: CHAT_SEARCH_OVERVIEW_BOTS,
  })
  const groups = found.flatMap((entry): ChatSearchGroup[] => {
    const hits = toHit(entry.latest, request.query)
    return hits.length > 0 ? [{ botId: entry.transcriptId, count: entry.count, latestAt: entry.latestAt, hits }] : []
  })
  return { groups, elapsedMs: elapsed(startedAt) }
}

function buildFilter({ query, kinds, transcriptIds }: ChatSearchOptions) {
  const tokens = searchTokens(query)
  if (tokens.length === 0 || kinds.length === 0) return null
  if (transcriptIds !== undefined && transcriptIds.length === 0) return null

  const indexed = tokens.filter((token) => !token.includes('\0') && [...token].length >= TRIGRAM_MIN_CHARS)
  const params: SQLInputValue[] = []
  const conditions: string[] = []
  let from = 'chat_text c'

  if (indexed.length > 0) {
    from = 'chat_text_fts f join chat_text c on c.id = f.rowid'
    conditions.push('chat_text_fts match ?')
    params.push(indexed.map(ftsTerm).join(' '))
  }

  // LIKE folds only ASCII case, so mixed queries must recheck even the terms matched by FTS5.
  if (indexed.length < tokens.length) {
    for (const token of tokens) {
      conditions.push("c.text like ? escape '\\'")
      params.push(`%${escapeLike(token)}%`)
    }
  }

  conditions.push(`c.kind in (${placeholders(kinds.length)})`)
  params.push(...kinds)

  if (transcriptIds) {
    conditions.push(`c.transcript_id in (${placeholders(transcriptIds.length)})`)
    params.push(...transcriptIds)
  }

  return { from, where: conditions.join(' and '), params }
}

function ftsTerm(token: string): string {
  return `"${token.replaceAll('"', '""')}"`
}

function escapeLike(token: string): string {
  return token.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

function toHit(row: ChatTextRow, query: string): ChatSearchHit[] {
  if (row.kind !== 'user' && row.kind !== 'bot') return []
  return [{ botId: row.transcriptId, seq: row.seq, at: row.at, kind: row.kind, snippet: snippetOf(row.text, query) }]
}

function elapsed(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 100) / 100
}
