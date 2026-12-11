import { useEffect, useEffectEvent, useRef, useState } from 'react'

interface SearchRequestResult<T> {
  result: T | null
  isLoading: boolean
  error: string | null
}

interface InternalState<T> {
  settledKey: string | null
  result: T | null
  error: string | null
}

const EMPTY: InternalState<never> = { settledKey: null, result: null, error: null }

/**
 * Runs an async search when `key` changes, waiting `delayMs` of quiet first.
 * Keeps the previous result while loading to avoid flicker, and drops out-of-order responses.
 */
export function useSearchRequest<T>(
  key: string | null,
  run: () => Promise<T>,
  delayMs: number,
): SearchRequestResult<T> {
  const [state, setState] = useState<InternalState<T>>(EMPTY)
  const requestSeq = useRef(0)
  const execute = useEffectEvent(run)

  useEffect(() => {
    const seq = ++requestSeq.current
    if (key === null) {
      setState(EMPTY)
      return
    }
    const start = () => {
      execute().then(
        (result) => {
          if (requestSeq.current !== seq) return
          setState({ settledKey: key, result, error: null })
        },
        (error: unknown) => {
          if (requestSeq.current !== seq) return
          const message = error instanceof Error ? error.message : String(error)
          setState((current) => ({ settledKey: key, result: current.result, error: message }))
        },
      )
    }
    if (delayMs <= 0) {
      start()
      return
    }
    const timer = setTimeout(start, delayMs)
    return () => clearTimeout(timer)
  }, [key, delayMs])

  if (key === null) return { result: null, isLoading: false, error: null }
  const isLoading = state.settledKey !== key
  return { result: state.result, isLoading, error: isLoading ? null : state.error }
}
