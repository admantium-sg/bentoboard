export const LANE_WIDTH = 330

export const LANE_GAP = 16

export const BOARD_PADDING = 16

export const LANE_MIN_WIDTH = 290

export const LANE_FOLDED_WIDTH = 40

export interface LanePosition {
  offset: number
  width: number
  folded: boolean
}

export function lanesThatFit(viewportWidth: number, sidebarWidth: number): number {
  const usable = viewportWidth - sidebarWidth - BOARD_PADDING * 2
  return Math.max(0, Math.floor((usable + LANE_GAP) / (LANE_WIDTH + LANE_GAP)))
}

export function laneScrollStep(lane: number = LANE_WIDTH, gap: number = LANE_GAP): number {
  return lane + gap
}

export function canScrollLeft(scrollLeft: number): boolean {
  return scrollLeft > 1
}

export function canScrollRight(scrollLeft: number, scrollWidth: number, clientWidth: number): boolean {
  return scrollLeft + clientWidth < scrollWidth - 1
}

export function scrollToPosition(element: HTMLElement, left: number): void {
  if (typeof element.scrollTo === 'function') {
    element.scrollTo({ left, behavior: 'smooth' })
    return
  }
  element.scrollLeft = left
}

export function laneScrollTarget(
  lanes: LanePosition[],
  scrollLeft: number,
  direction: -1 | 1
): number | null {
  if (!lanes.some((lane) => lane.width > 0)) return null

  let current = -1
  for (let index = 0; index < lanes.length; index += 1) {
    if (lanes[index].offset <= scrollLeft) current = index
  }

  if (direction === 1) {
    for (let index = current + 1; index < lanes.length; index += 1) {
      if (!lanes[index].folded) return lanes[index].offset
    }
    for (let index = current + 1; index < lanes.length; index += 1) {
      return lanes[index].offset
    }
    return null
  }

  if (current <= 0) return null
  for (let index = current - 1; index >= 0; index -= 1) {
    if (!lanes[index].folded) return lanes[index].offset
  }
  return lanes[current - 1].offset
}
