import { useEffect, useEffectEvent } from 'react'

/**
 * Window-wide capture-phase keydown listener that still fires while an input, textarea or contenteditable has focus
 * (unlike `useKeyDown`). Ignores IME composition and skips while any modal `<dialog open>` is shown.
 */
export function useHotkey(onKeyDown: (event: KeyboardEvent) => void) {
  const handle = useEffectEvent(onKeyDown)

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (document.querySelector('dialog[open]')) return
      handle(event)
    }
    window.addEventListener('keydown', listener, { capture: true })
    return () => window.removeEventListener('keydown', listener, { capture: true })
  }, [])
}
