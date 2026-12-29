import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useCardDrag, type Release } from './useCardDrag'
import {
  ArrowLeft, ArrowRight, ArrowRightLeft, Check, Layers, Maximize, Minimize, Pencil,
  RotateCcw, RotateCw, Shuffle, SlidersHorizontal, Star, Volume2, VolumeX,
} from 'lucide-react'
import { CardText } from './CardText'
import { parseCardLine } from './cardLists'
import { shuffled } from './grading'
import type { Card, Deck } from './model'
import { IconButton, Popup, StarButton } from './ui'

type Props = {
  deck: Deck
  position?: string
  onMove: (card: Card, reviewed?: boolean) => void
  onEdit: (card: Card) => void
  onStar: (card: Card) => void
  onList: () => void
  notify: (message: string) => void
  children: ReactNode
}

function faceSize(text: string) {
  if (text.length > 115 || text.split('\n').length > 3) return 'long'
  return text.length > 46 || text.includes('\n') || parseCardLine(text) ? 'medium' : ''
}

type Side = 'front' | 'back'
type Departure = {
  id: number
  card: Card
  side: Side
  step: number
  height: number
  room: number
  release?: Release
}

function CardFace({ card, side, plain, hidden, children }: {
  card: Card, side: Side, plain: boolean, hidden?: boolean, children: ReactNode
}) {
  return <div inert={hidden} aria-hidden={hidden}
    className={'scene ' + faceSize(card[side]) + (side === 'back' ? ' answer' : '') + (plain ? ' plain' : '')}>
    <span className="side" aria-hidden="true">{side === 'front' ? 'Front' : 'Back'}</span>
    <span className="face-content" aria-hidden="true">
      <span className="face-copy" dir="auto"><CardText text={card[side]} /></span>
      <span className="flip-hint"><RotateCw /><span className="mouse-hint">Click to flip</span><span className="touch-hint">Tap to flip</span></span>
    </span>
    <div className="scene-actions">{children}</div>
  </div>
}

function CardSnapshot({ card, side, plain }: { card: Card, side: Side, plain: boolean }) {
  return <CardFace card={card} side={side} plain={plain}>
    <span className="icon-btn"><Volume2 /></span>
    <span className="icon-btn"><Pencil /></span>
    <span className={'icon-btn' + (card.starred ? ' gold' : '')}><Star fill={card.starred ? 'currentColor' : 'none'} /></span>
  </CardFace>
}

function releaseStyle(point?: Release): CSSProperties | undefined {
  if (!point) return
  return {
    transform: 'translate(' + point.x + 'px, ' + point.y + 'px) rotate(' + point.angle + 'deg)',
    '--release-y': point.y + 'px',
  } as CSSProperties
}

