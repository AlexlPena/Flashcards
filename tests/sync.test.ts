import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { starterLibrary, type Library } from '../src/model.ts'
import { createLibrarySync } from '../src/useLibrary.ts'

function setup(t: TestContext) {
  const expired = t.mock.fn()
  const sync = createLibrarySync({ library: starterLibrary(), version: null }, expired)
  const unsubscribe = sync.subscribe(() => {})
  const requests: { method: string, body?: { library: Library, version: string | null }, respond: (r: Response) => void }[] = []
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    assert.equal(url, '/api/library')
    return new Promise<Response>(respond => requests.push({
      method: init.method || 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined, respond,
    }))
  })
  return { ...sync, unsubscribe, expired, requests }
}

const choose = (id: string) => (library: Library) => ({ ...library, activeId: id })

test('rapid changes save once per in-flight batch using the latest acknowledged version', async t => {
  const { update, getSnapshot, requests } = setup(t)
  update(choose('languages'))
  update(choose('orbit'))
  update(choose('globe'))
  assert.equal(requests.length, 1)
  assert.equal(requests[0].method, 'PUT')
  assert.equal(requests[0].body!.version, null)
  assert.equal(requests[0].body!.library.activeId, 'languages')
  assert.equal(getSnapshot().dirty, true)
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  assert.equal(requests.length, 2)
  assert.equal(requests[1].body!.version, 'v1')
  assert.equal(requests[1].body!.library.activeId, 'globe')
  assert.equal(getSnapshot().saving, true)
  requests[1].respond(Response.json({ version: 'v2' }))
  await setImmediate()
  assert.equal(getSnapshot().dirty, false)
  assert.equal(getSnapshot().saving, false)
})

test('failed saves remain dirty until retry, a version conflict never overwrites remote data', async t => {
  const { update, getSnapshot, requests, retry } = setup(t)
  update(choose('languages'))
  requests[0].respond(new Response(null, { status: 503 }))
  await setImmediate()
  assert.equal(getSnapshot().problem, 'write')
  assert.equal(getSnapshot().dirty, true)
  const pending = retry()
  requests[1].respond(new Response(null, { status: 409 }))
  await pending
  update(choose('orbit'))
  await retry()
  assert.equal(getSnapshot().problem, 'conflict')
  assert.equal(getSnapshot().dirty, true)
  assert.equal(getSnapshot().library.activeId, 'orbit')
  assert.equal(requests.length, 2)
})

test('focus check ignores own concurrent save but flags a newer remote library without swapping decks', async t => {
  const { update, getSnapshot, requests, refresh } = setup(t)
  const staleRead = refresh()
  assert.equal(requests[0].method, 'GET')
  update(choose('languages'))
  requests[1].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  requests[0].respond(Response.json({ version: null }))
  await staleRead
  assert.equal(getSnapshot().problem, null)
  const remoteRead = refresh()
  requests[2].respond(Response.json({ version: 'v2', library: starterLibrary() }))
  await remoteRead
  assert.equal(getSnapshot().problem, 'conflict')
  assert.equal(getSnapshot().library.activeId, 'languages')
  assert.equal(getSnapshot().dirty, false)
})

test('an expired session stops queued writes and signals only once', async t => {
  const { update, expired, requests, retry, refresh } = setup(t)
  update(choose('languages'))
  update(choose('globe'))
  requests[0].respond(new Response(null, { status: 401 }))
  await setImmediate()
  await retry()
  await refresh()
  assert.equal(expired.mock.callCount(), 1)
  assert.equal(requests.length, 1)
})

test('a delayed response from a previous session cannot sign out a new session', async t => {
  const { refresh, expired, requests, unsubscribe } = setup(t)
  const pending = refresh()
  unsubscribe()
  requests[0].respond(new Response(null, { status: 401 }))
  await pending
  assert.equal(expired.mock.callCount(), 0)
})
