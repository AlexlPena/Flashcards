import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  Atom, BookOpen, Brain, Calculator, Check, CodeXml, Globe2, Languages, Leaf,
  Music2, Palette, Star, X, type LucideIcon,
} from 'lucide-react'
import type { Deck } from './model'

const icons: Record<string, LucideIcon> = {
  book: BookOpen, globe: Globe2, languages: Languages, orbit: Atom, brain: Brain,
  math: Calculator, leaf: Leaf, music: Music2, code: CodeXml, art: Palette,
}

export const themes = Object.keys(icons)

export function Cover({ theme }: { theme: string }) {
  const Icon = icons[theme] || BookOpen
  return <span className={'cover cover-' + theme}><Icon /></span>
}

export function countCards(n: number) {
  return n + (n === 1 ? ' card' : ' cards')
}

export function IconButton({ label, children, className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" title={label} aria-label={label}
    className={'icon-btn ' + className} {...props}>{children}</button>
}

export function StarButton({ active, onClick }: { active: boolean, onClick: () => void }) {
  return <IconButton label={active ? 'Unstar card' : 'Star card'} aria-pressed={active}
    className={active ? 'gold' : ''} onClick={onClick}><Star fill={active ? 'currentColor' : 'none'} /></IconButton>
}

export function Dialog({ title, onClose, children, large = false }: {
  title: string, onClose: () => void, children: ReactNode, large?: boolean,
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const initial = el.querySelector<HTMLElement>('[data-initial]')
    initial?.focus()
    return () => el.close()
  }, [])
  return <dialog ref={dialog} className={large ? 'large' : ''} aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-in">
      <div className="dialog-title">
        <h2 id="dialog-title">{title}</h2>
        <IconButton label="Close" onClick={onClose}><X /></IconButton>
      </div>
      {children}
    </div>
  </dialog>
}

export function Popup({ button, children, align = 'right' }: {
  button: (props: { 'aria-expanded': boolean, onClick: () => void }) => ReactNode,
  children: (close: () => void) => ReactNode, align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const parent = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!parent.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setOpen(false)
      parent.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div ref={parent} className="popup">
    {button({ 'aria-expanded': open, onClick: () => setOpen(v => !v) })}
    {open && <div className={'menu ' + align}>{children(() => setOpen(false))}</div>}
  </div>
}

export function DeckItem({ deck, active, choose }: { deck: Deck, active: boolean, choose: () => void }) {
  return <button className="deck-choice" onClick={choose}>
    <Cover theme={deck.theme} />
    <span>{deck.title}<small>{countCards(deck.cards.length)}</small></span>
    {active && <Check className="accent" />}
  </button>
}

export function downloadBackup(contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'flashcards-' + new Date().toISOString().slice(0, 10) + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
}
