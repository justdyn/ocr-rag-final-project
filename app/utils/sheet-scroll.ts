export type CellBox = { left: number; top: number; width: number; height: number }
type Scroller = Pick<HTMLElement, 'scrollLeft' | 'scrollTop' | 'clientWidth' | 'clientHeight'>

function nearest(scroll: number, viewport: number, gutter: number, start: number, size: number) {
  if (start - gutter < scroll || size > viewport - gutter) return start - gutter
  return Math.max(scroll, start + size - viewport)
}

/** `box` is in scroll-content pixels, so it already includes the sticky headers' gutter. */
export function scrollCellIntoView(scroller: Scroller, box: CellBox, gutterX: number, gutterY: number) {
  scroller.scrollLeft = nearest(scroller.scrollLeft, scroller.clientWidth, gutterX, box.left, box.width)
  scroller.scrollTop = nearest(scroller.scrollTop, scroller.clientHeight, gutterY, box.top, box.height)
}
