import { parseBackup, uid, type Deck } from './model.ts'

const format = 'flashcards.deck.v1'

export function serializeDeck({ id, title, theme, cards }: Deck): string {
  const deck = {
    id, title, theme,
    cards: cards.map(({ id, front, back, starred }) => ({ id, front, back, starred })),
  }
  return JSON.stringify({ format, deck }, null, 2)
}

export function readDeck(text: string): Deck {
  let deck: Deck
  try {
    const file = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (file?.format !== format) throw new Error()
    // Reuse backup validation before assigning new IDs to the imported copy.
    const library = parseBackup(JSON.stringify({
      decks: [file.deck], activeId: file.deck.id, results: [], seen: {}, positions: {},
    }))
    deck = library.decks[0]
  } catch {
    throw new Error('Choose a valid .flashcards.json deck file downloaded from Flashcards.')
  }
  return { ...deck, id: uid(), cards: deck.cards.map(card => ({ ...card, id: uid() })) }
}

export function downloadDeck(deck: Deck) {
  const slug = deck.title.normalize().replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
  // Limit the filename even for multibyte titles and avoid Windows device names.
  const name = Array.from(slug).slice(0, 56).join('').replace(/^-|-$/g, '')
    .replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i, 'deck-$1')
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([serializeDeck(deck)], { type: 'application/json' }))
  link.download = (name || 'deck') + '.flashcards.json'
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
}
