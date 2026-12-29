import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { IndentDecrease, IndentIncrease, List, ListOrdered } from 'lucide-react'
import type { Command } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { activeList, bullet, cardText, createEditorState, enter, indent, listPaste, number, outdent } from './listEditor'
import { IconButton } from './ui'
import 'prosemirror-view/style/prosemirror.css'
import './listField.css'

type Props = {
  side: 'Front' | 'Back'
  value: string
  onChange: (value: string) => void
  field?: RefObject<EditorView | null>
  children?: ReactNode
}

export function ListField({ side, value, onChange, field, children }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const local = useRef<EditorView | null>(null)
  const editor = field ?? local
  const last = useRef(value)
  const [tools, setTools] = useState({ list: '', indent: false, outdent: false })
  const placeholder = side === 'Front' ? 'Question or term' : 'Answer or definition'

  useLayoutEffect(() => {
    function syncButtons(view: EditorView) {
      const { state } = view
      const list = activeList(state)?.type.name || ''
      setTools({ list, indent: !!list && indent(state), outdent: !!list && outdent(state) })
    }
    const view = new EditorView(host.current!, {
      state: createEditorState(last.current),
      attributes: {
        role: 'textbox', 'aria-label': side, 'aria-multiline': 'true', 'aria-required': 'true',
        'aria-placeholder': placeholder, 'data-placeholder': placeholder,
        ...(side === 'Front' && { 'data-initial': '' }),
      },
      handlePaste(view, event) {
        const slice = listPaste(event.clipboardData?.getData('text/plain') ?? '')
        if (!slice) return false
        view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView())
        return true
      },
      handleDOMEvents: {
        // Some virtual keyboards report a paragraph insertion without a keydown.
        beforeinput(view, event) {
          if (event.inputType !== 'insertParagraph' || !event.cancelable || event.isComposing) return false
          if (!enter(view.state, view.dispatch, view)) return false
          event.preventDefault()
          return true
        },
      },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr))
        if (tr.docChanged) {
          last.current = cardText(view.state.doc)
          onChange(last.current)
        }
        syncButtons(view)
      },
    })
    editor.current = view
    syncButtons(view)
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [side, placeholder, editor, onChange])

  // Swapping sides and "Save & add another" must reset the undo history as well.
  useLayoutEffect(() => {
    if (value === last.current || !editor.current) return
    last.current = value
    const state = createEditorState(value)
    editor.current.updateState(state)
    setTools({ list: activeList(state)?.type.name || '', indent: indent(state), outdent: outdent(state) })
  }, [value, editor])

  function apply(command: Command) {
    const view = editor.current!
    command(view.state, view.dispatch, view)
    view.focus()
  }

  return <div className="list-field">
    <div className="field-heading">
      <span onClick={() => editor.current?.focus()}>{side}</span>
      <div className="format-actions" role="group" aria-label={side + ' formatting'}
        onMouseDown={event => event.preventDefault()}>
        <IconButton label={side + ' bulleted list'} aria-pressed={tools.list === 'bullets'}
          onClick={() => apply(bullet)}><List /></IconButton>
        <IconButton label={side + ' numbered list'} aria-pressed={tools.list === 'numbers'}
          onClick={() => apply(number)}><ListOrdered /></IconButton>
        <IconButton label={side + ' decrease indent'} disabled={!tools.outdent}
          onClick={() => apply(outdent)}><IndentDecrease /></IconButton>
        <IconButton label={side + ' increase indent'} disabled={!tools.indent}
          onClick={() => apply(indent)}><IndentIncrease /></IconButton>
        {children}
      </div>
    </div>
    <div ref={host} />
  </div>
}
