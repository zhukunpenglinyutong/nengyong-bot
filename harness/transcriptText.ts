import type { ModelMessage, TextPart, ToolCallPart, ToolResultPart } from 'ai'
import type { Entry } from '../shared/bridge'
import { withAttachments } from './attachments'
import { clip } from './textWindow'
import type { HarnessState } from './types'
import type { Workspace } from './workspace'

type ToolEntry = Extract<Entry, { kind: 'tool' }>

/**
 * Transcript → chat messages. A tool record comes back as the assistant's tool call and the result it got, so the
 * model reads its own past work as calls, not as notes about them.
 */
export function toMessages(
  transcriptId: string,
  entries: Entry[],
  state: HarnessState,
  workspace: Workspace,
): ModelMessage[] {
  const messages: ModelMessage[] = []
  let index = 0
  while (index < entries.length) {
    const entry = entries[index]
    if (entry.kind === 'bot') {
      const tools = toolsAfter(entries, index + 1)
      messages.push(callMessage(entry.text, tools), ...resultMessages(tools))
      index += 1 + tools.length
      continue
    }
    if (entry.kind === 'tool') {
      const tools = toolsAfter(entries, index)
      messages.push(callMessage(undefined, tools), ...resultMessages(tools))
      index += tools.length
      continue
    }
    messages.push(messageOf(transcriptId, entry, state, workspace))
    index += 1
  }
  return messages
}

/** The tool records from `start` on: the run a message is answered by, up to the next record of another kind. */
function toolsAfter(entries: Entry[], start: number): ToolEntry[] {
  const tools: ToolEntry[] = []
  for (let index = start; index < entries.length; index += 1) {
    const entry = entries[index]
    if (entry.kind !== 'tool') break
    tools.push(entry)
  }
  return tools
}

/** One assistant message: what was said, then the calls made in the same turn. */
function callMessage(text: string | undefined, tools: ToolEntry[]): ModelMessage {
  const said: TextPart[] = text ? [{ type: 'text', text }] : []
  const calls: ToolCallPart[] = tools.map((tool) => ({
    type: 'tool-call',
    toolCallId: callIdOf(tool),
    toolName: tool.name,
    input: tool.input ?? {},
  }))
  return { role: 'assistant', content: [...said, ...calls] }
}

/** One tool message per record, answering the call with the same id. */
function resultMessages(tools: ToolEntry[]): ModelMessage[] {
  return tools.map((tool) => {
    const result: ToolResultPart = {
      type: 'tool-result',
      toolCallId: callIdOf(tool),
      toolName: tool.name,
      output: { type: 'text', value: resultText(tool.output) },
    }
    return { role: 'tool', content: [result] }
  })
}

/**
 * A call id unique in the transcript: the provider's is only unique within one request, so a second turn reuses it.
 * Records from before call ids were kept get one from their seq alone.
 */
const callIdOf = (tool: ToolEntry) => `${tool.toolCallId ?? 'h'}_${tool.seq}`

const RESULT_CHARS = 2000

/** A result as the model reads it: whole when short, the start plus where to read the rest when long. */
function resultText(output: unknown): string {
  if (output === undefined) return '（这次调用没有留下结果）'
  const text = typeof output === 'string' ? output : JSON.stringify(output)
  if (text.length <= RESULT_CHARS) return text
  return `${clip(text, RESULT_CHARS)}（结果共 ${text.length} 字，已截断；用 read_history 看全文）`
}

