import { parseCardLine } from './cardLists.ts'
import type { Card } from './model'

export type Format = 'choice' | 'written' | 'mixed'

export type Question = {
  prompt: string
  answer: string
  accepted: ReadonlySet<string>
  // Normalized list answers mapped to the same text without markers.
  marked: ReadonlyMap<string, string>
  choices: string[]
}

function normalized(text: string) {
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/[‘’]/gu, "'").toLowerCase()
}

// Only remove markers at the start of a line. Preserve numbers inside items,
// spaced negative values and standalone dates that resemble a numbered item.
function answerKey(text: string) {
  const lines = text.trim().split(/\r\n?|\n/)
  return normalized(lines.map(line => {
    const item = parseCardLine(line)
    if (!item?.text.trim() || /^\s*-\s+\d/.test(line)) return line
    if (item.kind === 'number' && lines.length === 1) {
      const date = /^(?:\d{1,2}\.\s*\d{2,4}|\p{L}+\.?\s+\d{4})\b/u.test(item.text)
      if (item.number !== 1 || date) return line
    }
    return item.text
  }).join(' '))
}

export function isCorrect(question: Question, response: string) {
  const literal = normalized(response)
  if (!literal) return false
  if (question.accepted.has(literal) || question.marked.has(literal)) return true
  // Allow partially marked lists, but never remove prefixes for plain answers.
  if (!question.marked.size) return false
  const key = answerKey(response)
  for (const list of question.marked.values()) if (list === key) return true
  return false
}

export function shuffled<T>(items: T[]) {
  const copy = [...items]
  for (let end = copy.length - 1; end > 0; end--) {
    const index = Math.floor(Math.random() * (end + 1))
    const last = copy[end]
    copy[end] = copy[index]
    copy[index] = last
  }
  return copy
}

// Several cards may share a prompt, especially when studying backs first.
// Accept every matching answer and never use one as a distractor.
export function buildPool(cards: Card[], reverse: boolean) {
  const byPrompt = new Map<string, { accepted: Set<string>, marked: Map<string, string> }>()
  const uniqueAnswers = new Map<string, string>()
  const items = cards.map(card => {
    const prompt = reverse ? card.back : card.front
    const answer = reverse ? card.front : card.back
    const group = byPrompt.get(prompt) ?? { accepted: new Set<string>(), marked: new Map<string, string>() }
    const key = answerKey(answer)
    const literal = normalized(answer)
    group.accepted.add(key)
    if (literal !== key) group.marked.set(literal, key)
    byPrompt.set(prompt, group)
    uniqueAnswers.set(key, answer)
    return { prompt, answer, ...group, starred: card.starred }
  })
  return { items, answers: [...uniqueAnswers.values()] }
}

interface Options {
  count: number
  format: Format
  shuffle: boolean
  starredOnly: boolean
}

export function makeQuestions(pool: ReturnType<typeof buildPool>, options: Options): Question[] {
  const candidates = pool.items.filter(item => !options.starredOnly || item.starred)
  const order = options.shuffle ? shuffled(candidates) : candidates
  const answers = shuffled(pool.answers)
  return order.slice(0, options.count).map(({ prompt, answer, accepted, marked }, index) => {
    const choice = options.format === 'choice' || (options.format === 'mixed' && index % 2 === 0)
    if (!choice || accepted.size === answers.length) {
      return { prompt, answer, accepted, marked, choices: [] }
    }
    const choices = [answer]
    const start = Math.floor(Math.random() * answers.length)
    for (let i = 0; i < answers.length && choices.length < 4; i++) {
      const other = answers[(start + i) % answers.length]
      const literal = normalized(other)
      if (!accepted.has(literal) && !marked.has(literal) && !accepted.has(answerKey(other))) choices.push(other)
    }
    return { prompt, answer, accepted, marked, choices: choices.length > 1 ? shuffled(choices) : [] }
  })
}
