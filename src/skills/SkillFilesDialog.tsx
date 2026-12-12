import type { SkillRef } from '../../shared/skill'
import { strings } from '../../shared/strings'
import { Dialog } from '../ui/Dialog'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { type SkillReader, SkillFiles } from './SkillFiles'

/** A skill an install card offers, and whose it would be: installed ones show their files in their SkillDialog. */
export interface SkillFilesTarget {
  ref: Extract<SkillRef, { kind: 'offer' }>
  botName: string
}

interface Props {
  target: SkillFilesTarget
  reader: SkillReader
  onClose: () => void
}

/** Every file of a skill not installed yet, so the user can look before saying yes. */
export function SkillFilesDialog({ target, reader, onClose }: Props) {
  const words = strings().skills.files
  return (
    <Dialog
      labelledBy="skill-files-title"
      onClose={onClose}
      className="flex h-[min(640px,88vh)] w-[min(900px,92vw)] flex-col overflow-hidden rounded-2xl bg-canvas"
    >
      <header className="flex items-center gap-3 py-4 pr-3 pl-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-bubble text-soft">
          <Icon name="skill" />
        </span>
        <span className="min-w-0 flex-1">
          <h2 id="skill-files-title" className="truncate text-lg font-semibold">
            {words.title(target.ref.name)}
          </h2>
          <p className="truncate text-sm text-muted">{words.pending(target.botName)}</p>
        </span>
        <IconButton icon="close" label={words.close} onClick={onClose} />
      </header>
      <div className="mx-6 mb-6 flex min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-surface">
        <SkillFiles skill={target.ref} reader={reader} />
      </div>
    </Dialog>
  )
}
