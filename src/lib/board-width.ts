
const BOARD_PATH = /^\/projects\/[^/]+\/?$/

export function isBoardPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return BOARD_PATH.test(pathname)
}
