import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * Going back from a place finds the list as it was: same scroll, same focus. Returns what to call
 * right before a place opens.
 */
export function useListPosition(panel: RefObject<HTMLElement | null>, chosen: number | null) {
  // The page scrolls on phones, and only the panel on bigger screens.
  const scroller = () => (innerWidth <= 760 ? document.documentElement : panel.current!)
  const position = useRef(0)
  /** What was focused in the list when a place opened. */
  const opener = useRef<HTMLElement | null>(null)
  const isOpen = useRef(false)

  useLayoutEffect(() => {
    isOpen.current = chosen !== null
    if (chosen === null) opener.current?.focus({ preventScroll: true })
    scroller().scrollTop = chosen === null ? position.current : 0
  }, [chosen])

  return () => {
    // From one place to another on the map, the list is not on screen.
    if (isOpen.current) return
    position.current = scroller().scrollTop
    const focused = document.activeElement
    opener.current = panel.current!.contains(focused) ? (focused as HTMLElement) : null
  }
}
