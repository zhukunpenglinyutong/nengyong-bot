import { motion, useIsPresent } from 'motion/react'
import { strings } from '../../shared/strings'
import { Icon } from '../ui/Icon'
import { POP } from '../ui/motion'

interface Props {
  listId: string
  terms: readonly string[]
  activeId: string | undefined
  onPick: (term: string) => void
  onRemove: (term: string) => void
  onClear: () => void
}

/** Floating card under the focused empty search box: recent search terms (or a hint before any exist). */
export function RecentSearchesPopover({ listId, terms, activeId, onPick, onRemove, onClear }: Props) {
  const isClosing = !useIsPresent()
  const words = strings().sidebar.search

  return (
    <motion.div
      id={listId}
      role="region"
      aria-label={words.recent}
      {...POP}
      inert={isClosing}
      style={{ transformOrigin: 'top center' }}
      // keep focus inside the search input while clicking items, remove or clear
      onMouseDown={(event) => event.preventDefault()}
      className="no-drag absolute top-[52px] right-2 left-2 z-20 rounded-xl bg-surface p-1.5 shadow-pop"
    >
      <div className="flex h-7 items-center justify-between px-2 text-xs text-muted">
        <span>{words.recent}</span>
        {terms.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="rounded-md px-1.5 py-0.5 text-xs text-muted hover:text-ink"
          >
            {words.clearRecent}
          </button>
        )}
      </div>
      {terms.length === 0 ? (
        <p className="flex items-center gap-2 border-t border-line px-2 py-2.5 text-sm text-muted">
          <span className="shrink-0">
            <Icon name="search" size={14} />
          </span>
          <span className="min-w-0 truncate">{words.recentEmpty}</span>
        </p>
      ) : (
        <div className="mt-1 border-t border-line pt-1">
          {terms.map((term, index) => {
            const id = recentRowId(index)
            return (
              <div key={term} className="group/recent relative flex items-center">
                <button
                  id={id}
                  type="button"
                  data-active={activeId === id || undefined}
                  onClick={() => onPick(term)}
                  className="flex h-8 w-full items-center gap-2 rounded-lg pr-7 pl-2 text-left text-sm text-ink transition-colors duration-150 data-active:bg-hover"
                >
                  <span className="shrink-0 text-muted">
                    <Icon name="clock" size={14} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{term}</span>
                </button>
                <button
                  type="button"
                  aria-label={words.removeRecent(term)}
                  onClick={() => onRemove(term)}
                  className="absolute right-1 grid size-6 place-items-center rounded-md text-muted opacity-0 transition-opacity duration-150 group-hover/recent:opacity-100 focus-visible:opacity-100"
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </motion.div>
  )
}

export const recentRowId = (index: number) => `search-recent-${index}`
