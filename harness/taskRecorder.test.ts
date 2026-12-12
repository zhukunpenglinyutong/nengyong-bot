// @vitest-environment node
import { expect, it } from 'vitest'
import { createStore } from './store'
import { createTaskRecorder } from './taskRecorder'

it('forgets the live process of a task whose bot was deleted before its final flush', () => {
  const store = createStore(':memory:')
  store.syncRoster([{ id: 'writer', name: '写作' }])
  store.saveTask({
    id: 't1',
    botId: 'writer',
    requestedBy: 'writer',
    source: { kind: 'chat' },
    title: '写一段',
    status: 'running',
    statusText: '',
    createdAt: 1,
  })
  const recorder = createTaskRecorder({ store, emit: () => {}, publish: () => {} })
  recorder.record('t1', { kind: 'say', text: '写完了', isAgent: false })
  store.deleteBot('writer')
  recorder.end('t1')
  expect(recorder.process('t1')).toBeNull()
  store.close()
})
