import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPool, isCorrect, makeQuestions } from '../src/grading.ts'

const cards = [
  { id: 'a', front: 'Coffee', back: 'Café', starred: true },
  { id: 'b', front: 'Tea', back: 'Té', starred: false },
  { id: 'c', front: 'Ice cream', back: 'Helado', starred: true },
  { id: 'd', front: 'Cake', back: 'Pastel', starred: false },
  { id: 'e', front: 'Bread', back: 'Pan', starred: false },
]
const settings = { count: 10, format: 'choice', shuffle: false, starredOnly: false } as const

test('written answers ignore case, spacing, and unicode composition but respect accents', () => {
  const [question] = makeQuestions(buildPool(cards, false), { ...settings, format: 'written' })
  assert.deepEqual(question.choices, [])
  assert.ok(isCorrect(question, '   CAFE\u0301 '))
  assert.ok(!isCorrect(question, 'cafe'))
  assert.ok(!isCorrect(question, '  '))
  const [contraction] = makeQuestions(buildPool([{ ...cards[0], back: 'I’m hungry' }], false), settings)
  assert.ok(isCorrect(contraction, "I'm hungry"))
})

test('starred questions support reverse direction and the full deck supplies distractors', () => {
  const questions = makeQuestions(buildPool(cards, true), { ...settings, starredOnly: true })
  assert.deepEqual(questions.map(q => q.prompt), ['Café', 'Helado'])
  assert.equal(questions[0].choices.length, 4)
  assert.ok(isCorrect(questions[1], 'ice  cream'))
})

test('mixed mode alternates formats and respects requested count', () => {
  const questions = makeQuestions(buildPool(cards, false), { ...settings, format: 'mixed', count: 3 })
  assert.deepEqual(questions.map(q => q.choices.length), [4, 0, 4])
})

test('shuffled questions include each card once and never mutate cards', () => {
  const original = structuredClone(cards)
  const questions = makeQuestions(buildPool(cards, false), { ...settings, shuffle: true })
  assert.deepEqual(cards, original)
  assert.deepEqual(questions.map(q => q.prompt).sort(), cards.map(c => c.front).sort())
  for (const q of questions) {
    assert.equal(new Set(q.choices).size, 4)
    assert.deepEqual(q.choices.filter(answer => isCorrect(q, answer)), [q.answer])
  }
})

test('repeated prompts accept all valid answers but display only one valid choice', () => {
  const pool = buildPool([
    ...cards, { ...cards[0], id: 'extra', back: 'Cafecito' },
    { ...cards[1], id: 'duplicate', back: 'TÉ' },
  ], false)
  const [q] = makeQuestions(pool, settings)
  assert.ok(isCorrect(q, 'cafecito'))
  assert.deepEqual(q.choices.filter(answer => isCorrect(q, answer)), ['Café'])
  assert.equal(new Set(q.choices.map(s => s.toLowerCase())).size, q.choices.length)
})

test('a single possible answer falls back to written, and an empty deck has no questions', () => {
  assert.deepEqual(makeQuestions(buildPool([cards[0]], false), settings)[0].choices, [])
  assert.deepEqual(makeQuestions(buildPool([], true), settings), [])
  assert.deepEqual(makeQuestions(buildPool([cards[1]], true), { ...settings, starredOnly: true }), [])
})

test('written list answers accept omitted markers but keep ordered content and accents', () => {
  const back = 'Steps:\n1. Café\n  • Pick   beans\n  - Grind\n2. Brew'
  const [q] = makeQuestions(buildPool([{ ...cards[0], back }], false), { ...settings, format: 'written' })
  for (const response of [back, ' Steps:   CAFÉ  PICK beans Grind Brew ', 'Steps:\r\nCafé\r\nPick beans\r\nGrind\r\nBrew',
    'Steps:\n• Café\nPick beans\nGrind\n• Brew', 'Steps: 1. Café • Pick beans - Grind 2. Brew']) {
    assert.ok(isCorrect(q, response), response)
  }
  for (const response of ['Steps: Cafe Pick beans Grind Brew', 'Steps: Café Grind Pick beans Brew',
    'Café Pick beans Grind Brew', 'Steps: Café Pick beans Brew', 'Steps: Café Pick beans Grind Brew Extra']) {
    assert.ok(!isCorrect(q, response), response)
  }
})

test('plain text, dates and negative values keep significant punctuation and numbers', () => {
  for (const [answer, wrong] of [
    ['Paris', '42. Paris'], ['Paris', '1. Paris'], ['Paris', '• Paris'],
    ['42. Paris', 'Paris'], ['2024. Paris', 'Paris'], ['1. 2. 2024', '2. 2024'],
    ['1. January 2024', 'January 2024'], ['-42', '42'], ['- 42', '42'], ['3.14', '14'],
  ]) {
    const [q] = makeQuestions(buildPool([{ ...cards[0], back: answer }], false), settings)
    assert.ok(isCorrect(q, answer))
    assert.ok(!isCorrect(q, wrong), answer + ' should reject ' + wrong)
  }
})

test('reverse questions accept list formatting changes and preserve numbers inside each item', () => {
  const front = '1. -42\n2. 3.14\n3. 2024. Paris'
  const [q] = makeQuestions(buildPool([{ ...cards[0], front }], true), settings)
  assert.ok(isCorrect(q, '-42 3.14 2024. Paris'))
  assert.ok(!isCorrect(q, '42 3.14 2024. Paris'))
  assert.ok(!isCorrect(q, '-42 3.14 Paris'))
})

test('choice distractors exclude equivalent lists, normalized plain answers and shared answers', () => {
  const items = ['• A\n• B', '1. A\n2. B', 'a  b', 'Paris', 'Rome', 'London'].map((back, i) =>
    ({ ...cards[0], id: String(i), front: i === 3 ? '0' : String(i), back }))
  const questions = makeQuestions(buildPool(items, false), settings)
  for (const q of questions) {
    assert.ok(q.choices.length >= 2)
    assert.deepEqual(q.choices.filter(text => isCorrect(q, text)), [q.answer])
  }
  assert.equal(questions[0].choices.length, 3)
  assert.ok(isCorrect(questions[0], 'Paris'))
  assert.ok(!isCorrect(questions[0], '1. Paris'))
  for (const q of makeQuestions(buildPool(items.slice(0, 3), false), settings)) assert.deepEqual(q.choices, [])
})
