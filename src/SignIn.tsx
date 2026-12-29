import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LoaderCircle, LockKeyhole, RotateCw } from 'lucide-react'
import './signin.css'

type SignInProps = {
  clientId?: string
  nonce?: string
  busy?: boolean
  error?: string
  onCredential: (token: string) => void
  onRetry: () => void
}

type GoogleIdentity = {
  initialize(options: {
    client_id: string
    nonce: string
    ux_mode: 'popup'
    callback: (response: { credential: string }) => void
  }): void
  renderButton(parent: HTMLElement, options: Record<string, string>): void
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentity } }
  }
}

// Share one script between renders, including React's development remount.
let loading: Promise<GoogleIdentity> | undefined
function loadGoogle() {
  const id = window.google?.accounts?.id
  if (id) return Promise.resolve(id)
  return loading ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement('script')
    const timer = window.setTimeout(fail, 12000)
    function fail() {
      window.clearTimeout(timer)
      script.remove()
      loading = undefined
      reject(new Error('Sign-in unavailable'))
    }
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onerror = fail
    script.onload = () => {
      window.clearTimeout(timer)
      const google = window.google?.accounts?.id
      if (google) resolve(google)
      else fail()
    }
    document.head.append(script)
  })
}

function Loading() {
  return <p className="sign-in-loading" role="status">
    <LoaderCircle aria-hidden="true" />Loading…
  </p>
}

function GoogleButton({ clientId, nonce, onCredential, onRetry }: Required<Omit<SignInProps, 'busy' | 'error'>>) {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const submit = useEffectEvent(onCredential)

  useEffect(() => {
    const target = ref.current!
    let active = true
    let observer: ResizeObserver | undefined
    loadGoogle().then(google => {
      if (!active) return
      google.initialize({
        client_id: clientId,
        nonce,
        ux_mode: 'popup',
        callback: ({ credential }) => {
          if (active) submit(credential)
        },
      })
      let width = 0
      const render = () => {
        if (!active || width === target.clientWidth) return
        width = target.clientWidth
        target.replaceChildren()
        google.renderButton(target, {
          type: 'standard', theme: 'outline', size: 'large', text: 'signin_with',
          shape: 'pill', logo_alignment: 'center', width: String(width),
        })
        setState('ready')
      }
      render()
      observer = new ResizeObserver(render)
      observer.observe(target)
    }).catch(() => {
      if (active) setState('failed')
    })

    return () => {
      active = false
      observer?.disconnect()
      target.replaceChildren()
    }
  }, [clientId, nonce])

  return <>
    <div className="google-button" ref={ref} />
    {state === 'loading' && <Loading />}
    {state === 'failed' && <>
      <p role="alert">Google sign-in couldn’t load. Check your connection and try again.</p>
      <Retry onRetry={onRetry} />
    </>}
  </>
}

function Retry({ onRetry }: Pick<SignInProps, 'onRetry'>) {
  return <button className="btn" onClick={onRetry}><RotateCw aria-hidden="true" />Try again</button>
}

export function SignIn({ clientId, nonce, busy, error, onCredential, onRetry }: SignInProps) {
  return <main className="sign-in">
    <div className="stack">
      <section className="sign-in-card" aria-labelledby="sign-in-title">
        <img src="/cards.svg" width="64" height="64" alt="" />
        <h1 id="sign-in-title">Flashcards</h1>
        <p>Keep your decks and study progress in sync across devices.</p>
        <div className="sign-in-action">
          {busy ? <Loading /> : <>
            {error && <p role="alert">{error}</p>}
            {clientId && nonce
              ? <GoogleButton key={nonce} clientId={clientId} nonce={nonce} onCredential={onCredential} onRetry={onRetry} />
              : error ? <Retry onRetry={onRetry} /> : <Loading />}
          </>}
        </div>
        <p className="sign-in-private"><LockKeyhole aria-hidden="true" />Private library</p>
      </section>
    </div>
  </main>
}
