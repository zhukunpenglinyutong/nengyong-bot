import type { Bot } from '../../shared/bot'
import type { ChatSearchGroup, ChatSearchHit } from '../../shared/chatSearch'
import { strings } from '../../shared/strings'
import { BotAvatar } from '../bot/BotAvatar'
import { ELAPSED_REFRESH_MS } from '../elapsedLabel'
import { whenLabel } from '../timeLabel'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { useNow } from '../ui/useNow'
import { BotRow } from './BotRow'
import { useSidebar } from './SidebarContext'
import { SnippetText } from './SnippetText'
import { StatusAvatar } from './StatusAvatar'

export type SearchRowItem =
  | { kind: 'bot'; id: string; bot: Bot }
  | { kind: 'group'; id: string; bot: Bot; count: number; latestAt: number; hit: ChatSearchHit }
  | { kind: 'hit'; id: string; bot: Bot; hit: ChatSearchHit }

interface Props {
  listId: string
  query: string
  matchingBots: Bot[]
  chatGroups: { bot: Bot; group: ChatSearchGroup; dimmed: boolean }[]
  detailBot: Bot | null
  detailCount: number
  detailHits: ChatSearchHit[]
  isLoading: boolean
  error: string | null
  activeId: string | undefined
  onSelectBot: () => void
  onOpenGroup: (botId: string) => void
  onCloseDetail: () => void
  onOpenMessage: (botId: string, seq: number) => void
}

/** Sidebar search results: instant bot matches above, indexed chat matches below (or one bot's full hits). */
export function SearchResults({
  listId,
  query,
  matchingBots,
  chatGroups,
  detailBot,
  detailCount,
  detailHits,
  isLoading,
  error,
  activeId,
  onSelectBot,
  onOpenGroup,
  onCloseDetail,
  onOpenMessage,
}: Props) {
  const { sidebar, statusOf } = useSidebar()
  const now = useNow(ELAPSED_REFRESH_MS)
  const words = strings().sidebar.search

  if (detailBot) {
    return (
      <div id={listId} aria-label={words.results} className="flex flex-1 flex-col overflow-hidden">
        <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-line px-2">
          <IconButton icon="arrowLeft" label={words.back} onClick={onCloseDetail} />
          <BotAvatar bot={detailBot} size={22} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{detailBot.name}</span>
          <span className="flex shrink-0 items-center gap-1.5 pr-1 text-xs text-muted tabular-nums">
            {isLoading && <Spinner />}
            {words.detailCount(detailCount)}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pt-1 pb-4">
          {error && (
            <p role="alert" className="px-3 py-2 text-xs text-danger">
              {words.failed(error)}
            </p>
          )}
          {detailHits.map((hit) => {
            const id = hitRowId(hit.botId, hit.seq)
            return (
              <button
                key={id}
                id={id}
                type="button"
                data-active={activeId === id || undefined}
                onClick={() => onOpenMessage(hit.botId, hit.seq)}
                className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 data-active:bg-hover"
              >
                <span className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span className="truncate">{hit.kind === 'user' ? words.you : detailBot.name}</span>
                  <span className="shrink-0 tabular-nums">{whenLabel(hit.at, now)}</span>
                </span>
                <span className="line-clamp-2 text-sm text-ink">
                  <SnippetText parts={hit.snippet} />
                </span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const showChatsHeader = chatGroups.length > 0 || isLoading || error !== null
  const isEmpty = !isLoading && error === null && matchingBots.length === 0 && chatGroups.length === 0

  return (
    <div id={listId} aria-label={words.results} className="flex-1 overflow-y-auto px-2 pb-4">
      {isEmpty && <p className="px-3 py-10 text-center text-sm text-muted">{strings().sidebar.list.noMatch(query)}</p>}

      {matchingBots.length > 0 && (
        <section aria-label={words.bots}>
          <div className="mt-2 flex h-7 items-center px-3 text-xs text-muted">{words.bots}</div>
          {matchingBots.map((bot) => {
            const id = botRowId(bot.id)
            return (
              <BotRow
                key={bot.id}
                id={id}
                bot={bot}
                dimmed={sidebar.hidden.includes(bot.id)}
                isHighlighted={activeId === id}
                onSelect={onSelectBot}
              />
            )
          })}
        </section>
      )}

      {showChatsHeader && (
        <section aria-label={words.chats}>
          <div className="mt-2 flex h-7 items-center justify-between px-3 text-xs text-muted">
            <span>{words.chats}</span>
            {isLoading && <Spinner />}
          </div>
          {error && (
            <p role="alert" className="px-3 py-2 text-xs text-danger">
              {words.failed(error)}
            </p>
          )}
          {chatGroups.map(({ bot, group, dimmed }) => {
            const [latest] = group.hits
            const isSingle = group.count === 1 && latest !== undefined
            const id = isSingle ? hitRowId(group.botId, latest.seq) : groupRowId(group.botId)
            return (
              <button
                key={group.botId}
                id={id}
                type="button"
                data-active={activeId === id || undefined}
                onClick={() => (isSingle ? onOpenMessage(group.botId, latest.seq) : onOpenGroup(group.botId))}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 data-active:bg-hover"
              >
                <span data-dimmed={dimmed || undefined} className="data-dimmed:opacity-50">
                  <StatusAvatar bot={bot} size={36} dotSize={14} status={statusOf(bot.id)} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-[1.4]">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex-1 truncate text-md">{bot.name}</span>
                    {isSingle && (
                      <span className="shrink-0 text-xs text-muted tabular-nums">{whenLabel(latest.at, now)}</span>
                    )}
                  </span>
                  {isSingle ? (
                    <span className="truncate text-sm text-soft">
                      <SnippetText parts={latest.snippet} />
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-sm text-muted">
                      <span className="min-w-0 flex-1 truncate">{words.hitCount(group.count)}</span>
                      <Icon name="chevron" size={14} />
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </section>
      )}
    </div>
  )
}

export const botRowId = (botId: string) => `search-bot-${botId}`
export const groupRowId = (botId: string) => `search-group-${botId}`
export const hitRowId = (botId: string, seq: number) => `search-hit-${botId}-${seq}`

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3 animate-spin rounded-full border-2 border-muted/30 border-t-muted"
    />
  )
}
