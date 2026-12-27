/**
 * The measurements of the board.
 *
 * The board has eight lanes, one per phase. They sit in a horizontal
 * scroller: the window shows as many lanes as it can, the arrows of the board
 * scroll the rest into view.
 */

/** The width of a lane of the board. */
export const LANE_WIDTH = 330

/** The gap between two lanes. */
export const LANE_GAP = 16

/** The padding around the board, on each side. */
export const BOARD_PADDING = 16

/** The smallest width of a lane: below it the cards of the lane break. */
export const LANE_MIN_WIDTH = 290

/** The width of a folded lane: a slim bar with the name of the phase on it. */
export const LANE_FOLDED_WIDTH = 40

/**
 * The width of a lane of the board.
 *
 * The lane has a width of its own: the window does not share it any more, so
 * the width of the lane is the same in every window.
 */
export function laneWidth(): number {
  return LANE_WIDTH
}

/**
 * How many lanes fit into the window without a scroll?
 *
 * The sidebar takes its share, the padding of the page takes its own.
 */
export function lanesThatFit(viewportWidth: number, sidebarWidth: number): number {
  const usable = viewportWidth - sidebarWidth - BOARD_PADDING * 2
  return Math.max(0, Math.floor((usable + LANE_GAP) / (laneWidth() + LANE_GAP)))
}

/**
 * How far a click on an arrow scrolls the board.
 *
 * One lane plus the gap behind it: the next lane comes fully into view.
 */
export function laneScrollStep(laneWidth: number = LANE_WIDTH, gap: number = LANE_GAP): number {
  return laneWidth + gap
}

/**
 * Can the board scroll to the left?
 *
 * A pixel of tolerance: a scroll position of one pixel is the left edge.
 */
export function canScrollLeft(scrollLeft: number): boolean {
  return scrollLeft > 1
}

/**
 * Can the board scroll to the right?
 *
 * The last pixel of the content is the right edge of the board.
 */
export function canScrollRight(scrollLeft: number, scrollWidth: number, clientWidth: number): boolean {
  return scrollLeft + clientWidth < scrollWidth - 1
}

/**
 * Scroll an element to a position.
 *
 * The smooth scroll is the behaviour of a browser; a host without it (a test)
 * gets the position itself.
 */
export function scrollToPosition(element: HTMLElement, left: number): void {
  if (typeof element.scrollTo === 'function') {
    element.scrollTo({ left, behavior: 'smooth' })
    return
  }
  element.scrollLeft = left
}
