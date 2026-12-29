import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import {
  ArrowLeft, BookOpen, ChartNoAxesColumn, ChevronDown, ClipboardCheck, CloudCheck, CloudOff, CloudUpload, Copy, Download, LoaderCircle,
  Ellipsis, FileUp, GalleryVerticalEnd, Layers, LibraryBig, ListChecks,
  Pencil, Plus, Settings as Gear, Trash2,
} from 'lucide-react'
import type { Card, Deck, Library } from './model'
import { parseBackup, STORAGE_KEY, uid } from './model'
import { hasPreviousLibrary, readPreviousLibrary } from './localImport'
import { downloadDeck } from './deckFile'
import { mergeLibraries } from './merge'
import { useLibrary, type SessionExpired, type Snapshot } from './useLibrary'
import { Study } from './Study'
import { Assessment } from './Assessment'
import { Cards, Decks, Progress } from './Library'
import { Confirm, DeckEditor, ImportDialog, Settings } from './Editors'
import { countCards, Cover, DeckItem, downloadBackup, IconButton, Popup } from './ui'

const CardEditor = lazy(() => import('./CardEditor'))

const pages = [
  { id: 'study', label: 'Study', Icon: BookOpen },
  { id: 'decks', label: 'My decks', Icon: LibraryBig },
  { id: 'progress', label: 'Progress', Icon: ChartNoAxesColumn },
] as const
const modes = [
  { id: 'cards', label: 'Flashcards', Icon: GalleryVerticalEnd },
  { id: 'quiz', label: 'Quiz', Icon: ListChecks },
  { id: 'test', label: 'Test', Icon: ClipboardCheck },
] as const
type Page = typeof pages[number]['id'] | 'list'
type Mode = typeof modes[number]['id']
type Modal = { kind: 'settings' | 'import' } | { kind: 'deck', deck?: Deck } |
  { kind: 'card', card?: Card } | { kind: 'delete-card', card: Card } | { kind: 'delete-deck', deck: Deck }

function replaceDeck(library: Library, deck: Deck) {
  return { ...library, decks: library.decks.map(d => d.id === deck.id ? deck : d) }
}

const promptKey = STORAGE_KEY + '.import-prompt'

function readBrowser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return { library: parseBackup(raw), offer: localStorage.getItem(promptKey) !== 'hidden' }
  } catch { return 'unreadable' as const }
}

