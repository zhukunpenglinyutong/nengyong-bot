import { type FinishReason, type ModelMessage, stepCountIs, streamText, type TextStreamPart, type ToolSet } from 'ai'
import { z } from 'zod'
import type { Activity, Entry } from '../shared/bridge'
import type { Trace } from '../shared/debug'
import { strings } from '../shared/strings'
import type { RunModel } from './runModel'
import type { Store } from './store'
import { sessionHeaders } from './sessionHeaders'
import { endTrace, startTrace, type TraceStart, traceWith } from './trace'
import { usageOf } from './usage'

interface TurnOptions {
  store: Store
  botId: string
  transcriptId: string
  runId: string // what the 用量 page counts as one chat turn or task
  model: RunModel
  system: string
  messages: ModelMessage[]
  tools: ToolSet
  maxSteps: number
  silenceSeconds: number // the model sending nothing for this long ends the run with an error
  abortSignal?: AbortSignal // ends the run at once, tool calls under way included: a task stopped or timed out
  stopSignal?: AbortSignal // the user stopped the reply: it ends once the tool calls under way have recorded their results
  onStreaming?: (text: string) => void
  onEntry?: (entry: Entry) => void
  onActivity?: (activity: Activity) => void
  onPart?: (part: TextStreamPart<ToolSet>) => void // every part of the stream as it comes, before it is recorded
  trace: TraceStart
  // the trace of the run this one continues in the same turn: its steps stay, and this run's are added after them
  previousTrace?: Trace
  onTrace: (trace: Trace) => void // at the start, after every recorded part but the streamed text, and at the end
}

interface Paragraph {
  seq: number
  text: string
}

/**
 * One model run with tools: each paragraph it writes and each tool result is recorded in the transcript.
 * `closing` is the last paragraph written after the last tool result, which a task hands back as its conclusion.
 * `finishReason` is 'tool-calls' when the step limit cut it off mid-work, undefined when it was aborted.
 */
export async function runTurn(
  options: TurnOptions,
): Promise<{ closing?: Paragraph; finishReason?: FinishReason; trace: Trace }> {
  const { store, transcriptId, onStreaming = () => {}, onEntry = () => {}, onActivity = () => {} } = options
  let closing: Paragraph | undefined
  let finishReason: FinishReason | undefined
  let streamed = ''
  let requestId: string | undefined
  const flush = () => {
    const text = streamed.trim()
    streamed = ''
    onStreaming('')
    if (!text) return
    const model = options.model.name()
    const fallbackFrom = options.model.fallbackFrom()
    const entry = store.append(transcriptId, {
      kind: 'bot',
      text,
      model,
      ...(fallbackFrom ? { fallbackFrom } : {}),
      ...(requestId ? { requestId } : {}),
    })
    closing = { seq: entry.seq, text }
    onEntry(entry)
  }
  const recordTool = (toolCallId: string, name: string, input: unknown, output: unknown) => {
    closing = undefined
    onEntry(store.append(transcriptId, { kind: 'tool', name, input, output, toolCallId }))
  }
  let trace = options.previousTrace
    ? {
        ...options.previousTrace,
        maxSteps: options.previousTrace.maxSteps + options.maxSteps,
        endedAt: null,
        finishReason: null,
        error: null,
      }
    : startTrace(transcriptId, options.maxSteps, options.trace, Date.now())
  let failure: string | null = null
  options.onTrace(trace)
  const silenceMs = options.silenceSeconds * 1000
  const halt = new AbortController() // ends a stopped reply once no tool call is under way
  const toolCallsUnderWay = new Set<string>()
  const haltIfIdle = () => {
    if (options.stopSignal?.aborted && toolCallsUnderWay.size === 0) halt.abort()
  }
  options.stopSignal?.addEventListener('abort', haltIfIdle, { once: true })
  try {
    const result = streamText({
      model: options.model.model,
      system: options.system,
      messages: options.messages,
      tools: options.tools,
      stopWhen: stepCountIs(options.maxSteps),
      abortSignal: options.abortSignal ? AbortSignal.any([options.abortSignal, halt.signal]) : halt.signal,
      timeout: { firstChunkMs: silenceMs, chunkMs: silenceMs },
      headers: sessionHeaders(transcriptId),
      include: { rawChunks: true },
    })
    for await (const part of result.fullStream) {
      options.onPart?.(part)
      const next = traceWith(trace, part, Date.now())
      if (next !== trace && part.type !== 'text-delta') options.onTrace(next)
      trace = next
      switch (part.type) {
        case 'start-step':
          requestId = undefined
          break
        case 'raw':
          requestId ??= ResponseChunk.safeParse(part.rawValue).data?.id
          break
        case 'text-delta':
          if (!streamed) onActivity({ kind: 'typing' })
          streamed += part.text
          onStreaming(streamed)
          break
        case 'text-end':
          flush()
          break
        case 'reasoning-start':
          onActivity({ kind: 'thinking' })
          break
        case 'tool-input-start':
          onActivity({ kind: 'tool', tool: part.toolName })
          break
        case 'tool-call':
          toolCallsUnderWay.add(part.toolCallId)
          onActivity({ kind: 'tool', tool: part.toolName })
          break
        case 'tool-result':
          recordTool(part.toolCallId, part.toolName, part.input, part.output)
          toolCallsUnderWay.delete(part.toolCallId)
          haltIfIdle()
          break
        case 'tool-error':
          recordTool(part.toolCallId, part.toolName, part.input, { error: String(part.error) })
          toolCallsUnderWay.delete(part.toolCallId)
          haltIfIdle()
          break
        case 'finish-step': {
          const usage = usageOf(part.usage)
          if (usage) {
            const { botId, runId } = options
            store.addUsage({ at: Date.now(), runId, transcriptId, botId, model: options.model.name(), ...usage })
          }
          break
        }
        case 'finish':
          finishReason = part.finishReason
          break
        case 'error':
          throw part.error
        case 'abort': // the SDK ends a timed-out stream as aborted, like one the caller aborted
          if (!options.abortSignal?.aborted && !halt.signal.aborted)
            throw new Error(strings().harness.modelSilent(options.silenceSeconds))
          break
        default: // the SDK streams many more part kinds; none of the others is shown or recorded
      }
    }
    flush()
    const broken = finishReason && brokenFinish()[finishReason]
    if (broken) throw new Error(broken)
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    flush() // keep whatever was streamed before a failure
    trace = endTrace(trace, Date.now(), failure)
    options.onTrace(trace)
  }
  return { closing, finishReason, trace }
}

// the stream ended without a normal finish and usually without an error part: say why instead of going quiet
const brokenFinish = (): Partial<Record<FinishReason, string>> => ({
  interrupted: strings().harness.brokenFinish.interrupted,
  error: strings().harness.brokenFinish.error,
  'content-filter': strings().harness.brokenFinish.contentFilter,
  length: strings().harness.brokenFinish.length,
})

// the SDK reports the API's response id only when a step ends, after its paragraphs are recorded; every OpenAI-compatible chunk carries it
const ResponseChunk = z.object({ id: z.string().min(1) })
