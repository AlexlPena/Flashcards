import { baseKeymap, chainCommands } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { inputRules, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import { Schema, Slice, type Node, type NodeType } from 'prosemirror-model'
import { bulletList, liftListItem, listItem, orderedList, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { AllSelection, EditorState, TextSelection, type Command } from 'prosemirror-state'
import { parseCardLine } from './cardLists.ts'

// The editor only accepts text, paragraphs and lists. No HTML is stored on a card.
const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'text*', group: 'block', parseDOM: [{ tag: 'p' }, { tag: 'div' }], toDOM: () => ['p', 0] },
    text: {},
    bullets: { ...bulletList, group: 'block', content: 'item+' },
    numbers: { ...orderedList, group: 'block', content: 'item+' },
    item: { ...listItem, content: 'paragraph block*' },
  },
})
const { paragraph, bullets, numbers, item } = schema.nodes

function line(text: string) {
  return paragraph.create(null, text ? schema.text(text) : undefined)
}

export function listDocument(value: string) {
  const rows = value.split(/\r?\n/).map(text => ({ text, marker: parseCardLine(text) }))
  let index = 0

  function readList(): Node {
    const start = rows[index].marker!
    const items: Node[] = []
    while (index < rows.length) {
      const marker = rows[index].marker
      if (!marker || marker.depth !== start.depth || marker.kind !== start.kind) break
      if (marker.kind === 'number' && marker.number !== start.number + items.length) break
      const blocks = [line(marker.text)]
      index++
      while ((rows[index]?.marker?.depth ?? -1) > start.depth) blocks.push(readList())
      items.push(item.create(null, blocks))
    }
    return start.kind === 'number' ? numbers.create({ order: start.number }, items) : bullets.create(null, items)
  }

  const blocks: Node[] = []
  while (index < rows.length) {
    blocks.push(rows[index].marker ? readList() : line(rows[index++].text))
  }
  return schema.topNodeType.create(null, blocks)
}

export function cardText(doc: Node) {
  const lines: string[] = []
  function write(node: Node, level: number) {
    if (node.type === paragraph) {
      lines.push(node.textContent)
      return
    }
    node.forEach((child, _, i) => {
      const prefix = node.type === numbers ? (node.attrs.order + i) + '. ' : '• '
      lines.push('  '.repeat(level) + prefix + child.firstChild!.textContent)
      for (let j = 1; j < child.childCount; j++) write(child.child(j), level + 1)
    })
  }
  doc.forEach(block => write(block, 0))
  return lines.join('\n')
}

function textSelection(state: EditorState) {
  if (!(state.selection instanceof AllSelection)) return state
  const sel = TextSelection.between(state.selection.$from, state.selection.$to)
  return state.apply(state.tr.setSelection(sel))
}

export function activeList(state: EditorState) {
  const { $from, $to } = textSelection(state).selection
  for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
    const type = $from.node(depth).type
    if (type === bullets || type === numbers) return { type, pos: $from.before(depth), depth }
  }
}

function toggle(type: NodeType): Command {
  return (current, dispatch) => {
    const state = textSelection(current)
    const list = activeList(state)
    if (!list) return wrapInList(type)(state, dispatch)
    if (list.type === type) return liftListItem(item)(state, dispatch)
    dispatch?.(state.tr.setNodeMarkup(list.pos, type).scrollIntoView())
    return true
  }
}

export const bullet = toggle(bullets)
export const number = toggle(numbers)
export const outdent = liftListItem(item)
export const indent: Command = (state, dispatch) =>
  (activeList(state)?.depth ?? Infinity) < 13 && sinkListItem(item)(state, dispatch)

const exitEmpty: Command = (state, dispatch) =>
  state.selection.empty && !state.selection.$from.parent.content.size && outdent(state, dispatch)

export const enter = chainCommands(splitListItem(item), exitEmpty, baseKeymap.Enter)

const plugins = [
  history(),
  inputRules({ rules: [
    wrappingInputRule(/^[ \t]*[-•][ \u00a0]$/, bullets),
    wrappingInputRule(/^[ \t]*1\.[ \u00a0]$/, numbers),
  ] }),
  keymap({
    Enter: enter, 'Shift-Enter': enter, Tab: indent, 'Shift-Tab': outdent,
    Backspace: chainCommands(undoInputRule, baseKeymap.Backspace),
    'Mod-z': undo, 'Mod-y': redo, 'Mod-Shift-z': redo,
    'Mod-Shift-8': bullet, 'Mod-Shift-7': number,
  }),
  keymap(baseKeymap),
]

export function createEditorState(value: string) {
  return EditorState.create({ doc: listDocument(value), plugins })
}

export function listPaste(text: string) {
  if (text.split(/\r?\n/).some(row => parseCardLine(row))) {
    return Slice.maxOpen(listDocument(text).content)
  }
}
