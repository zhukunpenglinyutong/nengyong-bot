import { type RefObject, useEffect } from 'react'

/** Focuses and selects `ref`'s input whenever `nonce` changes to a positive number (including right after mount). */
export function useFocusSelect(ref: RefObject<HTMLInputElement | null>, nonce: number) {
  useEffect(() => {
    if (nonce <= 0) return
    const input = ref.current
    if (!input) return
    input.focus()
    input.select()
  }, [ref, nonce])
}