export function Study({ deck, position, onMove, onEdit, onStar, onList, notify, children }: Props) {
  const [order, setOrder] = useState<string[] | null>(null)
  const [starred, setStarred] = useState(false)
  const [reverse, setReverse] = useState(false)
  const [plain, setPlain] = useState(false)
  const [focus, setFocus] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [animate, setAnimate] = useState(false)
  const [departures, setDepartures] = useState<Departure[]>([])
  const slideId = useRef(0)
  const stack = useRef<HTMLDivElement>(null)
  const tabNavigation = useRef(false)
  const focusButton = useRef<HTMLButtonElement>(null)
  const stars = deck.cards.filter(c => c.starred)
  const onlyStars = starred && stars.length > 0
  const base = onlyStars ? stars : deck.cards
  const ranks = new Map(order?.map((id, i) => [id, i]))
  const cards = order ? [...base].sort((a,b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity)) : base
  const index = Math.max(0, cards.findIndex(c => c.id === position))
  const card = cards[index]
  const front = revealed === reverse
  const visibleSide = front ? 'front' : 'back'
  const text = card[visibleSide]

  const drag = useCardDrag(stack, cards.length > 1, move, flip)
  const neighbor = (step: number) => cards[(index + step + cards.length) % cards.length]

  function go(next: Card, step = 0, release?: Release) {
    drag.reset()
    if (step && stack.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Keep the outgoing side above the live card, even on consecutive swipes.
      const { height, left } = stack.current.getBoundingClientRect()
      const leaving: Departure = { id: ++slideId.current, card, side: visibleSide, step, height, room: left, release }
      setDepartures(previous => [leaving, ...previous])
    } else {
      setDepartures([])
    }
    setAnimate(false)
    setRevealed(false)
    onMove(next)
  }
  function move(step: number, release?: Release) {
    if (cards.length === 1) return
    go(neighbor(step), step, release)
  }
  function flip() {
    setAnimate(true)
    setRevealed(!revealed)
    if (!revealed) onMove(card, true)
  }
  function star() {
    if (onlyStars && stars.length === 1) {
      setStarred(false)
      notify('No starred cards left. Showing all cards.')
    } else if (onlyStars) move(1)
    onStar(card)
  }
  function shuffle() {
    if (!order) {
      const newOrder = shuffled(base)
      if (newOrder.length > 1 && newOrder[0] === card) newOrder.push(newOrder.shift()!)
      setOrder(newOrder.map(c => c.id))
      go(newOrder[0])
    } else {
      setOrder(null)
      go(base[0])
    }
  }
  function speak() {
    if (!('speechSynthesis' in window)) return notify('Read aloud is unavailable in this browser.')
    const engine = window.speechSynthesis
    engine.cancel()
    if (speaking) {
      setSpeaking(false)
      return
    }
    const voices = engine.getVoices().filter(v => v.localService)
    const language = deck.id === 'languages' && front ? 'es' : navigator.language.split('-')[0]
    const voice = voices.find(v => v.lang.startsWith(language)) || voices[0]
    if (!voice) return notify('No local speech voice is available. Check your device’s speech settings.')
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = e => {
      setSpeaking(false)
      if (!['interrupted', 'canceled'].includes(e.error)) notify('Could not read this card aloud.')
    }
    setSpeaking(true)
    engine.speak(utterance)
  }

  useEffect(() => {
    window.speechSynthesis?.getVoices()
    setSpeaking(false)
    return () => window.speechSynthesis?.cancel()
  }, [card.id, text])

  useEffect(() => {
    if (!focus) return
    const frame = focusButton.current?.closest('.study-area')
    const main = document.querySelector('main')
    const header = document.querySelector('header')
    const siblings = [...(main?.children || [])].filter(el => el !== frame && el instanceof HTMLElement) as HTMLElement[]
    if (header) siblings.push(header)
    siblings.forEach(el => { el.inert = true })
    document.body.classList.add('focusing')
    focusButton.current?.focus({ preventScroll: true })
    return () => {
      document.body.classList.remove('focusing')
      siblings.forEach(el => { el.inert = false })
    }
  }, [focus])

  useEffect(() => {
    function pointer() { tabNavigation.current = false }
    function handle(e: KeyboardEvent) {
      if (e.key === 'Tab') tabNavigation.current = true
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat ||
        document.querySelector('dialog[open], .menu') || (e.target as HTMLElement)?.matches('input, textarea, select')) return
      if (drag.active.current) {
        if (e.key === 'Escape') drag.cancel()
        return
      }
      switch (e.key.toLowerCase()) {
        case 'arrowleft': move(-1); break
        case 'arrowright': move(1); break
        case ' ':
          if (tabNavigation.current && (e.target as HTMLElement)?.closest('button:not(.face)')) return
          flip()
          break
        case 's': star(); break
        case 'e': onEdit(card); break
        case 'f': setFocus(!focus); break
        case 'escape': if (focus) setFocus(false); break
        default: return
      }
      e.preventDefault()
    }
    document.addEventListener('keydown', handle)
    document.addEventListener('pointerdown', pointer)
    return () => {
      document.removeEventListener('keydown', handle)
      document.removeEventListener('pointerdown', pointer)
    }
  })

  const options = [
    { text: 'Starred only', Icon: Star, selected: onlyStars, disabled: stars.length === 0,
      choose: () => { setStarred(!onlyStars); setOrder(null); go(onlyStars ? deck.cards[0] : stars[0]) } },
    { text: 'Show backs first', Icon: ArrowRightLeft, selected: reverse,
      choose: () => { setReverse(!reverse); go(card) } },
    { text: 'Plain background', Icon: Layers, selected: plain, choose: () => setPlain(!plain) },
  ]
  return <div className={'study-area' + (focus ? ' is-focus' : '')}>
    <div className="study-in">
      <div className="tools">
        {focus ? <strong className="focus-title">{deck.title}</strong> : children}
        <div className="tools-right">
          <button className="quiet" title="Shuffle" aria-label="Shuffle" aria-pressed={!!order} onClick={shuffle}
            disabled={base.length < 2 && !order}><Shuffle /><span>Shuffle</span></button>
          <Popup button={props => <button className={'quiet' + (onlyStars || reverse || plain ? ' selected' : '')}
            title="Study options" aria-label="Study options" {...props}><SlidersHorizontal /><span>Options</span></button>}>
            {close => <>
              {options.map(({ text, Icon, selected, disabled, choose }) =>
                <button key={text} aria-pressed={selected} disabled={disabled} onClick={() => { choose(); close() }}>
                  <Icon />{text}{selected && <Check className="tick" />}
                </button>)}
              <hr />
              <button onClick={() => { go(cards[0]); close() }}><RotateCcw />Restart deck</button>
            </>}
          </Popup>
        </div>
      </div>
      <div ref={stack} className={'stack' + (cards.length === 1 ? ' single' : '')}>
        {/* The hit target stays put while the visual card follows the pointer. */}
        <button className="face" {...drag.handlers} aria-label={text + '. Flip card'} aria-live="polite" />
        {drag.preview !== 0 && <div className="under-card" inert aria-hidden="true">
          <CardSnapshot card={neighbor(drag.preview)} side={reverse ? 'back' : 'front'} plain={plain} />
        </div>}
        <div className="drag-bounds">
          <div key={card.id} className={'flipper' + (front ? '' : ' turned') + (animate ? ' animated' : '') +
            (drag.preview ? ' dragging' : '') + (drag.returning ? ' returning' : '')}
            onAnimationEnd={e => { if (e.animationName === 'return-card') drag.reset() }}>
            {(['front', 'back'] as const).map(side => (
              <CardFace key={side} card={card} side={side} plain={plain} hidden={side !== visibleSide}>
                <IconButton label={speaking ? 'Stop reading' : 'Read aloud'} onClick={speak}>{speaking ? <VolumeX /> : <Volume2 />}</IconButton>
                <IconButton label="Edit card" onClick={() => onEdit(card)}><Pencil /></IconButton>
                <StarButton active={card.starred} onClick={star} />
              </CardFace>
            ))}
          </div>
        </div>
        {departures.map(item => (
          <div key={item.id} className="slide-path"
            style={{ height: item.height, marginInline: -item.room, paddingInline: item.room }}>
            <div inert aria-hidden="true" style={releaseStyle(item.release)}
              className={'departing' + (item.step < 0 ? ' to-right' : '') + (item.release ? ' released' : '')}
              onAnimationEnd={() => setDepartures(previous => previous.filter(d => d.id !== item.id))}>
              <CardSnapshot card={item.card} side={item.side} plain={plain} />
            </div>
          </div>
        ))}
      </div>
      <div className="transport">
        <button className="quiet" aria-label="All cards" title="All cards" onClick={() => { setFocus(false); onList() }}>
          <Layers /><span>All cards</span>
        </button>
        <div className="pager">
          <IconButton label="Previous card" className="round-btn" disabled={cards.length === 1} onClick={() => move(-1)}><ArrowLeft /></IconButton>
          <span className="position" aria-live="polite"><b>{index + 1}</b><span>/</span>{cards.length}</span>
          <IconButton label="Next card" className="round-btn forward" disabled={cards.length === 1} onClick={() => move(1)}><ArrowRight /></IconButton>
        </div>
        <button ref={focusButton} className="quiet focus-toggle" title={focus ? 'Exit focus' : 'Focus mode'}
          aria-label={focus ? 'Exit focus' : 'Focus mode'} onClick={() => setFocus(!focus)}>
          {focus ? <Minimize /> : <Maximize />}<span>{focus ? 'Exit focus' : 'Focus mode'}</span>
        </button>
      </div>
      <div className="track" role="progressbar" aria-label="Card position" aria-valuenow={index + 1}
        aria-valuemin={1} aria-valuemax={cards.length}>
        <div style={{ width: (index + 1) * 100 / cards.length + '%' }} />
      </div>
      <div className="hints">
        <span><kbd>Space</kbd> Flip</span>
        <span><kbd>←</kbd><kbd>→</kbd> Navigate</span>
        <span><kbd>S</kbd> Star</span>
      </div>
    </div>
  </div>
}
