import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { accountApi, handle } from '../server/account.ts'
import { starterLibrary } from '../src/model.ts'

const origin = 'https://flashcards.example'
const email = 'owner@example.com'
const sub = '123456789'
const clientId = 'test-client'
const sessionName = '__Host-flashcards-session'
const challengeName = '__Host-flashcards-nonce'
type Route = 'session' | 'library'

function cookie(response: Response, name: string) {
  const header = response.headers.getSetCookie().find(value => value.startsWith(name + '='))
  assert.ok(header, 'Expected a cookie named ' + name)
  return header.split(';')[0]
}

async function fixture() {
  let library = starterLibrary()
  let version: string | null = null
  let revision = 0
  let calls = 0
  const claims: Record<string, unknown> = { sub, email: email.toUpperCase(), email_verified: true }
  const api = accountApi({
    email, sub, clientId, origin, secret: randomBytes(32).toString('hex'),
    async identify(token, audience) {
      if (token !== 'google-response' || audience !== clientId) throw new Error('Invalid identity')
      return claims
    },
    store: {
      async read() {
        calls++
        return { library, version }
      },
      async write(next, expected) {
        calls++
        if (expected !== version) return null
        library = next
        version = '"v' + ++revision + '"'
        return version
      },
    },
  })

  function send(route: Route, method = 'GET', cookie = '', body?: unknown, extra: Record<string, string> = {}) {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json; charset=utf-8', ...extra })
    if (extra.origin === '') headers.delete('origin')
    return api(new Request(origin + '/api/' + route, {
      method, headers, body: typeof body === 'string' ? body : JSON.stringify(body),
    }), route)
  }

  const challenge = await send('session')
  const { nonce } = await challenge.clone().json()
  assert.equal(typeof nonce, 'string')
  const nonceCookie = cookie(challenge, challengeName)
  assert.equal(nonceCookie, challengeName + '=' + nonce)
  claims.nonce = nonce
  const login = (cookie = nonceCookie, credential = 'google-response') =>
    send('session', 'POST', cookie, { credential })
  async function signIn() {
    const start = await send('session')
    claims.nonce = (await start.json()).nonce
    return cookie(await login(cookie(start, challengeName)), sessionName)
  }
  return { send, challenge, claims, login, signIn, storeCalls: () => calls }
}

test('only the verified owner gets an authenticated session and private responses', async () => {
  const { send, challenge, claims, login } = await fixture()
  assert.equal(challenge.status, 200)
  assert.deepEqual(await challenge.json(), { authenticated: false, clientId, nonce: claims.nonce })
  const response = await login()
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { authenticated: true, email })
  assert.equal(cookie(response, challengeName), challengeName + '=')
  const header = response.headers.getSetCookie().find(value => value.startsWith(sessionName + '='))
  assert.ok(header)
  for (const flag of ['Path=/', 'HttpOnly', 'SameSite=Strict', 'Secure']) assert.ok(header.includes(flag))
  assert.ok(!header.includes('Domain='))
  const session = cookie(response, sessionName)
  const current = await send('session', 'GET', session)
  assert.deepEqual(await current.json(), { authenticated: true, email })
  for (const result of [challenge, response, current]) assert.match(result.headers.get('cache-control')!, /no-store/)
  assert.notEqual((await (await send('session')).json()).nonce, claims.nonce)
})

test('missing or mismatched challenge, invalid credential, wrong owner and unverified email are denied', async () => {
  const { login, claims, storeCalls } = await fixture()
  assert.equal((await login('')).status, 401)
  assert.equal((await login(challengeName + '=different')).status, 401)
  assert.equal((await login(undefined, 'invalid')).status, 401)
  for (const override of [{ sub: '999' }, { email: 'someone@example.com' }, { email_verified: false },
    { email_verified: 'true' }, { email: undefined }]) {
    Object.assign(claims, { sub, email, email_verified: true }, override)
    const response = await login()
    assert.equal(response.status, 403)
    assert.equal(response.headers.has('set-cookie'), false)
  }
  assert.equal(storeCalls(), 0)
})

