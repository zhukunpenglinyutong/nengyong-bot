import { z } from 'zod'
import type { Entry } from './bridge'
import { DutyOffer } from './duty'
import { isSkillOfferFresh, SkillOffer } from './skill'

export const MAX_ANSWERS = 4

/** What ask_user records: a question the bot put to the user, and the answers it offers to pick from. */
const Question = z.object({ question: z.string(), answers: z.array(z.string()).min(1).max(MAX_ANSWERS) })
type Question = z.infer<typeof Question>

/** What a bot puts to the user in its chat and then waits on: a duty card, an install card or a question. */
export type Ask =
  | { kind: 'duty'; offer: DutyOffer }
  | { kind: 'skill'; offer: SkillOffer }
  | { kind: 'question'; question: Question }

/** The ask a tool record holds; undefined for any other entry. */
export function askOf(entry: Entry): Ask | undefined {
  if (entry.kind !== 'tool') return undefined
  switch (entry.name) {
    case 'propose_duty': {
      const offer = DutyOffer.safeParse(entry.output).data
      return offer && { kind: 'duty', offer }
    }
    case 'install_skill': {
      const offer = SkillOffer.safeParse(entry.output).data
      return offer && { kind: 'skill', offer }
    }
    case 'ask_user': {
      const question = Question.safeParse(entry.output).data
      return question && { kind: 'question', question }
    }
    default:
      return undefined
  }
}

/** What a reply to an entry quotes: a message's own text, or the question a bot asked; undefined when it has neither. */
export function quotedText(entry: Entry): string | undefined {
  const ask = askOf(entry)
  if (ask?.kind === 'question') return ask.question.question
  return 'text' in entry ? entry.text : undefined
}

/** An ask still waiting on the user, with the entry that holds it. */
export interface Decision {
  seq: number
  at: number
  ask: Ask
}

/**
 * The asks of one chat still waiting on the user, oldest first: a duty card not answered and not followed by another
 * for the same bot, an install card not answered and still young enough to install, a question the user has neither
 * replied to nor written anything after that replies to nothing else. An ask the user ignored waits no more. Entries may
 * come in any order.
 */
export function pendingDecisions(entries: Entry[], now: number): Decision[] {
  const { asks, status } = decisionsIn(entries, now)
  return asks.filter((decision) => status(decision) === 'pending').sort((a, b) => a.seq - b.seq)
}

export function chatOffer(entries: Entry[], offerId: string, now: number) {
  const { asks, status } = decisionsIn(entries, now)
  const card = asks.find(({ ask }) => ask.kind !== 'question' && ask.offer.offer === offerId)
  return card && { ask: card.ask, status: status(card) }
}

function decisionsIn(entries: Entry[], now: number) {
  const answered = new Set<string>()
  const ignored = new Set<number>()
  const replied = new Set<number>()
  const latestDutyCard = new Map<string, number>()
  const asks: Decision[] = []
  let lastPlainSeq = 0
  for (const entry of entries) {
    switch (entry.kind) {
      case 'duty-answer':
      case 'skill-answer':
        answered.add(entry.offer)
        break
      case 'ask-ignored':
        ignored.add(entry.ask)
        break
      case 'user':
        if (entry.quote) replied.add(entry.quote.seq)
        else lastPlainSeq = Math.max(lastPlainSeq, entry.seq)
        break
      case 'tool': {
        const ask = askOf(entry)
        if (!ask) break
        asks.push({ seq: entry.seq, at: entry.at, ask })
        if (ask.kind === 'duty') {
          const { botId } = ask.offer
          latestDutyCard.set(botId, Math.max(latestDutyCard.get(botId) ?? 0, entry.seq))
        }
        break
      }
    }
  }

  function status({ seq, at, ask }: Decision) {
    if (ignored.has(seq)) return 'ignored'
    if (ask.kind !== 'question' && answered.has(ask.offer.offer)) return 'answered'
    switch (ask.kind) {
      case 'duty':
        return latestDutyCard.get(ask.offer.botId) === seq ? 'pending' : 'replaced'
      case 'skill':
        return isSkillOfferFresh(at, now) ? 'pending' : 'expired'
      case 'question':
        return seq > lastPlainSeq && !replied.has(seq) ? 'pending' : 'answered'
      default:
        return ask satisfies never
    }
  }
  return { asks, status }
}
