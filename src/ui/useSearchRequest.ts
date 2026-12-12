import { useEffect, useEffectEvent, useRef, useState } from 'react'

interface SearchRequestResult<T> {
  result: T | null
  isLoading: boolean
  error: string | null
}

interface InternalState<T> {
  settledKey: string | null
  revision: string
  result: T | null
  error: string | null
}

const EMPTY: InternalState<never> = { settledKey: null, revision: '', result: null, error: null }

export function useSearchRequest<T>(
  key: string | null,
  run: () => Promise<T>,
  delayMs: number,
  revision: string,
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
          setState({ settledKey: key, revision, result, error: null })
        },
        (error: unknown) => {
          if (requestSeq.current !== seq) return
          const message = error instanceof Error ? error.message : String(error)
          setState((current) => ({
            settledKey: key,
            revision,
            result: current.revision === revision ? current.result : null,
            error: message,
          }))
        },
      )
    }
    if (delayMs <= 0) {
      start()
      return
    }
    const timer = setTimeout(start, delayMs)
    return () => clearTimeout(timer)
  }, [key, delayMs, revision])

  if (key === null) return { result: null, isLoading: false, error: null }
  const current = state.revision === revision ? state : EMPTY
  const isLoading = current.settledKey !== key
  return { result: current.result, isLoading, error: isLoading ? null : current.error }
}
