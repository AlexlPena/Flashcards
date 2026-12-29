import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Library } from './model'

export type Snapshot = { library: Library, version: string | null }
export type SessionExpired = (pending?: Snapshot) => void

type View = {
  library: Library
  dirty: boolean
  saving: boolean
  queued: boolean
  problem: 'conflict' | 'write' | null
}

const idleDelay = 15_000
const maximumDelay = 90_000
const focusInterval = 10_000

// One queue per signed-in session. Nothing is persisted in the browser.
export function createLibrarySync(initial: Snapshot, onExpired: SessionExpired) {
  let version = initial.version
  let view: View = { library: initial.library, dirty: false, saving: false, queued: false, problem: null }
  let expired = false
  let checking = false
  let lastCheck = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  let deadline: number | undefined
  let next: 'now' | 'progress' | undefined
  const listeners = new Set<() => void>()

  function publish(changes: Partial<View>) {
    view = { ...view, ...changes }
    view.queued = next === 'progress' && !view.saving && !view.problem
    listeners.forEach(notify => notify())
  }

  function pendingChanges() {
    return view.dirty ? { library: view.library, version } : undefined
  }

  function clearProgress() {
    clearTimeout(timer)
    timer = undefined
    deadline = undefined
  }

  function scheduleProgress() {
    const now = Date.now()
    deadline ??= now + maximumDelay
    clearTimeout(timer)
    timer = setTimeout(save, Math.min(idleDelay, Math.max(0, deadline - now)))
  }

  function authorized(response: Response) {
    if (expired || !listeners.size) return false
    if (response.status !== 401) return true
    expired = true
    clearProgress()
    next = undefined
    publish({ saving: false })
    onExpired(pendingChanges())
    return false
  }

  function fail(problem: 'conflict' | 'write') {
    clearProgress()
    next = undefined
    publish({ saving: false, problem })
  }

  function committed(newVersion: string) {
    version = newVersion
    publish({ saving: false, dirty: !!next })
    if (next === 'now') void save()
  }

  // Only one PUT can be in flight. A manual save or an elapsed progress timer
  // promotes any waiting changes to an immediate write after that PUT commits.
  async function save() {
    if (expired || !listeners.size || !view.dirty || view.problem === 'conflict') return
    clearProgress()
    if (view.saving) {
      if (next) next = 'now'
      return
    }
    next = undefined
    const library = view.library
    publish({ saving: true, problem: null })
    try {
      const body = JSON.stringify({ library, version })
      const response = await fetch('/api/library', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
        mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(30000),
        keepalive: new Blob([body]).size < 64 * 1024,
      })
      if (!authorized(response)) return
      if (response.status === 409) return fail('conflict')
      if (!response.ok) throw new Error()
      const result = await response.json()
      if (typeof result.version !== 'string' || !result.version) throw new Error()
      committed(result.version)
    } catch {
      fail('write')
    }
  }

  function update(change: (current: Library) => Library, policy?: 'progress') {
    if (expired || !listeners.size) return
    const library = change(view.library)
    if (library === view.library) return
    if (view.problem !== 'conflict') {
      // A flip must never delay an edit that is waiting for an earlier PUT.
      next = policy === 'progress' && next !== 'now' ? 'progress' : 'now'
      if (next === 'progress') scheduleProgress()
    }
    publish({ library, dirty: true })
    if (next === 'now') void save()
  }

  async function refresh() {
    if (expired || !listeners.size || checking || view.saving) return
    if (view.problem === 'write') return save()
    if (Date.now() - lastCheck < focusInterval) return
    lastCheck = Date.now()
    checking = true
    const expected = version
    try {
      const response = await fetch('/api/library', {
        cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000),
      })
      if (!authorized(response) || !response.ok) return
      const remote = await response.json()
      // A delayed GET may predate our own PUT. Never swap decks underneath an
      // unfinished quiz or open editor. A reload can adopt the remote version.
      if (!view.dirty && version === expected && remote.version !== expected) {
        publish({ problem: 'conflict' })
      }
    } catch {
      // An offline focus check is harmless. The next PUT still checks version.
    } finally {
      checking = false
    }
  }

  function subscribe(notify: () => void) {
    listeners.add(notify)
    if (listeners.size === 1 && !expired && next === 'progress') scheduleProgress()
    return () => {
      listeners.delete(notify)
      if (!listeners.size) clearProgress()
    }
  }

  return { subscribe, pendingChanges, getSnapshot: () => view, update, retry: save, refresh }
}

export function useLibrary(initial: Snapshot, onExpired: SessionExpired) {
  const [sync] = useState(() => createLibrarySync(initial, onExpired))
  const state = useSyncExternalStore(sync.subscribe, sync.getSnapshot)

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (sync.getSnapshot().dirty) event.preventDefault()
    }
    function visible() {
      if (!document.hidden) void sync.refresh()
    }
    function visibilityChanged() {
      if (document.hidden) void sync.retry()
      else visible()
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('focus', visible)
    window.addEventListener('online', visible)
    window.addEventListener('pagehide', sync.retry)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', visible)
      window.removeEventListener('pagehide', sync.retry)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [sync])

  return { ...state, update: sync.update, retry: sync.retry, pendingChanges: sync.pendingChanges }
}
