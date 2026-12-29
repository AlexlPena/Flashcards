import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft, Check, CircleCheck, CircleX, ListChecks, PenLine, RotateCcw,
  Shuffle, X,
} from 'lucide-react'
import { CardText } from './CardText'
import type { Card, Deck, Result } from './model'
import { uid } from './model'
import { buildPool, isCorrect, makeQuestions, shuffled } from './grading'
import type { Format, Question } from './grading'
import './assessment.css'

interface Props {
  mode: 'quiz' | 'test'
  deck: Deck
  onComplete: (result: Result) => void
  onExit: () => void
  onRunningChange?: (running: boolean) => void
}

const formats = [
  { value: 'choice', label: 'Multiple choice', Icon: ListChecks },
  { value: 'written', label: 'Written', Icon: PenLine },
  { value: 'mixed', label: 'Mixed', Icon: Shuffle },
] as const

function Setup({ mode, cards, start }: {
  mode: Props['mode']
  cards: Card[]
  start: (questions: Question[]) => void
}) {
  const quiz = mode === 'quiz'
  const [format, setFormat] = useState<Format>(quiz ? 'choice' : 'mixed')
  const [shuffle, setShuffle] = useState(true)
  const [reverse, setReverse] = useState(false)
  const [onlyStars, setOnlyStars] = useState(false)
  const [count, setCount] = useState(String(quiz ? Math.min(10, cards.length) : cards.length))
  const pool = useMemo(() => buildPool(cards, reverse), [cards, reverse])
  const stars = cards.filter(card => card.starred).length
  const starredOnly = onlyStars && stars > 0
  const maximum = starredOnly ? stars : cards.length
  const canChoose = pool.items.some(item => (!starredOnly || item.starred) && item.accepted.size < pool.answers.length)
  const selectedFormat = canChoose ? format : 'written'
  const size = Math.min(Number(count), maximum)

  if (!cards.length) {
    return <p>Add a card to this deck to start a {mode}.</p>
  }

  return (
    <form onSubmit={event => {
      event.preventDefault()
      start(makeQuestions(pool, { format: selectedFormat, shuffle, starredOnly, count: size }))
    }}>
      <h2>Set up your {mode}</h2>
      <p className="as-subtitle">
        {quiz ? 'See the correct answer after each question.' : 'Review your answers and score after you submit.'}
      </p>
      <fieldset className="as-formats">
        <legend>Question type</legend>
        <div className="as-format-grid">
          {formats.map(({ value, label, Icon }) => (
            <label key={value}>
              <input type="radio" name="format" value={value} checked={selectedFormat === value}
                disabled={!canChoose && value !== 'written'} onChange={() => setFormat(value)} />
              <Icon size={19} aria-hidden />{label}
            </label>
          ))}
        </div>
      </fieldset>
      {!canChoose && <p className="as-hint">Add cards with different answers to unlock multiple choice.</p>}
      <div className="as-count">
        <label htmlFor="as-count">Number of questions</label>
        <div>
          <input id="as-count" type="number" inputMode="numeric" min={1} max={maximum} required
            value={count === '' ? '' : size}
            onChange={event => setCount(event.target.value)} />
          <span>of {maximum}</span>
          <button type="button" className="as-link" onClick={() => setCount(String(maximum))}>All</button>
        </div>
      </div>
      <div className="as-options">
        <label><input type="checkbox" checked={shuffle} onChange={() => setShuffle(!shuffle)} />Shuffle questions</label>
        <label><input type="checkbox" checked={reverse} onChange={() => setReverse(!reverse)} />Show backs first</label>
        <label><input type="checkbox" checked={starredOnly} disabled={!stars}
          onChange={() => setOnlyStars(!starredOnly)} />Starred only ({stars})</label>
      </div>
      <div className="as-footer">
        <button type="submit" className="as-button as-primary">Start {mode}</button>
      </div>
    </form>
  )
}

type Attempt = {
  questions: Question[]
  answers: string[]
  index: number
  checked: boolean
  done: boolean
}

