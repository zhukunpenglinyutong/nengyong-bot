import { afterEach, expect, it, vi } from 'vitest'
import { celebrate, celebrateAll } from './confetti'

afterEach(() => {
  vi.useRealTimers()
})

// a timeout belongs to the process, not the page: it would fire after the window is gone; animation frames end with it
it('celebrates without leaving a timeout behind', () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  celebrate(1)
  celebrateAll()
  expect(vi.getTimerCount()).toBe(0)
})
