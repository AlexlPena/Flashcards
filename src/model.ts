export type Card = {
  id: string
  front: string
  back: string
  starred: boolean
}

export type Deck = {
  id: string
  title: string
  theme: string
  cards: Card[]
}

export type Result = {
  id: string
  deckId: string
  deckTitle: string
  mode: 'quiz' | 'test'
  total: number
  correct: number
  at: number
}

export type Library = {
  decks: Deck[]
  activeId: string
  results: Result[]
  seen: Record<string, number>
  positions: Record<string, string>
}

export const STORAGE_KEY = 'flashcards.library.v1'
const themes = new Set(['globe', 'languages', 'orbit', 'book', 'leaf', 'brain', 'math', 'music', 'code', 'art'])

export function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID()
  // Browsers can withhold randomUUID on a local-network HTTP preview.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
}

function starterDeck(title: string, theme: string, pairs: string[][]): Deck {
  return {
    id: theme,
    title,
    theme,
    cards: pairs.map(([front, back], index) => ({ id: `${theme}-${index}`, front, back, starred: false })),
  }
}

export function starterLibrary(): Library {
  const capitals = [
    ['Japan', 'Tokyo'], ['France', 'Paris'], ['Canada', 'Ottawa'], ['Brazil', 'Brasília'],
    ['Italy', 'Rome'], ['Australia', 'Canberra'], ['Kenya', 'Nairobi'], ['Spain', 'Madrid'],
    ['India', 'New Delhi'], ['Argentina', 'Buenos Aires'], ['Sweden', 'Stockholm'], ['Egypt', 'Cairo'],
    ['Greece', 'Athens'], ['South Korea', 'Seoul'], ['Thailand', 'Bangkok'], ['Portugal', 'Lisbon'],
    ['Mexico', 'Mexico City'], ['New Zealand', 'Wellington'], ['Ireland', 'Dublin'], ['Germany', 'Berlin'],
    ['Peru', 'Lima'], ['Norway', 'Oslo'], ['Vietnam', 'Hanoi'], ['Morocco', 'Rabat'],
  ]
  const decks = [
    starterDeck('World Capitals', 'globe', capitals.map(([country, city]) => [`What is the capital of ${country}?`, city])),
    starterDeck('Spanish Essentials', 'languages', [
      ['Hola', 'Hello'], ['Buenos días', 'Good morning'], ['Buenas noches', 'Good night'],
      ['Por favor', 'Please'], ['Gracias', 'Thank you'], ['De nada', "You're welcome"],
      ['¿Cómo estás?', 'How are you?'], ['Hasta mañana', 'See you tomorrow'],
      ['¿Cuánto cuesta?', 'How much does it cost?'], ['Tengo hambre', "I'm hungry"],
      ['Tengo sed', "I'm thirsty"], ['Necesito ayuda', 'I need help'], ['Lo siento', "I'm sorry"],
      ['No entiendo', "I don't understand"], ['¿Qué hora es?', 'What time is it?'], ['Adiós', 'Goodbye'],
    ]),
    starterDeck('The Solar System', 'orbit', [
      ['Which planet is closest to the Sun?', 'Mercury'],
      ['Which planet is the hottest?', 'Venus'],
      ['Which planet is third from the Sun?', 'Earth'],
      ['Which planet is called the Red Planet?', 'Mars'],
      ['What is the largest planet in the solar system?', 'Jupiter'],
      ['Which planet is famous for its bright, wide rings?', 'Saturn'],
      ['Which planet rotates almost on its side?', 'Uranus'],
      ['Which planet is farthest from the Sun?', 'Neptune'],
      ['What is Earth’s only natural satellite?', 'The Moon'],
      ['What is the name of Saturn’s largest moon?', 'Titan'],
      ['What is the largest object in the asteroid belt?', 'Ceres'],
      ['Which dwarf planet was once considered the ninth planet?', 'Pluto'],
    ]),
  ]
  return { decks, activeId: decks[0].id, results: [], seen: {}, positions: {} }
}

export function loadLibrary(): Library {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === null ? starterLibrary() : parseBackup(saved)
}

export function saveLibrary(library: Library): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(library))
}

