import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeLibraries } from '../src/merge.ts'
import { parseBackup, starterLibrary, type Library, type Result } from '../src/model.ts'

const score: Result = {
  id: 's1', deckId: 'globe', deckTitle: 'World Capitals', mode: 'quiz', total: 5, correct: 3, at: 10,
}

function merge(cloud: Library, browser: Library) {
  const before = structuredClone([cloud, browser])
  const merged = mergeLibraries(cloud, browser)
  assert.deepEqual([cloud, browser], before)
  assert.deepEqual(parseBackup(JSON.stringify(merged)), merged)
  assert.deepEqual(mergeLibraries(merged, browser), merged)
  return merged
}

test('importing into an untouched account keeps browser deletions, history and bookmarks', () => {
  const browser = starterLibrary()
  browser.decks.shift()
  browser.activeId = 'orbit'
  browser.positions.orbit = 'orbit-2'
  browser.results.push(score)
  assert.deepEqual(merge(starterLibrary(), browser), browser)
})

test('matching cards combine stars and latest reviews without duplicating starters or changing cloud bookmarks', () => {
  const cloud = starterLibrary()
  const browser = starterLibrary()
  cloud.activeId = 'languages'
  cloud.decks[0].cards[0].starred = true
  cloud.decks[0].cards[2].back = 'Ottawa, Ontario'
  cloud.positions.globe = 'globe-4'
  cloud.seen = { 'globe-0': 4, 'globe-1': 9 }
  cloud.results.push(score)
  browser.decks[0].cards[1].starred = true
  browser.decks[0].cards[3].back = 'Brasília, Brazil'
  browser.decks[1].title = 'Spanish'
  browser.positions = { globe: 'globe-3', languages: 'languages-2' }
  browser.seen = { 'globe-0': 5, 'globe-1': 7, 'globe-2': 0 }
  browser.results.push({ ...score, id: 's2', at: 12 }, score)
  const merged = merge(cloud, browser)
  assert.equal(merged.activeId, 'languages')
  assert.deepEqual(merged.decks.map(d => d.cards.length), [24, 16, 12])
  assert.equal(merged.decks[1].title, 'Spanish')
  const cards = merged.decks[0].cards
  assert.ok(cards[0].starred && cards[1].starred)
  assert.equal(cards[2].back, 'Ottawa, Ontario')
  assert.equal(cards[3].back, 'Brasília, Brazil')
  assert.deepEqual(merged.positions, { globe: 'globe-4', languages: 'languages-2' })
  assert.deepEqual(merged.seen, { 'globe-0': 5, 'globe-1': 9, 'globe-2': 0 })
  assert.deepEqual(merged.results.map(r => r.id), ['s2', 's1'])
})

test('divergent cards, colliding IDs and changed scores keep both versions and remap progress', () => {
  const cloud = starterLibrary()
  const browser = starterLibrary()
  cloud.decks[0].cards[0].back = 'Cloud answer'
  cloud.results.push(score)
  browser.decks[0].cards[0].back = 'Browser answer'
  browser.decks[0].cards.push({ id: 'globe-0-import-1', front: 'Q', back: 'A', starred: false })
  browser.positions.globe = 'globe-0'
  browser.seen['globe-0'] = 21
  browser.results.push({ ...score, mode: 'test' })
  const merged = merge(cloud, browser)
  const cards = merged.decks[0].cards
  assert.equal(cards.length, 26)
  assert.equal(cards[0].back, 'Cloud answer')
  assert.equal(cards.find(c => c.id === merged.positions.globe)?.back, 'Browser answer')
  assert.deepEqual(merged.seen, { [merged.positions.globe]: 21 })
  assert.deepEqual(merged.results.map(r => r.mode), ['quiz', 'test'])
})

test('conflicting deck edits keep the imported cards, review times and scores together', () => {
  const cloud = starterLibrary()
  const browser = starterLibrary()
  cloud.decks[0].title = 'Cloud deck'
  browser.decks[0].title = 'Personal deck'
  browser.positions.globe = 'globe-2'
  browser.seen['globe-2'] = 73
  cloud.results.push(score)
  browser.results.push({ ...score, id: 'new', at: 14, deckTitle: 'Personal deck' }, score)
  const merged = merge(cloud, browser)
  const added = merged.decks[3]
  assert.equal(merged.decks[0].title, 'Cloud deck')
  assert.equal(added.title, 'Personal deck')
  assert.equal(merged.positions[added.id], added.cards[2].id)
  assert.equal(merged.seen[added.cards[2].id], 73)
  assert.equal(merged.results[0].deckId, added.id)
  assert.deepEqual(merged.results.slice(1), [score])
})

test('empty cloud libraries accept custom decks and keep results for deleted decks', () => {
  const cloud = { decks: [], activeId: '', seen: {}, positions: {}, results: [score] }
  const browser = starterLibrary()
  browser.decks.push({ id: 'custom', title: 'Custom', theme: 'book', cards: [] })
  browser.activeId = 'custom'
  const merged = merge(cloud, browser)
  assert.equal(merged.activeId, 'custom')
  assert.deepEqual(merged.decks, browser.decks)
  assert.deepEqual(merged.results, [score])
})
