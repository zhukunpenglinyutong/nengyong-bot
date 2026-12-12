import { useState } from 'react'
import type { Entry } from '../shared/bridge'
import { type Decision, pendingDecisions } from '../shared/decisions'
import { useAutoDismiss } from './ui/useAutoDismiss'

const UNDO_MS = 4000

/** The asks of the open chat still waiting on the user, the one the island shows opened, and what the user does with them. */
export interface Decisions {
  pending: Decision[] // oldest first
  shown: Decision | undefined // opened on the island; undefined while it rests
  ignored: Decision | undefined // the ask just ignored, while that can still be undone
  show: (seq: number | null) => void
  answer: (seq: number, answer: string) => boolean // a question: sent as the user's reply quoting it; false: refused
  ignore: (seq: number) => void
  undoIgnore: () => void
}

interface Options {
  botId: string
  entries: Entry[]
  answering: number[]
  onReply: (text: string, quoteSeq: number) => boolean // false: refused, and the chat says why
  onIgnore: (seq: number, isIgnored: boolean) => Promise<boolean> // false: it failed, and the chat says why
}

/**
 * What waits on the user in one bot's chat. An ask answered or ignored here leaves at once, before the entry saying so
 * reaches the chat, and comes back if ignoring it fails; the island then shows the next one in line, or rests once none
 * is left.
 */
export function useDecisions({ botId, entries, answering, onReply, onIgnore }: Options): Decisions {
  const [opened, setOpened] = useState<{ botId: string; seq: number } | null>(null)
  const [hidden, setHidden] = useState<string[]>([]) // botId#seq of ignores awaiting confirmation
  const [ignoring, setIgnoring] = useState<{ id: number; botId: string; decision: Decision }>()
  useAutoDismiss(ignoring?.id, UNDO_MS, () => setIgnoring(undefined))
  const refOf = (seq: number) => `${botId}#${seq}`
  const pending = pendingDecisions(entries, Date.now()).filter(
    ({ seq }) => !answering.includes(seq) && !hidden.includes(refOf(seq)),
  )
  const shown = opened?.botId === botId ? pending.find(({ seq }) => seq === opened.seq) : undefined

  const advance = (seq: number) => {
    if (shown?.seq !== seq) return
    const next = nextAfter(pending, seq)
    setOpened(next ? { botId, seq: next.seq } : null)
  }

  return {
    pending,
    shown,
    ignored: ignoring?.botId === botId ? ignoring.decision : undefined,
    show: (seq) => setOpened(seq === null ? null : { botId, seq }),
    answer(seq, answer) {
      const isSent = onReply(answer, seq)
      if (isSent) advance(seq)
      return isSent
    },
    ignore(seq) {
      const decision = pending.find((candidate) => candidate.seq === seq)
      if (!decision) return
      const ref = refOf(seq)
      setHidden((current) => [...current, ref])
      advance(seq)
      setIgnoring({ id: Date.now(), botId, decision })
      void onIgnore(seq, true).then((isDone) => {
        setHidden((current) => current.filter((each) => each !== ref))
        if (!isDone) setIgnoring(undefined)
      })
    },
    undoIgnore() {
      if (ignoring?.botId !== botId) return
      const { seq } = ignoring.decision
      const ref = refOf(seq)
      setHidden((current) => current.filter((each) => each !== ref))
      setOpened({ botId, seq })
      setIgnoring(undefined)
      void onIgnore(seq, false).then((isDone) => {
        if (!isDone) setHidden((current) => [...current, ref])
      })
    },
  }
}

/** The ask that takes the place of the one at seq once it leaves: the one after it, or before it when it was the last. */
export function nextAfter(pending: Decision[], seq: number): Decision | undefined {
  const at = pending.findIndex((decision) => decision.seq === seq)
  const rest = pending.filter((decision) => decision.seq !== seq)
  return rest[Math.min(at, rest.length - 1)]
}
