import { useEffect, useRef, useState } from 'react'
import { App } from './App'
import { parseBackup } from './model'
import { SignIn } from './SignIn'
import type { Snapshot } from './useLibrary'

type Screen =
  | { kind: 'loading' }
  | { kind: 'login', clientId?: string, nonce?: string, error?: string }
  | { kind: 'ready', email: string, initial: Snapshot }

export function Account() {
  const [screen, setScreen] = useState<Screen>({ kind: 'loading' })
  const current = useRef<AbortController | null>(null)
  // Keep an interrupted save in memory behind the login screen until the same owner returns.
  const pending = useRef<Snapshot | undefined>(undefined)
  const snapshot = useRef<() => Snapshot | undefined>(null)
  const channel = useRef<BroadcastChannel | null>(null)

  async function open(credential?: string, notice?: string) {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    setScreen({ kind: 'loading' })
    try {
      const response = await fetch('/api/session', {
        signal, cache: 'no-store', redirect: 'error',
        ...(credential ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential }) } : {}),
      })
      if (credential && (response.status === 403 || response.status === 401)) {
        void open(undefined, response.status === 403 ? 'This Google account doesn’t have access to this library.'
          : 'Google sign-in expired. Please sign in again.')
        return
      }
      const session = await response.json()
      if (controller.signal.aborted) return
      if (session.error === 'configuration') {
        setScreen({ kind: 'login', error: 'Google sign-in setup is incomplete. Try again after configuration.' })
        return
      }
      if (!response.ok) throw new Error()
      if (!session.authenticated) {
        if (!session.clientId || !session.nonce) throw new Error()
        setScreen({ kind: 'login', clientId: session.clientId, nonce: session.nonce, error: notice })
        return
      }
      const result = await fetch('/api/library', { signal, cache: 'no-store', redirect: 'error' })
      if (result.status === 401) {
        setScreen({ kind: 'login', error: 'Check that cookies are enabled, then sign in again.' })
        return
      }
      if (!result.ok) throw new Error()
      const { library, version } = await result.json()
      if (controller.signal.aborted) return
      if (version !== null && typeof version !== 'string') throw new Error()
      setScreen({ kind: 'ready', email: session.email, initial: {
        library: parseBackup(JSON.stringify(library)), version,
      } })
    } catch {
      if (!controller.signal.aborted) setScreen({ kind: 'login',
        error: 'Couldn’t open your library. Check your connection and try again.' })
    }
  }

  useEffect(() => {
    let active = true
    queueMicrotask(() => { if (active) void open() })
    function recheck() {
      if (snapshot.current) pending.current = snapshot.current()
      void open()
    }
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('flashcards-account')
      channel.current.onmessage = recheck
    }
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) recheck() }
    window.addEventListener('pageshow', onShow)
    return () => {
      active = false
      current.current?.abort()
      channel.current?.close()
      window.removeEventListener('pageshow', onShow)
    }
  }, [])

  async function signOut() {
    const response = await fetch('/api/session', { method: 'DELETE', redirect: 'error', signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error()
    pending.current = undefined
    channel.current?.postMessage('signed-out')
    void open()
  }

  if (screen.kind === 'ready') {
    return <App email={screen.email} initial={screen.initial} onSignOut={signOut}
      interrupted={pending.current} snapshot={snapshot}
      onExpired={changes => {
        pending.current = changes
        void open(undefined, 'Your session expired. Please sign in again.')
      }} />
  }
  return <SignIn {...(screen.kind === 'login' ? screen : {})} busy={screen.kind === 'loading'}
    onCredential={token => void open(token)} onRetry={() => void open()} />
}