function check(condition: unknown, field: string): asserts condition {
  if (!condition) throw new Error(`Invalid ${field}. Choose a Flashcards backup file.`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function isId(value: unknown): value is string {
  return isText(value) && /^[a-zA-Z0-9_-]+$/.test(value) && !(value in Object.prototype)
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15
}

// Rebuild only the known fields. A failed import must never mutate the current library.
export function parseBackup(text: string): Library {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('This file is not valid JSON. Choose a Flashcards backup file.')
  }
  check(isRecord(data) && Array.isArray(data.decks) && Array.isArray(data.results)
    && isRecord(data.seen) && isRecord(data.positions), 'library')

  const deckIds = new Set<string>()
  const cardOwners = new Map<string, string>()
  const decks = data.decks.map((deck: unknown): Deck => {
    check(isRecord(deck) && isId(deck.id) && !deckIds.has(deck.id) && isText(deck.title)
      && isText(deck.theme) && themes.has(deck.theme) && Array.isArray(deck.cards), 'deck')
    const { id, title, theme } = deck
    deckIds.add(id)
    const cards = deck.cards.map((card: unknown): Card => {
      check(isRecord(card) && isId(card.id) && !cardOwners.has(card.id) && isText(card.front)
        && isText(card.back) && typeof card.starred === 'boolean', 'card')
      cardOwners.set(card.id, id)
      return { id: card.id, front: card.front, back: card.back, starred: card.starred }
    })
    return { id, title, theme, cards }
  })
  check(typeof data.activeId === 'string' && (decks.length ? deckIds.has(data.activeId) : data.activeId === ''), 'active deck')

  const resultIds = new Set<string>()
  const results = data.results.map((result: unknown): Result => {
    check(isRecord(result) && isId(result.id) && !resultIds.has(result.id)
      && isId(result.deckId) && isText(result.deckTitle) && (result.mode === 'quiz' || result.mode === 'test')
      && typeof result.total === 'number' && Number.isSafeInteger(result.total) && result.total > 0
      && typeof result.correct === 'number' && Number.isSafeInteger(result.correct)
      && result.correct >= 0 && result.correct <= result.total && isTimestamp(result.at), 'study result')
    resultIds.add(result.id)
    const { id, deckId, deckTitle, mode, total, correct, at } = result
    return { id, deckId, deckTitle, mode, total, correct, at }
  })

  // Ignore old bookmarks and review times for cards that have since been deleted.
  const seen: Library['seen'] = {}
  for (const [id, at] of Object.entries(data.seen)) {
    check(isId(id) && isTimestamp(at), 'review time')
    if (cardOwners.has(id)) seen[id] = at
  }
  const positions: Library['positions'] = {}
  for (const [id, card] of Object.entries(data.positions)) {
    check(isId(id) && isId(card), 'card position')
    if (cardOwners.get(card) === id) positions[id] = card
  }
  return { decks, activeId: data.activeId, results, seen, positions }
}

// Prefer a tab between columns, even when pasted spreadsheet cells contain commas.
function separator(text: string) {
  let quoted = false
  let fieldStart = true
  for (const char of text) {
    if (char === '"' && (quoted || fieldStart)) quoted = !quoted
    if (!quoted && char === '\t') return '\t'
    if (!quoted && char === '\n') break
    if (char !== ' ') fieldStart = char === ',' || char === '"'
  }
  return ','
}

export function parseCards(text: string): Card[] {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const delimiter = separator(input.replace(/^(?: *\n)+/, ''))
  const cards: Card[] = []
  let firstRow = true
  let row: string[] = []
  let field = ''
  let quoted = false
  let closed = false
  let start = 1
  let line = 1

  for (let i = 0; i <= input.length; i++) {
    const char = input[i] ?? '\n'
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') {
        quoted = false
        closed = true
      } else {
        if (char === '\n') line++
        field += char
      }
    } else if (char === delimiter || char === '\n') {
      row.push(field.trim())
      field = ''
      closed = false
      if (char === delimiter) continue

      const [front, back] = row
      const blank = row.length === 1 && !front
      const header = firstRow && row.length === 2 && front.toLowerCase() === 'front' && back.toLowerCase() === 'back'
      if (!blank) firstRow = false
      if (!blank && !header) {
        if (row.length !== 2 || !front || !back) {
          throw new Error(`Line ${start} needs a front and a back separated by a tab or comma. Quote fields containing commas.`)
        }
        cards.push({ id: uid(), front, back, starred: false })
      }
      row = []
      start = ++line
    } else if (closed) {
      if (char !== ' ') throw new Error(`Unexpected text after a closing quote on line ${line}.`)
    } else if (char === '"' && !field.trim()) {
      field = ''
      quoted = true
    } else {
      field += char
    }
  }
  if (quoted) throw new Error(`Close the quoted field starting on line ${start}.`)
  if (!cards.length) throw new Error('Add at least one row with a front and a back.')
  return cards
}
