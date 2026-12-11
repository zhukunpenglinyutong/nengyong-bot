import { Fragment } from 'react'
import type { SnippetPart } from '../../shared/chatSearch'

/** Renders a chat search excerpt with matched terms highlighted in the accent colour. */
export function SnippetText({ parts }: { parts: readonly SnippetPart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.marked ? (
          <mark key={index} className="bg-transparent font-medium text-accent">
            {part.text}
          </mark>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  )
}
