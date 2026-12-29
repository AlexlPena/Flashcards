import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Library } from './model'

export type Snapshot = { library: Library, version: string | null }
export type SessionExpired = (pending?: Snapshot) => void

type View = {
  library: Library
  dirty: boolean
  saving: boolean
  problem: 'conflict' | 'write' | null
}

// One queue per signed-in session. Nothing is persisted in the browser.
export function createLibrarySync(initial: Snapshot, onExpired: SessionExpired) {
  let version = initial.version
  let view: View = { library: initial.library, dirty: false, saving: false, problem: null }
  let expired = false
  let checking = false
  const listeners = new Set<() => void>()

  function publish(changes: Partial<View>) {
    view = { ...view, ...changes }
    listeners.forEach(notify => notify())
  }

  function pendingChanges() {
    return view.dirty ? { library: view.library, version } : undefined
  }

  function authorized(response: Response) {
    if (expired || !listeners.size) return false
    if (response.status !== 401) return true
    expired = true
    onExpired(pendingChanges())
    return false
  }

  // Only one PUT can be in flight. Changes made while waiting are folded into
  // the next write, which must use the version this one actually committed.
  async function save() {
    if (expired || !listeners.size || !view.dirty || view.saving || view.problem === 'conflict') return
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
      if (response.status === 409) {
        publish({ saving: false, problem: 'conflict' })
        return
      }
      if (!response.ok) throw new Error()
      const result = await response.json()
      if (typeof result.version !== 'string' || !result.version) throw new Error()
      version = result.version
      publish({ saving: false, dirty: library !== view.library })
      if (view.dirty) void save()
    } catch {
      publish({ saving: false, problem: 'write' })
    }
  }

  function update(change: (current: Library) => Library) {
    if (expired) return
    const library = change(view.library)
    if (library === view.library) return
    publish({ library, dirty: true })
    void save()
  }

  async function refresh() {
    if (expired || checking || view.saving) return
    if (view.problem === 'write') return save()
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
    return () => { listeners.delete(notify) }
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
    window.addEventListener('beforeunload', warn)
    window.addEventListener('focus', visible)
    window.addEventListener('online', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [sync])

  return { ...state, update: sync.update, retry: sync.retry, pendingChanges: sync.pendingChanges }
}
