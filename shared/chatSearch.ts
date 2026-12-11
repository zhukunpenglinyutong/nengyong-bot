import { z } from 'zod'
import { BotId } from './bot'
import { plainText } from './plainText'

export const CHAT_SEARCH_QUERY_MAX = 200
export const CHAT_SEARCH_OVERVIEW_BOTS = 30
export const CHAT_SEARCH_BOT_HITS = 200

const MAX_TOKENS = 8
const SNIPPET_BEFORE_CHARS = 8
const SNIPPET_AFTER_CHARS = 60

export const CHAT_TEXT_KINDS = ['user', 'bot', 'from-bot', 'routine', 'task-result'] as const
export type ChatTextKind = (typeof CHAT_TEXT_KINDS)[number]

export const SIDEBAR_SEARCH_KINDS = ['user', 'bot'] as const

export const ChatSearchRequest = z.object({
  query: z.string().trim().min(1).max(CHAT_SEARCH_QUERY_MAX),
  botId: BotId.optional(),
})
export type ChatSearchRequest = z.infer<typeof ChatSearchRequest>

export interface SnippetPart {
  text: string
  marked: boolean
}

export interface ChatSearchHit {
  botId: string
  seq: number
  at: number
  kind: 'user' | 'bot'
  snippet: SnippetPart[]
}

export interface ChatSearchGroup {
  botId: string
  count: number
  latestAt: number
  hits: ChatSearchHit[]
}

export interface ChatSearchResult {
  groups: ChatSearchGroup[]
  elapsedMs: number
}

/** Whitespace-separated unique search terms (case-insensitive deduplication, capped at 8). */
export function searchTokens(query: string): string[] {
  const seen = new Set<string>()
  const tokens: string[] = []
  for (const part of query.trim().split(/\s+/)) {
    if (!part) continue
    const lower = part.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    tokens.push(part)
    if (tokens.length >= MAX_TOKENS) break
  }
  return tokens
}

/** Prefers the full query verbatim when it appears in `text`; otherwise falls back to individual search tokens. */
export function highlightTokensFor(text: string, query: string): string[] {
  const phrase = query.trim()
  if (!phrase) return []
  if (text.toLowerCase().includes(phrase.toLowerCase())) return [phrase]
  return searchTokens(phrase)
}

/** Plain-text excerpt around the first matching phrase or token, with every occurrence marked. */
export function snippetOf(text: string, query: string): SnippetPart[] {
  const plain = plainText(text)
  if (!plain) return []
  const pattern = tokenPattern(highlightTokensFor(plain, query))
  if (!pattern) return [{ text: clipStart(plain), marked: false }]
  const first = pattern.exec(plain)
  if (!first) return [{ text: clipStart(plain), marked: false }]
  const prefixChars = [...plain.slice(0, first.index)]
  const suffixChars = [...plain.slice(first.index + first[0].length)]
  const hasLeading = prefixChars.length > SNIPPET_BEFORE_CHARS
  const hasTrailing = suffixChars.length > SNIPPET_AFTER_CHARS
  const before = hasLeading ? prefixChars.slice(-SNIPPET_BEFORE_CHARS).join('') : prefixChars.join('')
  const after = hasTrailing ? suffixChars.slice(0, SNIPPET_AFTER_CHARS).join('') : suffixChars.join('')
  const excerpt = `${hasLeading ? '…' : ''}${before}${first[0]}${after}${hasTrailing ? '…' : ''}`
  return markMatches(excerpt, pattern)
}

/** Splits `text` into plain and matched runs for highlighting inside a rendered message. */
export function highlightParts(text: string, tokens: readonly string[]): SnippetPart[] {
  if (!text) return []
  const pattern = tokenPattern(tokens)
  if (!pattern) return [{ text, marked: false }]
  return markMatches(text, pattern)
}

function tokenPattern(tokens: readonly string[]): RegExp | null {
  const sorted = [...new Set(tokens.filter(Boolean))].sort((a, b) => b.length - a.length)
  if (sorted.length === 0) return null
  return new RegExp(sorted.map(escapeRegex).join('|'), 'gi')
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function clipStart(plain: string): string {
  const limit = SNIPPET_BEFORE_CHARS + SNIPPET_AFTER_CHARS
  const chars = [...plain]
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : plain
}

function markMatches(excerpt: string, pattern: RegExp): SnippetPart[] {
  pattern.lastIndex = 0
  const parts: SnippetPart[] = []
  let cursor = 0
  for (const match of excerpt.matchAll(pattern)) {
    const start = match.index
    if (start > cursor) parts.push({ text: excerpt.slice(cursor, start), marked: false })
    if (match[0]) parts.push({ text: match[0], marked: true })
    cursor = start + match[0].length
  }
  if (cursor < excerpt.length) parts.push({ text: excerpt.slice(cursor), marked: false })
  return parts
}
