import { describe, expect, it } from 'vitest'
import type { TaskView } from '../../shared/bridge'
import { EMPTY_THREAD, type Thread } from '../harnessState'
import { botStatusOf, dotKindOf, statusLineOf } from './botStatus'

const NOW = new Date('2026-11-23T08:10:00+08:00').getTime()
const MINUTE = 60_000
const DAY = 86_400_000

function task(id: string, status: TaskView['status'], minutesAgo: number, endedMinutesAgo?: number): TaskView {
  return {
    id,
    title: id,
    status,
    statusText: '',
    createdAt: NOW - minutesAgo * MINUTE,
    endedAt: endedMinutesAgo === undefined ? null : NOW - endedMinutesAgo * MINUTE,
    requestedBy: null,
    isRoutine: false,
  }
}

const withTasks = (...tasks: TaskView[]): Thread => ({ ...EMPTY_THREAD, panel: { ...EMPTY_THREAD.panel, tasks } })
const replying: Thread = {
  ...EMPTY_THREAD,
  progress: { runId: 'r1', activity: { kind: 'thinking' }, since: NOW - 2 * MINUTE, draw: 0 },
}

describe('botStatusOf', () => {
  it('is idle with nothing running and nothing failed', () => {
    expect(botStatusOf('b1', withTasks(task('日报', 'done', 30, 20)), 0, false, NOW)).toEqual({ kind: 'idle' })
  })

  it('flags a last task that failed after the user last looked', () => {
    const failed = task('巡检', 'failed', 10, 5)
    expect(botStatusOf('b1', withTasks(failed), NOW - 6 * MINUTE, false, NOW)).toEqual({ kind: 'failed', task: failed })
  })

  it('does not flag a failure the user has seen since', () => {
    expect(botStatusOf('b1', withTasks(task('巡检', 'failed', 10, 5)), NOW - 4 * MINUTE, false, NOW)).toEqual({
      kind: 'idle',
    })
  })

  it('does not flag a failure while its chat is open', () => {
    expect(botStatusOf('b1', withTasks(task('巡检', 'failed', 10, 5)), 0, true, NOW)).toEqual({ kind: 'idle' })
  })

  it('drops the flag once a later task finishes well', () => {
    const tasks = [task('巡检', 'failed', 70, 65), task('巡检 2', 'done', 10, 5)]
    expect(botStatusOf('b1', withTasks(...tasks), 0, false, NOW)).toEqual({ kind: 'idle' })
  })

  it('puts a failure before a reply in progress', () => {
    const failed = task('巡检', 'failed', 10, 5)
    expect(botStatusOf('b1', { ...replying, panel: withTasks(failed).panel }, 0, false, NOW).kind).toBe('failed')
  })

  it('puts a reply in progress before a running task', () => {
    const status = botStatusOf('b1', { ...replying, panel: withTasks(task('巡检', 'running', 3)).panel }, 0, false, NOW)
    expect(status).toEqual({ kind: 'replying', label: '想一想', since: NOW - 2 * MINUTE })
  })

  it('counts every unfinished task when one runs', () => {
    const running = task('审查 #412', 'running', 3)
    expect(botStatusOf('b1', withTasks(task('审查 #413', 'waiting', 3), running), 0, false, NOW)).toEqual({
      kind: 'working',
      task: running,
      count: 2,
    })
  })

  it('is waiting when its only tasks are queued', () => {
    const queued = task('日报', 'waiting', 1)
    expect(botStatusOf('b1', withTasks(queued), 0, false, NOW)).toEqual({ kind: 'waiting', task: queued })
  })

  it('waits on the user once it is not at work, and is idle when nothing in its chat waits', () => {
    const asking = { ...withTasks(), decisions: 2 }
    expect(botStatusOf('b1', asking, 0, false, NOW)).toEqual({ kind: 'deciding', count: 2 })
    expect(
      botStatusOf('b1', { ...asking, panel: withTasks(task('巡检', 'running', 1)).panel }, 0, false, NOW).kind,
    ).toBe('working')
    expect(botStatusOf('b1', { ...asking, decisions: 0 }, 0, false, NOW)).toEqual({ kind: 'idle' })
  })

  it('is asleep instead of idle once its chat has been quiet for days', () => {
    const quiet = { ...withTasks(), lastAt: NOW - 4 * DAY }
    expect(botStatusOf('b1', quiet, 0, false, NOW)).toEqual({ kind: 'asleep', since: NOW - 4 * DAY, hasTalked: true })
  })

  it('stays asleep while its chat is open: looking does not wake it', () => {
    expect(botStatusOf('b1', { ...withTasks(), lastAt: NOW - 4 * DAY }, NOW, true, NOW).kind).toBe('asleep')
  })

  it('puts work and what waits on the user before sleep', () => {
    const quiet = { ...withTasks(task('巡检', 'running', 1)), lastAt: NOW - 4 * DAY }
    expect(botStatusOf('b1', quiet, 0, false, NOW).kind).toBe('working')
    expect(botStatusOf('b1', { ...withTasks(), lastAt: NOW - 4 * DAY, decisions: 1 }, 0, false, NOW).kind).toBe(
      'deciding',
    )
  })
})

describe('dotKindOf', () => {
  it('shows replying and running a task the same way', () => {
    expect(dotKindOf({ kind: 'replying', label: '想一想', since: NOW })).toBe('busy')
    expect(dotKindOf({ kind: 'working', task: task('巡检', 'running', 1), count: 1 })).toBe('busy')
  })

  it('shows nothing while idle', () => {
    expect(dotKindOf({ kind: 'idle' })).toBeNull()
  })

  it('puts no disc on a sleeping bot: its closed eyes say it', () => {
    expect(dotKindOf({ kind: 'asleep', since: NOW - 4 * DAY, hasTalked: true })).toBeNull()
  })
})

describe('statusLineOf', () => {
  it('says which task failed and when', () => {
    expect(statusLineOf({ kind: 'failed', task: task('巡检', 'failed', 10, 6) }, NOW)).toBe('「巡检」没跑成 · 8:04')
  })

  it('says how long a reply has taken', () => {
    expect(statusLineOf({ kind: 'replying', label: '翻翻旧记录', since: NOW - 2 * MINUTE }, NOW)).toBe(
      '翻翻旧记录 · 2 分钟',
    )
  })

  it('names the running task, how many there are and how long it has run', () => {
    expect(statusLineOf({ kind: 'working', task: task('审查 #412', 'running', 3), count: 2 }, NOW)).toBe(
      '在跑「审查 #412」 等 2 个 · 3 分钟',
    )
  })

  it('leaves the elapsed time out in the first minute', () => {
    expect(statusLineOf({ kind: 'working', task: task('巡检', 'running', 0), count: 1 }, NOW)).toBe('在跑「巡检」')
  })

  it('says how many things wait on the user', () => {
    expect(statusLineOf({ kind: 'deciding', count: 3 }, NOW)).toBe('等你决定 · 3 件')
  })

  it('has no line while idle or asleep', () => {
    expect(statusLineOf({ kind: 'idle' }, NOW)).toBeNull()
    expect(statusLineOf({ kind: 'asleep', since: NOW - 4 * DAY, hasTalked: true }, NOW)).toBeNull()
  })
})
