export function wantsSwipe(dx: number, dy: number) {
  return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)
}

export function swipeAction(dx: number, width: number, canUnsubscribe: boolean) {
  if (!width) return null
  const threshold = Math.min(width * 0.35, 140)
  if (dx <= -threshold) return "read"
  if (canUnsubscribe && dx >= threshold) return "confirm"
  return null
}
