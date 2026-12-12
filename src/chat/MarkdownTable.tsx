import { type ReactNode, useState } from 'react'
import type { ExtraProps } from 'react-markdown'
import { strings } from '../../shared/strings'
import { Icon } from '../ui/Icon'

export function MarkdownTable({ children }: { children?: ReactNode }) {
  return (
    <div className="reply-table max-w-full overflow-x-auto rounded-lg bg-surface shadow-ring">
      <table className="min-w-full border-separate border-spacing-0 text-left text-md leading-snug tabular-nums">
        {children}
      </table>
    </div>
  )
}

const MAX_INLINE_ROWS = 4

export function ReportTable({ children, node, onExpand }: ExtraProps & { children?: ReactNode; onExpand: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const body = node?.children.find((child) => child.type === 'element' && child.tagName === 'tbody')
  const rows = body?.type === 'element' ? body.children.filter((child) => child.type === 'element').length : 0
  const table = <MarkdownTable>{children}</MarkdownTable>
  if (rows <= MAX_INLINE_ROWS) return table
  return (
    <div className="flex max-w-full flex-col items-start gap-2">
      <button
        type="button"
        aria-expanded={isOpen}
        className="group/table flex items-center gap-1.5 rounded-lg bg-surface px-3 py-2 text-sm font-medium text-accent shadow-ring"
        onClick={() => {
          if (!isOpen) onExpand()
          setIsOpen(!isOpen)
        }}
      >
        <Icon name="table" size={16} />
        {strings().chat.messages.tableRows(rows)}
        <span className="transition-transform duration-150 group-aria-expanded/table:rotate-90">
          <Icon name="chevron" size={15} />
        </span>
      </button>
      {isOpen && table}
    </div>
  )
}
