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
  t.mock.timers.enable({ apis: ['Date'] })
  const { update, getSnapshot, requests, refresh } = setup(t)
  const staleRead = refresh()
  assert.equal(requests[0].method, 'GET')
  update(choose('languages'))
  requests[1].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  requests[0].respond(Response.json({ version: null }))
  await staleRead
  assert.equal(getSnapshot().problem, null)
  await refresh()
  assert.equal(requests.length, 2)
  t.mock.timers.tick(10_000)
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

test('progress saves the latest state after 15 idle seconds', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { update, getSnapshot, requests } = setup(t)
  update(choose('languages'), 'progress')
  t.mock.timers.tick(14_000)
  update(choose('orbit'), 'progress')
  t.mock.timers.tick(14_999)
  assert.equal(requests.length, 0)
  assert.equal(getSnapshot().queued, true)
  assert.equal(getSnapshot().dirty, true)
  assert.equal(getSnapshot().saving, false)
  t.mock.timers.tick(1)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].body!.library.activeId, 'orbit')
  assert.equal(getSnapshot().queued, false)
  assert.equal(getSnapshot().saving, true)
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  assert.equal(getSnapshot().dirty, false)
  assert.equal(getSnapshot().queued, false)
})

test('continuous study saves at 90 seconds, then starts a fresh idle window', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { update, requests } = setup(t)
  for (let i = 0; i < 9; i++) {
    update(choose(i % 2 ? 'languages' : 'orbit'), 'progress')
    assert.equal(requests.length, 0)
    t.mock.timers.tick(10_000)
  }
  assert.equal(requests.length, 1)
  assert.equal(requests[0].body!.library.activeId, 'orbit')
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  update(choose('languages'), 'progress')
  t.mock.timers.tick(14_999)
  assert.equal(requests.length, 1)
  t.mock.timers.tick(1)
  assert.equal(requests[1].body!.version, 'v1')
})

test('edits and manual saves immediately include queued progress and cancel the timer', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { update, requests, retry, getSnapshot } = setup(t)
  update(choose('languages'), 'progress')
  update(current => ({ ...current, seen: { 'globe-0': 1 } }))
  assert.equal(requests[0].body!.library.activeId, 'languages')
  assert.equal(requests[0].body!.library.seen['globe-0'], 1)
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  update(choose('orbit'), 'progress')
  const pending = retry()
  assert.equal(requests[1].body!.version, 'v1')
  assert.equal(requests[1].body!.library.activeId, 'orbit')
  requests[1].respond(Response.json({ version: 'v2' }))
  await pending
  t.mock.timers.tick(100_000)
  assert.equal(getSnapshot().dirty, false)
  assert.equal(requests.length, 2)
})

test('progress can wait for an in-flight save but cannot delay an urgent edit', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { update, requests, getSnapshot } = setup(t)
  update(choose('languages'))
  update(choose('orbit'), 'progress')
  assert.equal(getSnapshot().queued, false)
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  assert.equal(requests.length, 1)
  assert.equal(getSnapshot().queued, true)
  t.mock.timers.tick(15_000)
  assert.equal(requests.length, 2)
  update(choose('globe'))
  update(choose('languages'), 'progress')
  requests[1].respond(Response.json({ version: 'v2' }))
  await setImmediate()
  assert.equal(requests.length, 3)
  assert.equal(requests[2].body!.version, 'v2')
  assert.equal(requests[2].body!.library.activeId, 'languages')
})

test('a hidden-page flush during a write waits for its version and stops on conflict', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { update, retry, requests, getSnapshot } = setup(t)
  update(choose('languages'))
  update(choose('orbit'), 'progress')
  await retry()
  assert.equal(requests.length, 1)
  requests[0].respond(Response.json({ version: 'v1' }))
  await setImmediate()
  assert.equal(requests[1].body!.version, 'v1')
  update(choose('globe'), 'progress')
  requests[1].respond(new Response(null, { status: 409 }))
  await setImmediate()
  t.mock.timers.tick(100_000)
  assert.equal(getSnapshot().problem, 'conflict')
  assert.equal(getSnapshot().dirty, true)
  assert.equal(getSnapshot().queued, false)
  assert.equal(requests.length, 2)
})

test('unsubscribe cancels scheduled writes and expiry preserves the pending snapshot', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { refresh, update, requests, expired, unsubscribe, subscribe, getSnapshot } = setup(t)
  update(choose('languages'), 'progress')
  unsubscribe()
  t.mock.timers.tick(100_000)
  assert.equal(requests.length, 0)
  subscribe(() => {})
  const pending = refresh()
  requests[0].respond(new Response(null, { status: 401 }))
  await pending
  t.mock.timers.tick(100_000)
  assert.equal(expired.mock.callCount(), 1)
  assert.equal(getSnapshot().queued, false)
  assert.equal(expired.mock.calls[0].arguments[0].library.activeId, 'languages')
  assert.equal(requests.length, 1)
})
