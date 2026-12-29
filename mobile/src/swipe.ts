/** Dragging less than this never counts, however fast. */
const MIN_DISTANCE = 32
/** How long a released row is taken to keep its speed, in seconds. */
const MOMENTUM = 0.15

/** How far to drag a row for its action. */
export function swipeThreshold(width: number) {
  return Math.min(width * 0.35, 140)
}

/** The action of a row released at ``dx``, moving with ``velocity`` in points per second. */
export function swipeAction(dx: number, width: number, canUnsubscribe: boolean, velocity = 0) {
  if (!width || Math.abs(dx) < MIN_DISTANCE) return null
  // A quick flick needs less distance, and pulling the row back cancels.
  const reach = dx + velocity * MOMENTUM
  const threshold = swipeThreshold(width)
  if (dx < 0 && reach <= -threshold) return "read"
  if (canUnsubscribe && dx > 0 && reach >= threshold) return "confirm"
  return null
}

/**
 * How a released row covers the last ``distance``: the duration in milliseconds, and how fast it
 * starts compared to its average speed. It goes on at the ``velocity`` of the finger.
 */
export function leaving(distance: number, velocity: number) {
  const speed = Math.max(velocity / distance, 0)
  const duration = Math.min(Math.max(2000 / speed, 120), 260)
  return { duration, start: (speed * duration) / 1000 }
}
