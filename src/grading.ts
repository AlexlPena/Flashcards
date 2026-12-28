import type { Card } from './model'

export type Format = 'choice' | 'written' | 'mixed'

export type Question = {
  prompt: string
  answer: string
  accepted: ReadonlySet<string>
  choices: string[]
}

function normalized(text: string) {
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/[‘’]/gu, "'").toLowerCase()
}

export function isCorrect(question: Question, response: string) {
  return !!response.trim() && question.accepted.has(normalized(response))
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
  const byPrompt = new Map<string, Set<string>>()
  const uniqueAnswers = new Map<string, string>()
  const items = cards.map(card => {
    const prompt = reverse ? card.back : card.front
    const answer = reverse ? card.front : card.back
    const accepted = byPrompt.get(prompt) ?? new Set<string>()
    accepted.add(normalized(answer))
    byPrompt.set(prompt, accepted)
    uniqueAnswers.set(normalized(answer), answer)
    return { prompt, answer, accepted, starred: card.starred }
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
  return order.slice(0, options.count).map(({ prompt, answer, accepted }, index) => {
    const choice = options.format === 'choice' || (options.format === 'mixed' && index % 2 === 0)
    if (!choice || accepted.size === answers.length) {
      return { prompt, answer, accepted, choices: [] }
    }
    const choices = [answer]
    const start = Math.floor(Math.random() * answers.length)
    for (let i = 0; i < answers.length && choices.length < 4; i++) {
      const other = answers[(start + i) % answers.length]
      if (!accepted.has(normalized(other))) choices.push(other)
    }
    return { prompt, answer, accepted, choices: shuffled(choices) }
  })
}
