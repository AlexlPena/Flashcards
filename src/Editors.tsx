import { useRef, useState, type FormEvent } from 'react'
import { ArrowDownUp, Cloud, Download, FileUp, Import, LogOut, Plus, Trash2, Upload } from 'lucide-react'
import { readDeck } from './deckFile'
import { parseBackup, parseCards, uid, type Card, type Deck, type Library } from './model'
import { Cover, Dialog, IconButton, countCards, downloadBackup, themes } from './ui'

type Close = { onClose: () => void }

export function DeckEditor({ deck, onSave, onClose }: Close & {
  deck?: Deck, onSave: (deck: Deck) => void
}) {
  const [title, setTitle] = useState(deck?.title || '')
  const [theme, setTheme] = useState(deck?.theme || 'book')
  function save(e: FormEvent) {
    e.preventDefault()
    if (title.trim()) onSave({ id: deck?.id || uid(), title: title.trim(), theme, cards: deck?.cards || [] })
  }
  return <Dialog title={deck ? 'Edit deck' : 'New deck'} onClose={onClose}>
    <form onSubmit={save}>
      <label>Deck name<input data-initial placeholder="e.g. Italian vocabulary" value={title}
        onChange={e => setTitle(e.target.value)} maxLength={100} required /></label>
      <fieldset>
        <legend>Deck icon</legend>
        <div className="themes">
          {themes.map(key => <button key={key} type="button" aria-label={key} aria-pressed={theme === key}
            onClick={() => setTheme(key)}><Cover theme={key} /></button>)}
        </div>
      </fieldset>
      <div className="dialog-actions">
        <button type="button" onClick={onClose} className="btn">Cancel</button>
        <button className="btn primary" disabled={!title.trim()}>{deck ? 'Save changes' : 'Create deck'}</button>
      </div>
    </form>
  </Dialog>
}

export function CardEditor({ card, deck, onClose, onImport, onSave, onDelete }: Close & {
  card?: Card, deck: Deck, onImport: () => void, onSave: (card: Card, more: boolean) => void, onDelete: (card: Card) => void
}) {
  const [front, setFront] = useState(card?.front || '')
  const [back, setBack] = useState(card?.back || '')
  const [saved, setSaved] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const valid = !!front.trim() && !!back.trim()
  const dirty = front !== (card?.front || '') || back !== (card?.back || '')
  function dismiss() {
    if (!dirty || window.confirm('Discard your changes to this card?')) onClose()
  }
  function submit(more: boolean) {
    if (!valid) return
    onSave({ id: card?.id || uid(), front: front.trim(), back: back.trim(), starred: card?.starred || false }, more)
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
    <form onSubmit={e => { e.preventDefault(); submit(false) }}
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          submit(!card && e.shiftKey)
        }
      }}>
      <label>Front<textarea ref={field} data-initial required placeholder="Question or term" rows={3} dir="auto"
        value={front} onChange={e => setFront(e.target.value)} /></label>
      <div className="back-label">
        <IconButton label="Swap front and back" className="swap" onClick={() => { setBack(front); setFront(back) }}><ArrowDownUp /></IconButton>
        <label>Back<textarea required placeholder="Answer or definition" rows={4} dir="auto"
          value={back} onChange={e => setBack(e.target.value)} /></label>
      </div>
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

export function ImportDialog({ deck, onSave, onClose }: Close & { deck: Deck, onSave: (cards: Card[]) => void }) {
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  function submit() {
    try {
      onSave(parseCards(input))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the format and try again.')
    }
  }
  return <Dialog title="Import cards" onClose={onClose} large>
    <p>Paste two columns from a spreadsheet or choose a CSV or TSV file. Use one row per card, with the front and back separated by a comma or tab.</p>
    <label>Cards for {deck.title}<textarea data-initial rows={7} value={input}
      placeholder={'Hello,Hola\nGood morning,Buenos días'}
      onChange={e => { setInput(e.target.value); setError('') }} /></label>
    <input ref={picker} type="file" hidden accept=".csv,.tsv,.txt" onChange={async e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      try {
        setInput(await file.text())
        setError('')
      } catch { setError('Could not read that file. Try pasting the cards instead.') }
    }} />
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions">
      <button className="btn" onClick={() => picker.current?.click()}><FileUp />Choose file</button>
      <button className="btn primary" disabled={!input.trim()} onClick={submit}>Import cards</button>
    </div>
  </Dialog>
}

