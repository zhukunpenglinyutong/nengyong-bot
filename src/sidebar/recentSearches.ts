import { z } from 'zod'
import { CHAT_SEARCH_QUERY_MAX } from '../../shared/chatSearch'

const RECENT_SEARCHES_MAX = 8

export const RecentSearches = z
  .array(z.string().trim().min(1).max(CHAT_SEARCH_QUERY_MAX))
  .transform((items) => items.slice(0, RECENT_SEARCHES_MAX))
  .catch([])

/** Prepends a trimmed query, deduplicating case-insensitively and capping at 8 entries. */
export function addRecentSearch(list: readonly string[], raw: string): string[] {
  const term = raw.trim().slice(0, CHAT_SEARCH_QUERY_MAX)
  if (!term) return [...list]
  const lower = term.toLowerCase()
  return [term, ...list.filter((item) => item.toLowerCase() !== lower)].slice(0, RECENT_SEARCHES_MAX)
}

/** Removes one exact entry from the recent searches list. */
export function removeRecentSearch(list: readonly string[], term: string): string[] {
  return list.filter((item) => item !== term)
}
