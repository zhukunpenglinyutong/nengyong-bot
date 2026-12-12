import { type KeyboardEvent, useRef } from 'react'
import { CHAT_SEARCH_QUERY_MAX } from '../../shared/chatSearch'
import { strings } from '../../shared/strings'
import { Icon } from '../ui/Icon'
import { useFocusSelect } from '../ui/useFocusSelect'

interface Props {
  query: string
  shortcutHint: string
  focusNonce: number
  isFocused: boolean
  listId?: string
  activeDescendantId?: string
  onChange: (query: string) => void
  onFocus: () => void
  onBlur: () => void
  onNavigate?: (key: 'ArrowUp' | 'ArrowDown' | 'Enter') => void
  children?: React.ReactNode
}

/** The search pill at the top of the sidebar list; highlights with an accent ring while active and holds filter chips while empty. */
export function SidebarSearch({
  query,
  shortcutHint,
  focusNonce,
  isFocused,
  listId,
  activeDescendantId,
  onChange,
  onFocus,
  onBlur,
  onNavigate,
  children,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  useFocusSelect(inputRef, focusNonce)

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      if (query !== '') onChange('')
      else {
        onBlur()
        event.currentTarget.blur()
      }
      return
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      if (!onNavigate) return
      event.preventDefault()
      onNavigate('Enter')
      return
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && onNavigate) {
      event.preventDefault()
      onNavigate(event.key)
    }
  }

  return (
    <div
      data-focused={isFocused || undefined}
      className="no-drag flex h-7 min-w-0 flex-1 items-center gap-1 rounded-full bg-surface pr-0.5 pl-2.5 text-muted shadow-card transition-shadow duration-150 data-focused:ring-[1.5px] data-focused:ring-accent"
    >
      <label className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          data-focused={isFocused || undefined}
          className="shrink-0 transition-colors duration-150 data-focused:text-accent"
        >
          <Icon name="search" size={14} />
        </span>
        <input
          ref={inputRef}
          type="search"
          maxLength={CHAT_SEARCH_QUERY_MAX}
          aria-label={strings().sidebar.list.search}
          aria-controls={listId}
          aria-activedescendant={activeDescendantId}
          placeholder={strings().sidebar.list.searchHint(shortcutHint)}
          value={query}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
        />
      </label>
      {children}
    </div>
  )
}
