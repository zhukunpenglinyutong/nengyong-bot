import { useState } from 'react'
import { useNavigation } from '../NavigationContext'
import { inSidebarOrder } from '../sidebarView'
import { usePersistentState } from '../ui/usePersistentState'
import { useSearchRequest } from '../ui/useSearchRequest'
import { addRecentSearch, RecentSearches, removeRecentSearch } from './recentSearches'
import { recentRowId } from './RecentSearchesPopover'
import { botRowId, groupRowId, hitRowId, type SearchRowItem } from './SearchResults'
import { useSidebar } from './SidebarContext'

const SEARCH_DEBOUNCE_MS = 120

/** Drives the sidebar search state: instant bot filtering, debounced indexed chat search, recent queries, drill-down, and keyboard navigation. */
export function useSidebarSearch() {
  const { sidebar, thread, select, searchChats } = useSidebar()
  const { openMessage } = useNavigation()
  const [query, setQuery] = useState('')
  const [isFocused, setIsFocused] = useState(false)
  const [detailBotId, setDetailBotId] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [recentIndex, setRecentIndex] = useState(-1)
  const [recent, setRecent] = usePersistentState('recentSearches', RecentSearches)
  const needle = query.trim()
  const deletions =
    needle &&
    sidebar.bots.reduce((key, { id }) => {
      const count = thread(id).deletionCount
      return count ? `${key}${id}:${count},` : key
    }, '')

  const overview = useSearchRequest(needle || null, () => searchChats({ query: needle }), SEARCH_DEBOUNCE_MS, deletions)
  const detail = useSearchRequest(
    needle && detailBotId ? `${detailBotId}\0${needle}` : null,
    () => searchChats({ query: needle, botId: detailBotId ?? undefined }),
    0,
    deletions,
  )

  const botsById = new Map(sidebar.bots.map((bot) => [bot.id, bot]))
  const hiddenSet = new Set(sidebar.hidden)
  const matchingBots = needle
    ? inSidebarOrder(sidebar).filter((bot) => bot.name.toLowerCase().includes(needle.toLowerCase()))
    : []
  const chatGroups = (overview.result?.groups ?? [])
    .flatMap((group) => {
      const bot = botsById.get(group.botId)
      return bot ? [{ bot, group, dimmed: hiddenSet.has(bot.id) }] : []
    })
    .toSorted((a, b) => Number(a.dimmed) - Number(b.dimmed))

  const detailBot = detailBotId ? (botsById.get(detailBotId) ?? null) : null
  const detailGroup = detailBot ? detail.result?.groups.find((group) => group.botId === detailBot.id) : undefined
  const fallbackGroup = detailBot ? overview.result?.groups.find((group) => group.botId === detailBot.id) : undefined
  const detailHits = detailGroup?.hits ?? []
  const detailCount = detailGroup?.count ?? fallbackGroup?.count ?? detailHits.length

  const items: SearchRowItem[] = !needle
    ? []
    : detailBot
      ? detailHits.map((hit) => ({ kind: 'hit', id: hitRowId(hit.botId, hit.seq), bot: detailBot, hit }))
      : [
          ...matchingBots.map((bot): SearchRowItem => ({ kind: 'bot', id: botRowId(bot.id), bot })),
          ...chatGroups.flatMap(({ bot, group }): SearchRowItem[] => {
            const [latest] = group.hits
            if (!latest) return []
            return group.count === 1
              ? [{ kind: 'hit', id: hitRowId(group.botId, latest.seq), bot, hit: latest }]
              : [
                  {
                    kind: 'group',
                    id: groupRowId(group.botId),
                    bot,
                    count: group.count,
                    latestAt: group.latestAt,
                    hit: latest,
                  },
                ]
          }),
        ]

  const clampedIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : -1
  const activeItem = clampedIndex >= 0 ? items[clampedIndex] : undefined
  const showRecent = isFocused && !needle
  const clampedRecentIndex = showRecent && recent.length > 0 ? Math.min(recentIndex, recent.length - 1) : -1
  const activeRecentId = clampedRecentIndex >= 0 ? recentRowId(clampedRecentIndex) : undefined

  const recordRecent = () => {
    if (needle) setRecent((current) => addRecentSearch(current, needle))
  }
  const changeQuery = (next: string) => {
    setQuery(next)
    setDetailBotId(null)
    setActiveIndex(0)
    setRecentIndex(-1)
  }
  const focus = () => {
    setIsFocused(true)
    setRecentIndex(-1)
  }
  const blur = () => {
    setIsFocused(false)
    setRecentIndex(-1)
  }
  const openDetail = (botId: string) => {
    setDetailBotId(botId)
    setActiveIndex(0)
  }
  const closeDetail = () => {
    setDetailBotId(null)
    setActiveIndex(0)
  }
  const openHit = (botId: string, seq: number) => {
    const id = hitRowId(botId, seq)
    const index = items.findIndex((item) => item.id === id)
    if (index >= 0) setActiveIndex(index)
    recordRecent()
    openMessage(botId, seq, needle)
  }
  const pickRecent = (term: string) => {
    setQuery(term)
    setDetailBotId(null)
    setActiveIndex(0)
    setRecentIndex(-1)
  }
  const removeRecent = (term: string) => {
    setRecent((current) => removeRecentSearch(current, term))
    setRecentIndex(-1)
  }
  const clearRecent = () => {
    setRecent([])
    setRecentIndex(-1)
  }
  const navigate = (key: 'ArrowUp' | 'ArrowDown' | 'Enter') => {
    if (showRecent) {
      if (recent.length === 0) return
      if (key === 'ArrowDown') return setRecentIndex((clampedRecentIndex + 1) % recent.length)
      if (key === 'ArrowUp') return setRecentIndex(clampedRecentIndex <= 0 ? recent.length - 1 : clampedRecentIndex - 1)
      if (clampedRecentIndex >= 0) pickRecent(recent[clampedRecentIndex])
      return
    }
    if (items.length === 0) return
    if (key === 'ArrowDown') return setActiveIndex((clampedIndex + 1) % items.length)
    if (key === 'ArrowUp') return setActiveIndex((clampedIndex - 1 + items.length) % items.length)
    if (!activeItem) return
    switch (activeItem.kind) {
      case 'bot':
        recordRecent()
        return select(activeItem.bot.id)
      case 'group':
        return openDetail(activeItem.bot.id)
      case 'hit':
        return openHit(activeItem.hit.botId, activeItem.hit.seq)
      default:
        return activeItem satisfies never
    }
  }

  return {
    query,
    needle,
    isFocused,
    showRecent,
    recent,
    matchingBots,
    chatGroups,
    detailBot,
    detailCount,
    detailHits,
    isLoading: detailBot ? detail.isLoading : overview.isLoading,
    error: detailBot ? detail.error : overview.error,
    activeId: showRecent ? activeRecentId : activeItem?.id,
    changeQuery,
    focus,
    blur,
    recordRecent,
    openDetail,
    closeDetail,
    openMessage: openHit,
    pickRecent,
    removeRecent,
    clearRecent,
    navigate,
  }
}
