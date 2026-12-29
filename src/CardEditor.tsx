import { useRef, useState } from 'react'
import { ArrowDownUp, Import, Plus, Trash2 } from 'lucide-react'
import type { EditorView } from 'prosemirror-view'
import { uid, type Card, type Deck } from './model'
import { cleanSide } from './cardLists'
import { ListField } from './ListField'
import { Cover, Dialog, IconButton, countCards } from './ui'

export default function CardEditor({ card, deck, onClose, onImport, onSave, onDelete }: {
  onClose: () => void
  card?: Card, deck: Deck, onImport: () => void, onSave: (card: Card, more: boolean) => void, onDelete: (card: Card) => void
}) {
  const [front, setFront] = useState(card?.front || '')
  const [back, setBack] = useState(card?.back || '')
  const [saved, setSaved] = useState(0)
  const field = useRef<EditorView>(null)
  const question = cleanSide(front)
  const answer = cleanSide(back)
  const valid = !!question && !!answer
  const dirty = front !== (card?.front || '') || back !== (card?.back || '')
  function dismiss() {
    if (!dirty || window.confirm('Discard your changes to this card?')) onClose()
  }
  function submit(more: boolean) {
    if (!valid) return
    onSave({ id: card?.id || uid(), front: question, back: answer, starred: card?.starred || false }, more)
    if (more) {
      setSaved(n => n + 1)
      setFront('')
      setBack('')
      field.current?.focus()
    }
  }
  return <Dialog title={card ? 'Edit card' : 'Add card'} onClose={dismiss} large>
    <div className="editor-deck">
      <Cover theme={deck.theme} /><strong>{deck.title}</strong>
      {!card && <button className="text-btn" onClick={() => {
        if (!dirty || window.confirm('Discard this draft and import a list of cards?')) onImport()
      }}><Import />Import cards</button>}
    </div>
    <form className="card-form" onSubmit={e => { e.preventDefault(); submit(false) }}
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          submit(!card && e.shiftKey)
        }
      }}>
      <ListField side="Front" field={field} value={front} onChange={setFront} />
      <ListField side="Back" value={back} onChange={setBack}>
        <IconButton label="Swap front and back" className="swap" onClick={() => { setBack(front); setFront(back) }}><ArrowDownUp /></IconButton>
      </ListField>
      <p className="list-hint">Start a list with <kbd>-</kbd> or <kbd>1.</kbd> then press Space.</p>
      {saved > 0 && <p className="success" role="status">{countCards(saved)} saved. Ready for another.</p>}
      <div className="dialog-actions">
        {card && <IconButton label="Delete card" className="danger-text push-left" onClick={() => onDelete(card)}><Trash2 /></IconButton>}
        {card ? <button type="button" className="btn" onClick={dismiss}>Cancel</button> :
          <button type="button" className="btn" disabled={!valid} onClick={() => submit(true)}><Plus />Save & add another</button>}
        <button className="btn primary" disabled={!valid}>{card ? 'Save changes' : 'Save card'}</button>
      </div>
    </form>
  </Dialog>
}
