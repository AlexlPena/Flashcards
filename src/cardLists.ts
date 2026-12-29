// A list is stored in the same plain-text field as any other card. Each
// indentation level is two spaces. Keep minus signs, dates and decimals literal.
export function parseCardLine(line: string) {
  const match = /^([ \t]*)(?:([•-])|([1-9]\d{0,2})\.)[ \t\u00a0](.*)$/.exec(line)
  if (!match) return null
  const depth = Math.min(6, Math.floor(match[1].replaceAll('\t', '  ').length / 2))
  return {
    kind: match[2] ? 'bullet' as const : 'number' as const,
    depth, number: Number(match[3] || 1), text: match[4],
  }
}

// An empty item produced by pressing Enter at the end is a typing affordance.
export function cleanSide(value: string) {
  return value.split('\n').filter(line => {
    const item = parseCardLine(line)
    return !item || item.text.trim()
  }).join('\n').trim()
}
