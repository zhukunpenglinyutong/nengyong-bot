import { type RefObject, useEffect, useEffectEvent } from 'react'

/** Scrolls the first `[data-search-match]` inside `ref` (or `ref` itself) to center whenever `key` becomes defined or changes. */
export function useScrollIntoView(
  ref: RefObject<HTMLElement | null>,
  key: number | string | undefined,
  onScroll?: () => void,
) {
  const beforeScroll = useEffectEvent(() => onScroll?.())

  useEffect(() => {
    if (key === undefined) return
    const element = ref.current
    if (!element) return
    beforeScroll()
    const target = element.querySelector('[data-search-match]') ?? element
    target.scrollIntoView({ block: 'center' })
  }, [ref, key])
}
