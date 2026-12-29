import { useState } from 'react'
import { ChartNoAxesColumn, ChevronRight, Download, Layers, MoreHorizontal, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { CardText } from './CardText'
import { downloadDeck } from './deckFile'
import type { Card, Deck, Library } from './model'
import { Cover, IconButton, Popup, StarButton, countCards } from './ui'

type DeckProps = {
  library: Library
  choose: (deck: Deck) => void
}

function SearchField({ term, change, placeholder }: {
  term: string, change: (text: string) => void, placeholder: string
}) {
  return <label className="search"><Search /><input type="search" value={term}
    placeholder={placeholder} aria-label={placeholder} onChange={e => change(e.target.value)} /></label>
}

export function Decks({ library, choose, onNew, onEdit, onDelete, onList }: DeckProps & {
  onNew: () => void, onEdit: (d: Deck) => void, onDelete: (d: Deck) => void, onList: (d: Deck) => void
}) {
  const [term, setTerm] = useState('')
  const decks = library.decks.filter(d => d.title.toLowerCase().includes(term.toLowerCase().trim()))
  return <>
    <div className="page-title"><h1>My decks</h1>
      <SearchField term={term} change={setTerm} placeholder="Search decks" /></div>
    <div className="deck-grid">
      {decks.map(d => {
        const reviewed = d.cards.filter(c => library.seen[c.id]).length
        return <div key={d.id} className="deck-tile">
          <button className="deck-open" onClick={() => choose(d)}>
            <Cover theme={d.theme} />
            <strong>{d.title}</strong>
            <span>{countCards(d.cards.length)}</span>
            <div className="track"><div style={{ width: 100 * reviewed / (d.cards.length || 1) + '%' }} /></div>
            <small>{reviewed} of {d.cards.length} reviewed</small>
          </button>
          <Popup button={props => <IconButton label={'Manage ' + d.title} {...props}><MoreHorizontal /></IconButton>}>
            {close => <>
              <button onClick={() => { close(); onList(d) }}><Layers />All cards</button>
              <button onClick={() => { close(); onEdit(d) }}><Pencil />Edit deck</button>
              <button onClick={() => { close(); downloadDeck(d) }}><Download />Download deck</button>
              <button className="danger-text" onClick={() => { close(); onDelete(d) }}><Trash2 />Delete deck</button>
            </>}
          </Popup>
        </div>
      })}
      {!decks.length && term && <p>No matching decks.</p>}
      <button className="deck-tile new-tile" onClick={onNew}><Plus />Create a deck</button>
    </div>
  </>
}

export function Cards({ deck, onSelect, onStar, onEdit, onDelete }: {
  deck: Deck, onSelect: (card: Card) => void, onStar: (card: Card) => void,
  onEdit: (card: Card) => void, onDelete: (card: Card) => void
}) {
  const [term, setTerm] = useState('')
  const [starred, setStarred] = useState(false)
  const cards = deck.cards.filter(c => (!starred || c.starred) &&
    [c.front, c.back].some(side => side.toLowerCase().includes(term.toLowerCase().trim())))
  return <>
    <div className="list-controls">
      <h2>{countCards(cards.length)}</h2>
      <button className="quiet" aria-label="Starred only" aria-pressed={starred} onClick={() => setStarred(!starred)}>
        <Star /><span>Starred only</span></button>
      <SearchField term={term} change={setTerm} placeholder="Search cards" />
    </div>
    <div className="card-list">
      {cards.map(c => <div className="card-row" key={c.id}>
        <button className="card-preview" onClick={() => onSelect(c)} title="Study from this card">
          <strong dir="auto"><CardText text={c.front} /></strong>
          <span dir="auto"><CardText text={c.back} /></span>
        </button>
        <div className="row-actions">
          <StarButton active={c.starred} onClick={() => onStar(c)} />
          <IconButton label="Edit card" onClick={() => onEdit(c)}><Pencil /></IconButton>
          <IconButton label="Delete card" onClick={() => onDelete(c)}><Trash2 /></IconButton>
        </div>
      </div>)}
      {!cards.length && <p>No cards match these filters.</p>}
    </div>
  </>
}

export function Progress({ library, choose }: DeckProps) {
  const { decks, results } = library
  const cards = decks.flatMap(d => d.cards)
  const attempts = results.reduce((n, r) => n + r.total, 0)
  const correct = results.reduce((n, r) => n + r.correct, 0)
  const stats = [
    [cards.filter(c => library.seen[c.id]).length + ' / ' + cards.length, 'Cards reviewed'],
    [results.length, 'Quizzes and tests'],
    [attempts ? Math.round(100 * correct / attempts) + '%' : '–', 'Overall accuracy'],
  ]
  return <>
    <div className="page-title"><h1>Progress</h1></div>
    <div className="stats">
      {stats.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>
    <h2 className="section-title">Flashcard reviews</h2>
    <div className="records">
      {decks.map(d => {
        const n = d.cards.filter(c => library.seen[c.id]).length
        return <button key={d.id} className="record deck-record" onClick={() => choose(d)}>
          <Cover theme={d.theme} />
          <strong>{d.title}</strong>
          <div className="track"><div style={{ width: 100 * n / (d.cards.length || 1) + '%' }} /></div>
          <span>{n} / {d.cards.length}</span><ChevronRight />
        </button>
      })}
      {!decks.length && <p>Create a deck to start studying.</p>}
    </div>
    <h2 className="section-title">Quiz and test history</h2>
    <div className="records">
      {results.map(r => <div className="record" key={r.id}>
        <span className="result-kind">{r.mode === 'test' ? 'Test' : 'Quiz'}</span>
        <div className="result-title"><strong>{r.deckTitle}</strong>
          <small>{new Date(r.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
        </div>
        <span>{r.correct} / {r.total}</span><b>{Math.round(100 * r.correct / r.total)}%</b>
      </div>)}
      {!results.length && <div className="empty-history"><ChartNoAxesColumn />Finish a quiz or test to see your scores here.</div>}
    </div>
  </>
}
