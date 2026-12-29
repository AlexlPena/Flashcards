import { STORAGE_KEY, parseBackup, type Library } from './model'

const original = 'http://127.0.0.1:5173'
const local = 'http://localhost:5173'
const previousKey = STORAGE_KEY + '.previous-address'

// Google accepts localhost for the development button. Browser storage is
// origin-specific, so the previous URL must still be able to read its own copy.
export function routeLocalApp() {
  if (location.origin !== original) {
    if (location.origin === local && location.hash === '#previous-library') {
      try { localStorage.setItem(previousKey, 'available') } catch { return false }
      history.replaceState(null, '', '/')
    }
    return false
  }

  if (location.pathname === '/import-local' && window.opener) {
    // Send only to this Vite server's canonical origin, never in a URL or HTTP request.
    let raw = null
    try { raw = localStorage.getItem(STORAGE_KEY) } catch { /* Report missing storage below. */ }
    window.opener.postMessage({ raw }, local)
    window.close()
    return true
  }

  let fragment = ''
  try { if (localStorage.getItem(STORAGE_KEY)) fragment = '#previous-library' } catch { /* Storage disabled. */ }
  location.replace(local + '/' + fragment)
  return true
}

export function hasPreviousLibrary() {
  try { return location.origin === local && localStorage.getItem(previousKey) === 'available' }
  catch { return false }
}

// Called only by the signed-in owner's import click. A top-level window keeps
// access to the old origin's storage even when third-party cookies are blocked.
export function readPreviousLibrary(): Promise<Library> {
  return new Promise((resolve, reject) => {
    const popup = window.open(original + '/import-local', '_blank', 'popup,width=440,height=330')
    if (!popup) return reject(new Error('Allow pop-ups to import from your old local address.'))
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', receive)
      reject(new Error('The old local app did not respond. Please retry.'))
    }, 12000)
    function receive(event: MessageEvent) {
      if (event.source !== popup || event.origin !== original) return
      clearTimeout(timer)
      window.removeEventListener('message', receive)
      try { resolve(parseBackup(event.data.raw)) }
      catch { reject(new Error('Could not open the library from your old local address.')) }
    }
    window.addEventListener('message', receive)
  })
}
