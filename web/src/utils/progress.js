const STORAGE_KEY = 'moviebox:continue-watching'
const EVENT_NAME = 'moviebox:progress'

function entryKey(entry) {
  return `${entry.type}:${entry.id}:${entry.season || 0}:${entry.episode || 0}`
}

export function getProgressEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((entry) => entry && entry.id && entry.type)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
  } catch {
    return []
  }
}

export function saveProgress(entry) {
  if (!entry?.id || !entry?.type) return
  try {
    const entries = getProgressEntries()
    const key = entryKey(entry)
    const next = entries.filter((item) => entryKey(item) !== key)
    const duration = Number(entry.duration) || 0
    const position = Number(entry.position) || 0
    if (duration > 0 && position / duration > 0.96) {
      // Finished: don't offer to resume near the end.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 12)))
      window.dispatchEvent(new Event(EVENT_NAME))
      return
    }
    next.unshift({ ...entry, updatedAt: Date.now() })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 12)))
    window.dispatchEvent(new Event(EVENT_NAME))
  } catch {
    // localStorage can be unavailable in private mode.
  }
}

export function removeProgress(entry) {
  if (!entry) return
  try {
    const key = entryKey(entry)
    const next = getProgressEntries().filter((item) => entryKey(item) !== key)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    window.dispatchEvent(new Event(EVENT_NAME))
  } catch {
    // ignore
  }
}

export function subscribeProgress(callback) {
  window.addEventListener(EVENT_NAME, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(EVENT_NAME, callback)
    window.removeEventListener('storage', callback)
  }
}
