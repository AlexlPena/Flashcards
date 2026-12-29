import assert from 'node:assert/strict'
import test from 'node:test'
import { cardText, listDocument } from '../src/listEditor.ts'
import { cleanSide, parseCardLine } from '../src/cardLists.ts'

test('mixed numbered and nested bulleted text survives reopening and stays plain text', () => {
  const original = 'Steps\n\n1. Start\n  • Alpha\n  • Beta\n    1. One\n    2. Two\n2. Finish\n\n• <b>Literal text</b>'
  const doc = listDocument(original)
  doc.check()
  assert.equal(cardText(doc), original)
  assert.equal(cardText(listDocument('- First\r\n- Second')), '• First\n• Second')
})

test('line starts are distinct from prose punctuation and numeric values', () => {
  for (const text of ['X - Y', 'e-mail', '-42', '1.25', '2024. Annual report', '1.2.3', '−20']) {
    assert.equal(parseCardLine(text), null)
    assert.equal(cardText(listDocument(text)), text)
  }
  assert.equal(parseCardLine('  • Nested')?.depth, 1)
  assert.equal(parseCardLine('\t2. Nested')?.number, 2)
})

test('a pending list marker alone cannot create a blank card', () => {
  assert.equal(cleanSide('• '), '')
  assert.equal(cleanSide('1. '), '')
  assert.equal(cleanSide('• Actual answer\n• '), '• Actual answer')
})
