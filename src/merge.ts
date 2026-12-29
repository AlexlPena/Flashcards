import { starterLibrary, type Card, type Deck, type Library, type Result } from './model.ts'

// A second import must find the same copy. Reserve the other browser IDs too,
// so a generated suffix cannot take the ID of an item still to be imported.
function targetId<T>(id: string, existing: Map<string, T>, reserved: Set<string>, matches: (value: T) => boolean) {
  for (let n = 0; ; n++) {
    const key = n ? id + '-import-' + n : id
    if (n && reserved.has(key)) continue
    const value = existing.get(key)
    if (!value || matches(value)) return key
  }
}

function sameDeck(a: Deck, b?: Deck) {
  return a.title === b?.title && a.theme === b.theme
}

function sameCard(a: Card, b?: Card) {
  return a.front === b?.front && a.back === b.back
}

function sameResult(a: Result, b: Result) {
  return a.deckId === b.deckId && a.deckTitle === b.deckTitle && a.at === b.at
    && a.mode === b.mode && a.correct === b.correct && a.total === b.total
}

export function mergeLibraries(cloud: Library, browser: Library): Library {
  const starter = starterLibrary()
  // On first use, respect deletions and the active deck from the old app.
  if (JSON.stringify(cloud) === JSON.stringify(starter)) return structuredClone(browser)

  const merged = structuredClone(cloud)
  const decks = new Map(merged.decks.map(d => [d.id, d]))
  const cards = new Map(merged.decks.flatMap(deck => deck.cards.map(card => [card.id, { deck, card }] as const)))
  const deckIds = new Set(browser.decks.map(d => d.id))
  const cardIds = new Set(browser.decks.flatMap(d => d.cards.map(c => c.id)))
  const imported = new Map<string, string>()

  for (const source of browser.decks) {
    // If just one side customized a starter, use that edit. Preserve both
    // copies when two devices made different edits to the same item.
    const seed = starter.decks.find(d => d.id === source.id)
    const id = targetId(source.id, decks, deckIds, d => sameDeck(d, source) ||
      (d.id === source.id && (sameDeck(d, seed) || sameDeck(source, seed))))
    let deck = decks.get(id)
    if (!deck) {
      deck = { ...source, id, cards: [] }
      decks.set(id, deck)
      merged.decks.push(deck)
    } else if (id === source.id && sameDeck(deck, seed)) {
      deck.title = source.title
      deck.theme = source.theme
    }
    imported.set(source.id, id)
    if (!merged.activeId && source.id === browser.activeId) merged.activeId = id

    for (const item of source.cards) {
      const original = seed?.cards.find(c => c.id === item.id)
      const key = targetId(item.id, cards, cardIds, entry => entry.deck === deck &&
        (sameCard(entry.card, item) || (entry.card.id === item.id &&
          (sameCard(entry.card, original) || sameCard(item, original)))))
      let card = cards.get(key)?.card
      if (!card) {
        card = { ...item, id: key }
        cards.set(key, { deck, card })
        deck.cards.push(card)
      } else {
        if (key === item.id && sameCard(card, original)) {
          card.front = item.front
          card.back = item.back
        }
        card.starred ||= item.starred
      }
      const at = browser.seen[item.id]
      if (at !== undefined) merged.seen[key] = Math.max(merged.seen[key] ?? 0, at)
      if (browser.positions[source.id] === item.id) merged.positions[id] ??= key
    }
  }

  const results = new Map(merged.results.map(r => [r.id, r]))
  const resultIds = new Set(browser.results.map(r => r.id))
  for (const source of browser.results) {
    // A score earned before the deck diverged belongs to both histories.
    const shared = results.get(source.id)
    if (shared && sameResult(shared, source)) continue
    const result = { ...source, deckId: imported.get(source.deckId) ?? source.deckId }
    const id = targetId(source.id, results, resultIds, r => sameResult(r, result))
    results.set(id, { ...result, id })
  }
  if (results.size !== merged.results.length) {
    merged.results = [...results.values()].sort((a, b) => b.at - a.at)
  }
  return merged
}
