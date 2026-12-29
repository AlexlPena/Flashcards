import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import test from 'node:test'
import { downloadDeck, readDeck, serializeDeck } from '../src/deckFile.ts'
import { parseBackup, starterLibrary } from '../src/model.ts'

test('each deck import preserves text, order, stars and theme and gets independent IDs', () => {
  const library = starterLibrary()
  const deck = library.decks[1]
  deck.title = 'Français / Español'
  deck.cards[0].starred = true
  deck.cards[1].back = 'Hello!\n"Good morning", again.'
  const text = serializeDeck(deck)
  assert.deepEqual(JSON.parse(text), { format: 'flashcards.deck.v1', deck })
  const first = readDeck('\uFEFF' + text)
  const second = readDeck(text)
  for (const copy of [first, second]) {
    assert.equal(copy.title, deck.title)
    assert.equal(copy.theme, deck.theme)
    assert.deepEqual(copy.cards.map(({ front, back, starred }) => [front, back, starred]),
      deck.cards.map(({ front, back, starred }) => [front, back, starred]))
  }
  library.decks.push(first, second)
  // Backup validation rejects duplicate deck or card IDs.
  assert.deepEqual(parseBackup(JSON.stringify(library)), library)
})

test('empty decks round trip and unrelated metadata is excluded', () => {
  const deck = { id: 'math-1', title: 'Math', theme: 'math', cards: [] }
  const withHistory = { ...deck, results: ['private'], seen: { question: 42 } }
  const text = serializeDeck(withHistory)
  assert.deepEqual(JSON.parse(text).deck, deck)
  const copy = readDeck(text)
  assert.deepEqual({ ...copy, id: deck.id }, deck)
})

test('invalid files, wrong versions, full backups and malformed decks are rejected', () => {
  const library = starterLibrary()
  const deck = library.decks[0]
  const card = deck.cards[0]
  const invalid = ['{', 'null', JSON.stringify(library), JSON.stringify(deck),
    JSON.stringify({ format: 'flashcards.deck.v2', deck }),
    JSON.stringify({ format: 'flashcards.deck.v1' })]
  for (const values of [
    { theme: 'bad' }, { id: 'constructor' }, { title: '' }, { cards: [card, card] },
    { cards: [{ ...card, starred: 1 }] }, { cards: [{ ...card, front: '  ' }] },
  ]) {
    invalid.push(JSON.stringify({ format: 'flashcards.deck.v1', deck: { ...deck, ...values } }))
  }
  for (const text of invalid) assert.throws(() => readDeck(text), /deck file/)
})

test('downloads one JSON file with a safe filename and releases its URL', async t => {
  let clicks = 0
  let release: () => void
  const link = { download: '', href: '', click() { clicks++ } }
  const document = { createElement(tag: string) { assert.equal(tag, 'a'); return link } }
  const window = { setTimeout(fn: () => void) { release = fn } }
  for (const [key, value] of Object.entries({ document, window })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else Reflect.deleteProperty(globalThis, key)
    })
  }

  for (const [title, stem] of [
    ['../../Français: Quiz?*', 'Français-Quiz'], ['***', 'deck'],
    ['CON', 'deck-CON'], ['猫'.repeat(300), '猫'.repeat(56)],
  ]) {
    const deck = { ...starterLibrary().decks[0], title }
    downloadDeck(deck)
    assert.equal(link.download, stem + '.flashcards.json')
    const blob = resolveObjectURL(link.href)
    assert.ok(blob)
    assert.equal(blob.type, 'application/json')
    assert.equal(await blob.text(), serializeDeck(deck))
    release!()
    assert.equal(resolveObjectURL(link.href), undefined)
  }
  assert.equal(clicks, 4)
})