test('library access requires a valid session before any storage access', async () => {
  const { send, storeCalls } = await fixture()
  for (const token of ['', sessionName + '=invalid']) {
    assert.equal((await send('library', 'GET', token)).status, 401)
    assert.equal((await send('library', 'PUT', token, { version: null, library: starterLibrary() })).status, 401)
  }
  assert.equal(storeCalls(), 0)
})

test('two devices can read and save, and stale versions cannot overwrite a newer library', async () => {
  const { send, signIn } = await fixture()
  const owner = await signIn()
  const initial = await send('library', 'GET', owner)
  assert.equal(initial.status, 200)
  assert.match(initial.headers.get('cache-control')!, /no-store/)
  assert.deepEqual(await initial.json(), { version: null, library: starterLibrary() })
  const library = starterLibrary()
  library.decks[0].title = 'My deck'
  const create = await send('library', 'PUT', owner, { library, version: null })
  assert.equal(create.status, 200)
  assert.deepEqual(await create.json(), { version: '"v1"' })
  const second = await signIn()
  assert.deepEqual(await (await send('library', 'GET', second)).json(), { library, version: '"v1"' })
  library.decks[0].cards[0].starred = true
  const save = await send('library', 'PUT', second, { library, version: '"v1"' })
  assert.deepEqual(await save.json(), { version: '"v2"' })
  for (const version of [null, '"v1"']) {
    assert.equal((await send('library', 'PUT', owner, { version, library: starterLibrary() })).status, 409)
  }
  assert.deepEqual(await (await send('library', 'GET', owner)).json(), { library, version: '"v2"' })
})

test('invalid JSON, versions, oversized bodies and invalid libraries never reach storage', async () => {
  const { send, signIn, storeCalls } = await fixture()
  const owner = await signIn()
  const library = starterLibrary()
  for (const body of ['{', { library }, { version: '*', library }, { version: 1, library },
    { version: null, library: {} }, { version: null, library: { ...library, activeId: 'missing' } },
    { version: null, library, extra: 'x'.repeat(4_000_000) }]) {
    assert.equal((await send('library', 'PUT', owner, body)).status, 400)
  }
  assert.equal(storeCalls(), 0)
})

test('cross-site requests and non-JSON writes are refused', async () => {
  const { send, signIn, storeCalls } = await fixture()
  const owner = await signIn()
  const body = { version: null, library: starterLibrary() }
  for (const source of ['', 'https://other.example']) {
    assert.equal((await send('library', 'PUT', owner, body, { origin: source })).status, 403)
    assert.equal((await send('session', 'DELETE', owner, undefined, { origin: source })).status, 403)
    assert.equal((await send('session', 'POST', '', {}, { origin: source })).status, 403)
  }
  assert.equal((await send('library', 'GET', owner, undefined, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await send('library', 'PUT', owner, body, { 'content-type': 'text/plain' })).status, 415)
  assert.equal(storeCalls(), 0)
})

test('signing out clears the session cookie and subsequent requests require sign-in', async () => {
  const { send, signIn } = await fixture()
  const response = await send('session', 'DELETE', await signIn())
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { authenticated: false })
  assert.match(response.headers.get('set-cookie')!, /Max-Age=0/)
  const cleared = cookie(response, sessionName)
  assert.equal(cleared, sessionName + '=')
  assert.equal((await send('library', 'GET', cleared)).status, 401)
})

test('missing server configuration or a short session secret fails closed', async () => {
  const config = {
    FLASHCARDS_OWNER_SUB: sub, FLASHCARDS_OWNER_EMAIL: email, GOOGLE_CLIENT_ID: clientId,
    SESSION_SECRET: randomBytes(32).toString('hex'), BLOB_READ_WRITE_TOKEN: 'unused',
  }
  const invalid = Object.keys(config).map(key => ({ ...config, [key]: ' ' }))
  invalid.push({ ...config, SESSION_SECRET: 'short' })
  for (const env of invalid) {
    for (const route of ['session', 'library'] as const) {
      const response = await handle(new Request(origin + '/api/' + route), route, env)
      assert.equal(response.status, 503)
      assert.deepEqual(await response.json(), { error: 'configuration' })
    }
  }
})
