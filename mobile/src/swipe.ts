export function wantsSwipe(dx: number, dy: number) {
  return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)
}

export function swipeAction(dx: number, width: number, canUnsubscribe: boolean) {
  if (width <= 0 || Math.abs(dx) < Math.min(width * 0.35, 140)) return null
  if (dx < 0) return "read"
  return canUnsubscribe ? "confirm" : null
}
