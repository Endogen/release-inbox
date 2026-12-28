export interface Notice {
  id: string
  message: string
  detail: string
  undo: () => void
}

/** Actions that can still be undone. The newest is shown; earlier ones return after it. */
export class Notices {
  private entries: { notice: Notice; timer?: ReturnType<typeof setTimeout> }[] = []
  private readonly listeners = new Set<() => void>()

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = () => this.entries.at(-1)?.notice

  /** Without a lifetime, the notice stays until it is hidden. */
  show(notice: Notice, lifetime?: number) {
    this.remove(notice.id)
    const timer = lifetime ? setTimeout(() => this.hide(notice.id), lifetime) : undefined
    this.entries.push({ notice, timer })
    this.emit()
  }

  hide(id: string) {
    if (this.remove(id)) this.emit()
  }

  private remove(id: string) {
    const entry = this.entries.find(({ notice }) => notice.id === id)
    if (!entry) return false
    clearTimeout(entry.timer)
    this.entries = this.entries.filter((other) => other !== entry)
    return true
  }

  private emit() {
    this.listeners.forEach((listener) => listener())
  }
}