function Summary({ mode, attempt, retry, reset, onExit }: {
  mode: Props['mode']
  attempt: Attempt
  retry: (questions: Question[]) => void
  reset: () => void
  onExit: () => void
}) {
  const { questions, answers } = attempt
  const missed = questions.filter((q, i) => !isCorrect(q, answers[i]))
  const score = questions.length - missed.length

  return (
    <>
      <div className="as-summary" role="status">
        <strong>{Math.round(100 * score / questions.length)}%</strong>
        <div>
          <h2>{mode === 'quiz' ? 'Quiz' : 'Test'} complete</h2>
          <p>{score} of {questions.length} correct</p>
        </div>
      </div>
      <div className="as-actions">
        {missed.length > 0 && (
          <button className="as-button as-primary" onClick={() => retry(missed.map(q =>
            ({ ...q, choices: shuffled(q.choices) })
          ))}><RotateCcw size={16} aria-hidden />Retry missed ({missed.length})</button>
        )}
        <button className={missed.length ? 'as-button' : 'as-button as-primary'} onClick={reset}>New {mode}</button>
        <button className="as-link" onClick={onExit}>Back to flashcards</button>
      </div>
      <h3>Answer review</h3>
      <ol className="as-review">
        {questions.map((question, i) => {
          const correct = isCorrect(question, answers[i])
          return (
            <li key={i}>
              {correct ? <CircleCheck size={20} className="as-ok" aria-label="Correct" /> :
                <CircleX size={20} className="as-wrong" aria-label="Incorrect" />}
              <div>
                <strong><CardText text={question.prompt} /></strong>
                {!correct && <p className="as-wrong"><CardText text={answers[i].trim() || 'Skipped'} /></p>}
                <p className="as-ok"><CardText text={correct ? answers[i].trim() : question.answer} /></p>
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function Session({ mode, deck, onComplete, onExit, onRunningChange }: Props) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const quiz = mode === 'quiz'
  const running = !!attempt && !attempt.done

  useEffect(() => {
    if (!running) return
    onRunningChange?.(true)
    return () => onRunningChange?.(false)
  }, [running, onRunningChange])

  function start(questions: Question[]) {
    if (questions.length) setAttempt({
      questions, index: 0, checked: false, done: false, answers: questions.map(() => ''),
    })
  }

  if (!attempt) return <Setup mode={mode} cards={deck.cards} start={start} />
  if (attempt.done) return (
    <Summary mode={mode} attempt={attempt} retry={start} reset={() => setAttempt(null)} onExit={onExit} />
  )

  const { questions, answers, index, checked } = attempt
  const current = questions[index]
  const answer = answers[index]
  const choice = current.choices.length > 0
  const last = index === questions.length - 1
  const correct = isCorrect(current, answer)

  function respond(value: string, reveal = false) {
    if (!attempt || checked) return
    const next = [...answers]
    next[index] = value
    setAttempt({ ...attempt, answers: next, checked: reveal })
  }

  function advance() {
    if (!attempt || (!checked && !answer.trim())) return
    if (quiz && !checked) {
      respond(answer, true)
    } else if (!last) {
      setAttempt({ ...attempt, index: index + 1, checked: false })
    } else {
      setAttempt({ ...attempt, done: true })
      onComplete({
        id: uid(), at: Date.now(), deckId: deck.id, deckTitle: deck.title, mode,
        correct: questions.filter((q, i) => isCorrect(q, answers[i])).length, total: questions.length,
      })
    }
  }

  return (
    <form onSubmit={event => { event.preventDefault(); advance() }}>
      <div className="as-progress">
        <span>Question {index + 1} of {questions.length}</span>
        <span>{choice ? 'Multiple choice' : 'Written'}</span>
      </div>
      <div className="as-track"><div style={{ width: (index + 1) / questions.length * 100 + '%' }} /></div>
      <h2 className="as-prompt" id="as-prompt" aria-live="polite"><CardText text={current.prompt} /></h2>
      {choice ? (
        <div className="as-choices" role="group" aria-labelledby="as-prompt" key={index}>
          {current.choices.map((text, i) => {
            const selected = answer === text
            const right = checked && isCorrect(current, text)
            const wrong = checked && selected && !right
            return (
              <button key={text} type="button" disabled={checked} aria-pressed={selected}
                className={right ? 'as-right-option' : wrong ? 'as-wrong-option' : ''}
                onClick={() => respond(text, quiz)}>
                <span aria-hidden>{right ? <Check size={18} /> : wrong ? <X size={18} /> : 'ABCD'[i]}</span>
                <CardText text={text} />
              </button>
            )
          })}
        </div>
      ) : (
        <textarea key={index} autoFocus rows={2} className="as-answer" placeholder="Type your answer"
          aria-label="Your answer" autoComplete="off" spellCheck={false} disabled={checked} value={answer}
          onChange={e => respond(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              advance()
            }
          }} />
      )}
      <div className="as-feedback" role="status">
        {checked && (correct ? (
          <strong className="as-ok"><CircleCheck size={20} aria-hidden />Correct</strong>
        ) : (
          <>
            <strong className="as-wrong"><CircleX size={20} aria-hidden />{answer.trim() ? 'Incorrect' : 'Skipped'}</strong>
            <p>Correct answer</p>
            <b><CardText text={current.answer} /></b>
          </>
        ))}
      </div>
      <div className="as-footer">
        {quiz && !checked && <button className="as-link" type="button" onClick={() => respond('', true)}>I don’t know</button>}
        {!quiz && index > 0 && <button className="as-link" type="button"
          onClick={() => setAttempt({ ...attempt, index: index - 1 })}><ArrowLeft size={17} aria-hidden />Previous</button>}
        {(!quiz || checked || !choice) && (
          <button type="submit" className="as-button as-primary" key={checked ? 'next' : 'check'}
            autoFocus={checked} disabled={!checked && !answer.trim()}>
            {quiz && !checked ? 'Check answer' : !last ? 'Next question' : quiz ? 'See results' : 'Submit test'}
          </button>
        )}
      </div>
    </form>
  )
}

export function Assessment(props: Props) {
  return (
    <section aria-label={props.mode === 'quiz' ? 'Quiz' : 'Test'} className="as-panel">
      <Session key={props.mode + props.deck.id} {...props} />
    </section>
  )
}