/** Every record but a bot's message and a tool's own, which go out together with the calls made in their turn. */
function messageOf(
  transcriptId: string,
  entry: Exclude<Entry, { kind: 'tool' | 'bot' }>,
  state: HarnessState,
  workspace: Workspace,
): ModelMessage {
  switch (entry.kind) {
    case 'user': {
      const notes = [
        entry.quote &&
          `（用户在回复 ${transcriptId}#${entry.quote.seq} 这条消息，它的开头是：「${entry.quote.text}」）`,
        entry.miniApp &&
          (entry.miniApp.isSentByApp
            ? `（这条是用户在小程序「${entry.miniApp.name}」[${entry.miniApp.id}] 里点按钮发出的）`
            : `（用户发这条消息时开着小程序「${entry.miniApp.name}」[${entry.miniApp.id}] v${entry.miniApp.version}）`),
      ]
      const text = [...notes.filter(Boolean), entry.text].join('\n')
      return { role: 'user', content: entry.attachments ? withAttachments(workspace, text, entry.attachments) : text }
    }
    case 'from-bot':
      return {
        role: 'user',
        content: `（来自 Bot「${state.bots[entry.from]?.name ?? entry.from}」的委托，不是用户本人）\n${entry.text}`,
      }
    case 'routine':
      return { role: 'user', content: `（例行任务「${entry.name}」到点了，不是用户本人发的）\n${entry.text}` }
    case 'task-result':
      return {
        role: 'user',
        content: `（任务「${entry.title}」[${entry.taskId}] ${entry.status === 'done' ? '完成了' : '失败了'}，这是任务交回的结论，不是用户发的；过程从 ${entry.taskId}#1 开始，可以用 read_history 打开）\n${entry.text}`,
      }
    case 'skill-answer': {
      const target =
        entry.botId === transcriptId ? '你' : `「${state.bots[entry.botId]?.name ?? entry.botId}」[${entry.botId}]`
      return { role: 'user', content: `（系统记录，不是用户发的）用户${skillAnswerNote(entry, target)}` }
    }
    case 'duty-answer': {
      const target =
        entry.botId === transcriptId ? '你' : `「${state.bots[entry.botId]?.name ?? entry.botId}」[${entry.botId}]`
      return { role: 'user', content: `（系统记录，不是用户发的）用户${dutyAnswerNote(entry, target)}` }
    }
    case 'ask-ignored':
      return { role: 'user', content: `（系统记录，不是用户发的）用户${ignoredNote(`${transcriptId}#${entry.ask}`)}` }
    case 'file-edit':
      return { role: 'user', content: `（系统记录，不是用户发的）用户${fileEditNote(entry.path)}` }
    default:
      return entry satisfies never
  }
}

/** An entry as plain text, for transcripts the model reads as text: a message's own, or a one-line note of a record. */
export function entryText(entry: Entry): string {
  if ('text' in entry) return entry.text
  switch (entry.kind) {
    case 'tool':
      return toolNote(entry)
    case 'skill-answer':
      return skillAnswerNote(entry, ` ${entry.botId}`)
    case 'duty-answer':
      return dutyAnswerNote(entry, ` ${entry.botId} `)
    case 'ask-ignored':
      return ignoredNote(`#${entry.ask}`)
    case 'file-edit':
      return fileEditNote(entry.path)
    default:
      return entry satisfies never
  }
}

const NOTE_FIELD_CHARS = 200
const shorten = (text: string) => (text.length > NOTE_FIELD_CHARS ? `${clip(text, NOTE_FIELD_CHARS)}…` : text)

/** A tool record as one line for the model: what was called and how it went, without the output itself. */
function toolNote(entry: Extract<Entry, { kind: 'tool' }>): string {
  const args = shorten(JSON.stringify(entry.input ?? {}))
  const { output } = entry
  if (typeof output === 'object' && output !== null && 'error' in output)
    return `调用 ${entry.name} 失败（参数 ${args}）：${shorten(String(output.error))}`
  if (output === undefined) return `调用了 ${entry.name}（参数 ${args}）`
  const size = typeof output === 'string' ? output.length : JSON.stringify(output).length
  return `调用了 ${entry.name}（参数 ${args}），当时拿到了 ${size} 字的结果（这里不再重复原文）`
}

/** How the user answered an install card, said of the bot the skills went to. */
const skillAnswerNote = (entry: Extract<Entry, { kind: 'skill-answer' }>, target: string) =>
  entry.names.length
    ? `在确认卡上点了「装上」：技能 ${entry.names.join('、')} 已经装给${target}，现在就能用；卡上别的没勾，没有装。`
    : '在确认卡上点了「不装」：卡上的技能一个都没有装。'

/** How the user answered a duty card, said of the bot whose duty it is. */
const dutyAnswerNote = (entry: Extract<Entry, { kind: 'duty-answer' }>, target: string) =>
  entry.isAccepted
    ? `在职责卡上点了「定下来」：${target}的职责改成了卡上那一版，从现在起照它做。`
    : '在职责卡上点了「先不定」：职责没改。问问用户哪里不对，改好了再出一张。'

/** How the user let an ask go without answering it; ref: where the ask is recorded. */
const ignoredNote = (ref: string) =>
  `忽略了你在 ${ref} 放到他面前的那件事：没有选，也不用再等他；除非情况变了，别再问同一件。`

/** How the user changed a file of the library in the app, without the text itself. */
const fileEditNote = (file: string) =>
  `在资料库里改了 ${file} 并保存了。之后要用它，先用 read_file 读现在的内容，别照你记得的旧内容写；要整篇重写前先问用户，别把用户的修改覆盖掉。`

/** Who wrote an entry, for transcripts the model reads as plain text (summaries, search results). */
export function speaker(entry: Entry, state: HarnessState, botName: string): string {
  switch (entry.kind) {
    case 'user':
    case 'skill-answer':
    case 'duty-answer':
    case 'ask-ignored':
    case 'file-edit':
      return '用户'
    case 'bot':
      return botName
    case 'from-bot':
      return `委托自 ${state.bots[entry.from]?.name ?? entry.from}`
    case 'routine':
      return `例行任务「${entry.name}」`
    case 'task-result':
      return `任务「${entry.title}」`
    case 'tool':
      return '工具'
    default:
      return entry satisfies never
  }
}
