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

// A fast response must not refresh the list midway through the exit animation.
export async function dismissSwipe(
  action: NonNullable<ReturnType<typeof swipeAction>>,
  width: number,
  slide: (target: number) => Promise<void>,
  write: () => Promise<unknown>
) {
  await Promise.all([slide(action === "read" ? -width : width), write()])
}
