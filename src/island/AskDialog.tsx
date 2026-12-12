import type { Bot } from '../../shared/bot'
import type { Decision } from '../../shared/decisions'
import type { SkillOffer } from '../../shared/skill'
import { strings } from '../../shared/strings'
import { askTitle } from '../askLabels'
import { BotAvatar } from '../bot/BotAvatar'
import { DutyOfferCard } from '../chat/DutyOfferCard'
import { SkillOfferCard } from '../skills/SkillOfferCard'
import { useSkills } from '../skills/SkillsContext'
import { timeLabel } from '../timeLabel'
import { Dialog } from '../ui/Dialog'
import { Icon } from '../ui/Icon'

interface Props {
  decision: Decision // a duty card or an install card
  bot: Bot // whose chat it is in
  bots: Bot[] // whose duty or skills it is about
  accent?: string // the colour of the user's bubbles
  onAnswerDuty?: (offer: string, isAccepted: boolean, isReviewOn: boolean) => Promise<void> // absent on a device
  onClose: () => void
}

/** A card the island holds, looked at in full: everything it proposes, and the buttons that decide it. */
export function AskDialog({ decision, bot, bots, accent, onAnswerDuty, onClose }: Props) {
  const { ask } = decision
  return (
    <Dialog
      labelledBy="ask-title"
      onClose={onClose}
      className="flex max-h-[min(640px,85vh)] w-[600px] flex-col overflow-hidden rounded-2xl bg-surface"
    >
      <div className="flex shrink-0 items-center gap-2.5 border-b border-line py-3 pr-2.5 pl-4">
        <BotAvatar bot={bot} size={32} />
        <span className="min-w-0 flex-1">
          <h2 id="ask-title" className="truncate text-lg font-semibold">
            {askTitle(ask, bots, bot.id)}
          </h2>
          <small className="block text-xs text-muted">
            {strings().chat.asks.proposedBy(bot.name, timeLabel(decision.at))}
          </small>
        </span>
        <button
          type="button"
          aria-label={strings().island.asks.close}
          onClick={onClose}
          className="grid size-[30px] shrink-0 place-items-center rounded-full text-muted"
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      {ask.kind === 'duty' && (
        <DutyOfferCard
          offer={ask.offer}
          accent={accent}
          onAnswer={onAnswerDuty && ((isAccepted, isReviewOn) => onAnswerDuty(ask.offer.offer, isAccepted, isReviewOn))}
        />
      )}
      {ask.kind === 'skill' && <SkillCard offer={ask.offer} bot={bot} bots={bots} />}
    </Dialog>
  )
}

/** An install card: ticking, the files, installing. */
function SkillCard({ offer, bot, bots }: { offer: SkillOffer; bot: Bot; bots: Bot[] }) {
  const { manager } = useSkills()
  const forBot = offer.botId === bot.id ? undefined : bots.find((candidate) => candidate.id === offer.botId)
  return (
    <div className="min-h-0 overflow-y-auto p-4">
      <SkillOfferCard
        offer={offer}
        botName={bot.name}
        forBot={forBot}
        onAnswer={manager && ((names) => manager.answerSkillOffer(bot.id, offer.offer, names))}
      />
    </div>
  )
}
