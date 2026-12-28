import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STORAGE_KEY, loadLibrary, parseBackup, parseCards, saveLibrary, starterLibrary, uid,
  type Library, type Result,
} from '../src/model.ts'

function withScores(): Library {
  const library = starterLibrary()
  const deck = library.decks[0]
  const card = deck.cards[1]
  card.starred = true
  library.positions[deck.id] = card.id
  library.seen[card.id] = Date.now()
  library.results.push({
    id: uid(), deckId: deck.id, deckTitle: deck.title,
    mode: 'quiz', total: 3, correct: 2, at: Date.now(),
  })
  return library
}

test('starter decks contain unique cards, no score history, and fresh state on each call', () => {
  const library = starterLibrary()
  assert.deepEqual(library.decks.map(deck => deck.cards.length), [24, 16, 12])
  const cards = library.decks.flatMap(deck => deck.cards)
  assert.equal(new Set(cards.map(card => card.id)).size, cards.length)
  assert.equal(cards[0].front, 'What is the capital of Japan?')
  assert.equal(cards[0].back, 'Tokyo')
  assert.equal(library.activeId, library.decks[0].id)
  assert.deepEqual(library.results, [])
  assert.deepEqual(library.seen, {})
  cards[0].starred = true
  assert.equal(starterLibrary().decks[0].cards[0].starred, false)
})

test('storage seeds only when missing, round trips scores, and surfaces read and write errors', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const storage = new Map<string, string>()
  const fake = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true })
  assert.deepEqual(loadLibrary(), starterLibrary())
  const library = withScores()
  saveLibrary(library)
  assert.deepEqual(loadLibrary(), library)
  storage.set(STORAGE_KEY, '')
  assert.throws(loadLibrary, /JSON/)
  assert.equal(storage.get(STORAGE_KEY), '')
  fake.setItem = () => { throw new Error('Quota exceeded') }
  assert.throws(() => saveLibrary(library), /Quota/)
})

test('backups allow deleted decks and remove obsolete bookmarks without losing scores', () => {
  const library = withScores()
  library.positions[library.decks[1].id] = library.decks[0].cards[0].id
  assert.deepEqual(parseBackup(JSON.stringify(library)).positions, {
    [library.decks[0].id]: library.decks[0].cards[1].id,
  })
  library.decks = []
  library.activeId = ''
  assert.deepEqual(parseBackup(JSON.stringify(library)), { ...library, positions: {}, seen: {} })
})

test('backups reject malformed records, duplicate IDs, bad scores and invalid timestamps', () => {
  const lib = withScores()
  const deck = lib.decks[0]
  const score = lib.results[0]
  const badScore = (fields: Partial<Result>) => ({ results: [{ ...score, ...fields }] })
  for (const data of [
    { decks: null }, { decks: [deck, deck] }, { activeId: 'missing' },
    { decks: [{ ...deck, cards: [deck.cards[0], deck.cards[0]] }] },
    { decks: [{ ...deck, cards: [{ ...deck.cards[0], back: '   ' }] }] },
    { decks: [{ ...deck, theme: 'invalid' }] }, { seen: { constructor: 1 } },
    { positions: [] }, badScore({ correct: -1 }), badScore({ correct: 4 }),
    badScore({ total: 2.5 }), badScore({ at: 9e15 }), { results: [score, score] },
  ]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...lib, ...data })), /Invalid/)
  }
  assert.throws(() => parseBackup('{'), /JSON/)
})

test('tab-separated cards preserve commas, ignore blank lines and trim whitespace', () => {
  const cards = parseCards('\uFEFF\r\n Front\tBACK\r\nUno, dos\tOne, two\r\n\r\nBlue\t Azul ')
  assert.deepEqual(cards.map(({ front, back }) => [front, back]), [['Uno, dos', 'One, two'], ['Blue', 'Azul']])
  assert.equal(cards[0].starred, false)
  assert.notEqual(cards[0].id, cards[1].id)
  assert.equal(parseCards('12"\tOne foot')[0].front, '12"')
})

test('CSV supports quoted delimiters, doubled quotes and multiline answers', () => {
  const cards = parseCards('front,back\n"Hello, ""friend""","first\r\nsecond"\r\nQuestion,Answer\r\n')
  assert.equal(cards[0].front, 'Hello, "friend"')
  assert.equal(cards[0].back, 'first\nsecond')
  assert.equal(cards[1].back, 'Answer')
  assert.equal(cards.length, 2)
  assert.equal(parseCards('"left\tright",back')[0].front, 'left\tright')
})

test('malformed files report a useful error instead of returning partial imports', () => {
  assert.throws(() => parseCards('front,back\n'), /at least one/)
  assert.throws(() => parseCards('one,two\nthree'), /Line 2/)
  assert.throws(() => parseCards('one,two,three'), /Line 1/)
  assert.throws(() => parseCards('\tback'), /Line 1/)
  assert.throws(() => parseCards('first\t'), /Line 1/)
  assert.throws(() => parseCards('"unclosed,back'), /line 1/)
  assert.throws(() => parseCards('"front"junk,back'), /line 1/)
  assert.throws(() => parseCards('"line\nbreak",back\n,empty'), /Line 3/)
  assert.throws(() => parseCards('\nfront,back\n,empty'), /Line 3/)
})
