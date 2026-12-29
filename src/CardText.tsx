import { parseCardLine } from './cardLists'
import './cardText.css'

// A card can appear inside a heading, button or paragraph. Keep the markup
// phrasing-only and use a separate marker column so wrapped lines stay aligned.
export function CardText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/)
  const items = lines.map(parseCardLine)
  if (!items.some(Boolean)) return text
  const digits = items.reduce((max, item) => Math.max(max, String(item?.number ?? 1).length), 1)

  return <span className="card-lines" dir="auto">
    {items.map((item, index) => item ? (
      <span key={index} className="card-line"
        style={{ paddingInlineStart: item.depth ? 'min(' + item.depth * 1.4 + 'em, 35%)' : undefined }}>
        <span className="card-marker" style={{ minWidth: item.kind === 'number' ? digits + .5 + 'ch' : undefined }}>
          {item.kind === 'number' ? item.number + '. ' : '• '}
        </span>
        <span>{item.text}</span>
      </span>
    ) : <span key={index}>{lines[index] || <br />}</span>)}
  </span>
}
