import { expect, it } from 'vitest'
import { addRecentSearch, RecentSearches, removeRecentSearch } from './recentSearches'

it('prepends new queries, deduplicates regardless of case, and caps at 8 entries', () => {
  let list: string[] = []
  for (const term of ['一', '二', '三', '四', '五', '六', '七', '八', '九']) list = addRecentSearch(list, term)
  expect(list).toEqual(['九', '八', '七', '六', '五', '四', '三', '二'])

  list = addRecentSearch(list, 'GitHub')
  list = addRecentSearch(list, '  github  ')
  expect(list[0]).toBe('github')
  expect(list.filter((item) => item.toLowerCase() === 'github')).toHaveLength(1)
  expect(list).toHaveLength(8)
})

it('removes one entry and falls back to an empty list on corrupt stored data', () => {
  expect(removeRecentSearch(['工作流', '周报'], '工作流')).toEqual(['周报'])
  expect(RecentSearches.parse('not-an-array')).toEqual([])
  expect(RecentSearches.parse(['', 'ok'])).toEqual([])
})
