import { type BotStatus, statusLineOf } from './botStatus'

interface Props {
  status: BotStatus
  now: number
}

/** The line under a bot's name while it has something to say: what it is up to. Nothing while idle or asleep. */
export function StatusLine({ status, now }: Props) {
  const line = statusLineOf(status, now)
  if (line === null) return null
  return (
    <small
      data-live={status.kind !== 'failed' || undefined}
      data-failed={status.kind === 'failed' || undefined}
      data-deciding={status.kind === 'deciding' || undefined}
      className="min-w-0 truncate text-sm text-muted data-deciding:text-accent data-failed:text-danger data-live:text-soft"
    >
      {line}
    </small>
  )
}