export function App({ initial, email, onSignOut, onExpired, interrupted, snapshot }: {
  snapshot: Ref<() => Snapshot | undefined>
  initial: Snapshot, email: string, onSignOut: () => Promise<void>, onExpired: SessionExpired, interrupted?: Snapshot
}) {
  const { library, update, problem, retry, saving, dirty, queued, pendingChanges } = useLibrary(initial, onExpired)
  const [recovery, setRecovery] = useState(interrupted)
  useImperativeHandle(snapshot, () => () => pendingChanges() ?? recovery, [pendingChanges, recovery])
  const canResume = recovery && recovery.version === initial.version && library === initial.library
  const [browser] = useState(readBrowser)
  const legacy = browser && browser !== 'unreadable' ? browser.library : undefined
  const previous = import.meta.env.DEV && hasPreviousLibrary()
  const [offer, setOffer] = useState(() => {
    if (legacy && browser && browser !== 'unreadable') return browser.offer
    return previous && localStorage.getItem(promptKey) !== 'hidden'
  })
  const [importing, setImporting] = useState(false)
  const [page, setPage] = useState<Page>(library.decks.length ? 'study' : 'decks')
  const [mode, setMode] = useState<Mode>('cards')
  const [modal, setModal] = useState<Modal>()
  const [running, setRunning] = useState(false)
  const [session, setSession] = useState(0)
  const [message, setMessage] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const deck = library.decks.find(d => d.id === library.activeId)!
  const close = () => setModal(undefined)

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (running) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  function notify(text: string) {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 3200)
  }
  function canLeave() {
    return !running || window.confirm('Leave this ' + mode + '? Your unfinished answers will be lost.')
  }
  function navigate(next: Page) {
    setPage(next)
    setMode('cards')
    setSession(n => n + 1)
    window.scrollTo({ top: 0 })
  }
  function dismissOffer() {
    setOffer(false)
    try { localStorage.setItem(promptKey, 'hidden') } catch { /* Offer again next time. */ }
  }
  async function importBrowser(usePrevious = false) {
    if (!canLeave()) return
    let source = legacy
    if (import.meta.env.DEV && usePrevious) {
      try { source = await readPreviousLibrary() } catch (e) {
        window.alert(e instanceof Error ? e.message : 'Could not import the old library.')
        return
      }
    }
    if (!source) return
    const merged = mergeLibraries(library, source)
    update(() => merged)
    setImporting(true)
    setOffer(false)
    close()
    navigate(merged.decks.length ? 'study' : 'decks')
  }
  useEffect(() => {
    if (importing && !dirty && !problem) {
      setImporting(false)
      dismissOffer()
      notify('Browser library imported')
    }
  }, [importing, dirty, problem])
  function choose(d: Deck, list = false) {
    if (!canLeave()) return
    update(lib => lib.activeId === d.id ? lib : { ...lib, activeId: d.id }, 'progress')
    navigate(list ? 'list' : 'study')
  }
  function saveDeck(d: Deck) {
    if (library.decks.some(x => x.id === d.id)) {
      update(lib => replaceDeck(lib, d))
      close()
      notify('Deck updated')
    } else {
      if (!canLeave()) return
      update(lib => ({ ...lib, decks: [d, ...lib.decks], activeId: d.id }))
      navigate('study')
      if (d.cards.length) {
        close()
        notify('Deck duplicated')
      } else setModal({ kind: 'card' })
    }
  }
  function importDeck(d: Deck) {
    if (!canLeave()) return
    const title = library.decks.some(other => other.title === d.title) ? d.title + ' (imported)' : d.title
    update(lib => ({ ...lib, decks: [{ ...d, title }, ...lib.decks], activeId: d.id }))
    close()
    navigate('study')
    notify('Deck imported')
  }
  function deleteDeck(d: Deck) {
    const decks = library.decks.filter(x => x.id !== d.id)
    const activeId = d.id === library.activeId ? decks[0]?.id || '' : library.activeId
    update(lib => {
      const positions = { ...lib.positions }
      const seen = { ...lib.seen }
      delete positions[d.id]
      d.cards.forEach(c => { delete seen[c.id] })
      return { ...lib, decks, activeId, seen, positions }
    })
    navigate('decks')
    close()
    notify('Deck deleted')
  }
  function move(c: Card, revealed = false) {
    update(lib => ({ ...lib, positions: { ...lib.positions, [deck.id]: c.id },
      seen: revealed ? { ...lib.seen, [c.id]: Date.now() } : lib.seen }), 'progress')
  }
  function star(c: Card) {
    update(lib => replaceDeck(lib, { ...deck, cards: deck.cards.map(x =>
      x.id === c.id ? { ...x, starred: !x.starred } : x) }))
  }
  function saveCards(cards: Card[], more = false) {
    const first = cards[0]
    const editing = deck.cards.some(c => c.id === first.id)
    const next = editing ? deck.cards.map(c => c.id === first.id ? first : c) : [...deck.cards, ...cards]
    update(lib => {
      const saved = replaceDeck(lib, { ...deck, cards: next })
      if (editing) {
        const seen = { ...lib.seen }
        delete seen[first.id]
        return { ...saved, seen }
      }
      return { ...saved, positions: { ...saved.positions, [deck.id]: first.id } }
    })
    if (!editing) {
      setMode('cards')
      setSession(n => n + 1)
    }
    if (!more) {
      close()
      notify(editing ? 'Card updated' : cards.length === 1 ? 'Card added' : countCards(cards.length) + ' imported')
    }
  }
  function deleteCard(c: Card) {
    const cards = deck.cards.filter(x => x.id !== c.id)
    update(lib => {
      const positions = { ...lib.positions }
      const seen = { ...lib.seen }
      delete seen[c.id]
      if (positions[deck.id] === c.id) {
        const next = cards[deck.cards.indexOf(c)] || cards[0]
        if (next) positions[deck.id] = next.id
        else delete positions[deck.id]
      }
      return { ...replaceDeck(lib, { ...deck, cards }), positions, seen }
    })
    if (!cards.length) setMode('cards')
    close()
    notify('Card deleted')
  }
  const newDeck = () => setModal({ kind: 'deck' })
  const addCard = () => setModal({ kind: 'card' })
  const editCard = (card: Card) => setModal({ kind: 'card', card })
  const deletePrompt = (card: Card) => setModal({ kind: 'delete-card', card })

  const tabs = <div className="modes" role="group" aria-label="Study mode">
    {modes.map(({ id, label, Icon }) => <button key={id} aria-pressed={mode === id}
      onClick={() => { if (mode !== id && canLeave()) setMode(id) }}><Icon />{label}</button>)}
  </div>

  return <>
    <header data-sync={problem || (queued ? 'queued' : dirty ? 'saving' : 'saved')}>
      <div className="header-inner">
        <button className="brand" aria-label="Flashcards home"
          onClick={() => { if (canLeave()) navigate(deck ? 'study' : 'decks') }}>
          <img src="/cards.svg" width="40" height="40" alt="" />Flashcards
        </button>
        <nav aria-label="Main">
          {pages.map(({ id, label, Icon }) => <button key={id}
            aria-current={(page === 'list' ? 'decks' : page) === id ? 'page' : undefined}
            onClick={() => {
              if (page !== id && canLeave()) navigate(id === 'study' && !deck ? 'decks' : id)
            }}><Icon />{label}</button>)}
        </nav>
        <div className="header-actions">
          <button className="btn primary" aria-label="New deck" onClick={newDeck}><Plus /><span>New deck</span></button>
          {saving ? <button className="save-state" disabled aria-label="Saving"><LoaderCircle /><span>Saving…</span></button> :
            queued || problem === 'write' ? <button className="save-state accent" aria-label="Save now"
              title="Save now" onClick={retry}><CloudUpload /><span>Save now</span></button> :
              <Popup button={props => <button className="save-state" {...props}
                aria-label={problem ? 'Sync conflict, save options' : 'Saved, save options'} title="Save options">
                {problem ? <CloudOff /> : <CloudCheck />}<span>{problem ? 'Conflict' : 'Saved'}</span>
              </button>}>
                {dismiss => <>
                  <p>{problem ? 'Download a copy before reloading.' : 'All decks saved to your account.'}</p>
                  {deck && <button onClick={() => { dismiss(); downloadDeck(deck) }}><Download />Download deck</button>}
                  <button onClick={() => { dismiss(); downloadBackup(JSON.stringify(library)) }}><Download />Download backup</button>
                </>}
              </Popup>}
          <IconButton label="Settings" className="settings" onClick={() => setModal({ kind: 'settings' })}><Gear /></IconButton>
        </div>
      </div>
    </header>
    <main>
      {recovery && <div className="storage-warning" role="alert">
        Your session ended before your last changes synced.{' '}
        <button onClick={() => downloadBackup(JSON.stringify(recovery.library))}>Download unsaved changes</button>
        {' '}or{' '}
        <button onClick={() => {
          if (!canLeave()) return
          const merged = canResume ? recovery.library : mergeLibraries(library, recovery.library)
          update(() => merged)
          setRecovery(undefined)
          navigate(merged.decks.length ? 'study' : 'decks')
        }} disabled={!!problem}>{canResume ? 'Resume save' : 'Merge changes'}</button>
        {' · '}<button onClick={() => setRecovery(undefined)}>Dismiss</button>
      </div>}
      {problem && <div className="storage-warning" role="alert">
        {problem === 'conflict' ? <>Your library changed on another device or tab. {dirty && 'Download your unsaved changes before reloading. '}
          <button onClick={() => window.location.reload()}>Reload library</button></> :
          <>Your latest changes haven’t synced. <button onClick={retry}>Retry save</button></>}
        {dirty && <> · <button onClick={() => downloadBackup(JSON.stringify(library))}>Download a backup</button></>}
      </div>}
      {browser === 'unreadable' && <div className="storage-warning" role="alert">
        Your saved library could not be opened in this browser. The original data is untouched. Account sync is still available.
      </div>}
      {offer && (legacy || previous) && !problem && !running && <div className="browser-import">
        <div><strong>Bring in your browser cards?</strong>
          <p>Merge {legacy ? countCards(legacy.decks.flatMap(d => d.cards).length) : 'the cards from 127.0.0.1'} and your scores into this account. The original copy stays here.</p>
        </div>
        <div><button className="btn" onClick={dismissOffer}>Later</button>
          <button className="btn primary" onClick={() => void importBrowser(!legacy)}>Import from browser</button></div>
      </div>}
      {page === 'decks' && <Decks library={library} choose={choose} onNew={newDeck}
        onEdit={d => setModal({ kind: 'deck', deck: d })} onDelete={d => setModal({ kind: 'delete-deck', deck: d })}
        onList={d => choose(d, true)} />}
      {page === 'progress' && <Progress library={library} choose={choose} />}
      {(page === 'study' || page === 'list') && deck && <>
        {page === 'list' && <button className="text-btn back" onClick={() => navigate('study')}><ArrowLeft />Back to study</button>}
        <div className="deck-top">
          <Popup align="left" button={props =>
              <h1><button className="switch-deck" aria-label={deck.title + ', switch deck'} {...props}>
                <Cover theme={deck.theme} /><span className="deck-name">{deck.title}</span><ChevronDown />
              </button></h1>}>
              {dismiss => <>
                <div className="deck-picker">
                  {library.decks.map(d => <DeckItem key={d.id} deck={d} active={d.id === deck.id}
                    choose={() => { dismiss(); if (deck.id !== d.id) choose(d, page === 'list') }} />)}
                </div>
                <hr />
                <button className="accent" onClick={() => { dismiss(); newDeck() }}><Plus />New deck</button>
              </>}
          </Popup>
          {!running && <div className="deck-actions">
            <button className="btn add-card" onClick={addCard} aria-label="Add card"><Plus /><span>Add card</span></button>
            <Popup button={props => <IconButton label="Deck options" className="outlined" {...props}><Ellipsis /></IconButton>}>
              {dismiss => <>
                <button onClick={() => { dismiss(); navigate('list') }}><Layers />All cards ({deck.cards.length})</button>
                <button onClick={() => { dismiss(); setModal({ kind: 'import' }) }}><FileUp />Import cards</button>
                <button onClick={() => { dismiss(); downloadDeck(deck) }}><Download />Download deck</button>
                <hr />
                <button onClick={() => { dismiss(); setModal({ kind: 'deck', deck }) }}><Pencil />Edit deck</button>
                <button onClick={() => {
                  dismiss()
                  saveDeck({ ...deck, id: uid(), title: deck.title + ' (copy)',
                    cards: deck.cards.map(c => ({ ...c, id: uid() })) })
                }}><Copy />Duplicate deck</button>
                <button className="danger-text" onClick={() => { dismiss(); setModal({ kind: 'delete-deck', deck }) }}>
                  <Trash2 />Delete deck
                </button>
              </>}
            </Popup>
          </div>}
        </div>
        {!deck.cards.length ? <div className="empty-deck">
          <GalleryVerticalEnd />
          <h2>Add your first card</h2>
          <p>Write a question and answer, or import a list from a spreadsheet.</p>
          <div>
            <button className="btn" onClick={() => setModal({ kind: 'import' })}><FileUp />Import cards</button>
            <button className="btn primary" onClick={addCard}><Plus />Add card</button>
          </div>
        </div> : page === 'list' ? <Cards deck={deck} key={deck.id} onStar={star} onEdit={editCard}
          onDelete={deletePrompt} onSelect={card => { move(card); navigate('study') }} /> :
          mode === 'cards' ? <Study deck={deck} key={deck.id + session}
            position={library.positions[deck.id]} onMove={move} onEdit={editCard} onStar={star}
            onList={() => navigate('list')} notify={notify}>{tabs}</Study> :
          <>
            <div className="tools">{tabs}</div>
            <Assessment deck={deck} mode={mode} onRunningChange={setRunning}
              onComplete={result => update(lib => ({ ...lib, results: [result, ...lib.results] }))}
              onExit={() => setMode('cards')} />
          </>}
      </>}
    </main>
    {modal?.kind === 'settings' && <Settings library={library} onClose={close}
      email={email} saving={saving} dirty={dirty} problem={!!problem} onDeckImport={importDeck} onSignOut={async () => {
        if (!canLeave()) return
        if (queued) await retry()
        if (pendingChanges() && !window.confirm('Sign out and discard unsaved changes on this device?')) return
        await onSignOut()
      }} onImport={legacy && !problem ? () => void importBrowser() : undefined}
      onPrevious={previous && !problem ? () => void importBrowser(true) : undefined} onRestore={backup => {
      if (!canLeave()) return
      update(() => backup)
      navigate(backup.decks.length ? 'study' : 'decks')
      close()
      notify('Library restored')
    }}/>}
    {modal?.kind === 'deck' && <DeckEditor deck={modal.deck} onSave={saveDeck} onClose={close} />}
    {modal?.kind === 'card' && <Suspense fallback={<div className="toast" role="status">Opening editor…</div>}>
      <CardEditor card={modal.card} deck={deck} onClose={close}
      onSave={(card, more) => saveCards([card], more)} onDelete={deletePrompt} onImport={() => setModal({ kind: 'import' })} />
    </Suspense>}
    {modal?.kind === 'import' && <ImportDialog deck={deck} onSave={cards => saveCards(cards)} onClose={close} />}
    {modal?.kind === 'delete-card' && <Confirm title="Delete card?" action="Delete card" onClose={close}
      message={'This will permanently remove “' + modal.card.front + '” from ' + deck.title + '.'}
      onConfirm={() => deleteCard(modal.card)} />}
    {modal?.kind === 'delete-deck' && <Confirm title="Delete deck?" action="Delete deck" onClose={close}
      message={'This will permanently remove ' + modal.deck.title + ' and its ' + countCards(modal.deck.cards.length) + '. Past quiz and test scores will stay in Progress.'}
      onConfirm={() => deleteDeck(modal.deck)} />}
    {message && !modal && <div role="status" className="toast">{message}</div>}
  </>
}