export function Settings({ library, onRestore, onClose, email, saving, dirty, problem, onImport, onPrevious, onDeckImport, onSignOut }: Close & {
  onDeckImport: (deck: Deck) => void
  library: Library, onRestore: (value: Library) => void, email: string, saving: boolean,
  dirty: boolean, problem: boolean, onImport?: () => void, onPrevious?: () => void, onSignOut: () => Promise<void>
}) {
  const deckPicker = useRef<HTMLInputElement>(null)
  const [leaving, setLeaving] = useState(false)
  const [failed, setFailed] = useState(false)
  async function signOut() {
    setLeaving(true)
    setFailed(false)
    try { await onSignOut() } catch { setFailed(true) } finally { setLeaving(false) }
  }
  const [error, setError] = useState('')
  const [backup, setBackup] = useState<Library>()
  const picker = useRef<HTMLInputElement>(null)
  if (backup) return <Dialog title="Replace your library?" onClose={onClose}>
    <p>This backup contains {backup.decks.length} decks, {countCards(backup.decks.flatMap(d => d.cards).length)} and {backup.results.length} results. Restoring replaces all decks and progress on every device signed into this account.</p>
    <div className="dialog-actions">
      <button className="btn" onClick={() => setBackup(undefined)}>Cancel</button>
      <button className="btn primary" onClick={() => onRestore(backup)}>Restore backup</button>
    </div>
  </Dialog>
  return <Dialog title="Settings" onClose={onClose}>
    <div className="account-row">
      <div><strong>{email}</strong>
        <p><Cloud />{saving ? 'Saving…' : problem && dirty ? 'Changes not synced' : problem ? 'Reload to sync' : dirty ? 'Save pending' : 'Synced'}</p>
      </div>
      <button className="btn" disabled={saving || leaving} onClick={signOut}><LogOut />Sign out</button>
    </div>
    {failed && <p role="alert">Couldn’t sign out. Check your connection and try again.</p>}
    {(onImport || onPrevious) && <>
      <h3>Browser library</h3>
      <p>Merge the cards and scores saved here before sign-in. Your browser copy stays intact.</p>
      <div className="settings-actions">
        {onImport && <button className="btn" onClick={onImport}><Import />Import from browser</button>}
        {onPrevious && <button className="btn" onClick={onPrevious}><Import />Import from 127.0.0.1</button>}
      </div>
    </>}
    <h3>Decks and backups</h3>
    <p>Import a single deck as a new copy. A full backup includes all decks and scores.</p>
    <input ref={deckPicker} type="file" accept=".json,application/json" hidden onChange={async e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      try {
        onDeckImport(readDeck(await file.text()))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not open this deck.')
      }
    }} />
    <div className="settings-actions">
      <button className="btn" disabled={problem} onClick={() => deckPicker.current?.click()}><FileUp />Import deck</button>
      <button className="btn" onClick={() => downloadBackup(JSON.stringify(library))}><Download />Download backup</button>
      <button className="btn" disabled={problem} onClick={() => picker.current?.click()}><Upload />Restore backup</button>
    </div>
    <input ref={picker} type="file" accept=".json,application/json" hidden onChange={async e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      try {
        setBackup(parseBackup(await file.text()))
        setError('')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not open this backup.')
      }
    }}/>
    {error && <p role="alert">{error}</p>}
    <h3>Study shortcuts</h3>
    <div className="keys">
      {['Flip card', 'Previous or next card', 'Star or unstar', 'Edit card', 'Focus mode'].map((label, i) =>
        <div key={label}>{label}<kbd>{['Space', '←  →', 'S', 'E', 'F'][i]}</kbd></div>)}
    </div>
  </Dialog>
}

export function Confirm({ title, message, action, onConfirm, onClose }: Close & {
  title: string, message: string, action: string, onConfirm: () => void,
}) {
  return <Dialog title={title} onClose={onClose}>
    <p>{message}</p>
    <div className="dialog-actions">
      <button className="btn" data-initial onClick={onClose}>Cancel</button>
      <button className="btn danger" onClick={onConfirm}>{action}</button>
    </div>
  </Dialog>
}
