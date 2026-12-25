export const spoken = (text) =>
  text
    .replace(/\[[^\]\n]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
export const count = (text) => spoken(text).split(/\s+/).filter(Boolean).length
export const pad = (n) => String(n).padStart(2, '0')
export function time(sec) {
  return pad(Math.floor(sec / 60)) + ':' + pad(Math.floor(sec % 60))
}
export const slug = (text) =>
  text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'Voiceover'
const entities = {
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  lrm: '\u200e',
  rlm: '\u200f',
  quot: '"',
  apos: "'",
}
function subtitleText(text) {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot|apos);/g, (_, key) => entities[key])
}
export function parse(input, mode = 'paragraph') {
  const source = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const subs = /^(?:WEBVTT|(?:\d+\n)?(?:\d+:)?\d\d:\d\d[,.]\d+\s*-->)/.test(source)
  let parts = [],
    pendingTitle = '',
    pendingNote = '',
    pendingCues = []
  for (let group of source.split(/\n[ \t]*\n+|\n(?=#{1,6}\s)/)) {
    let title = pendingTitle,
      note = pendingNote
    if (subs) {
      if (!group.includes('-->')) continue
      group = subtitleText(group.slice(group.indexOf('-->')).split('\n').slice(1).join(' '))
    }
    let lines = group
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    while (lines.length && /^(#{1,6}|>)\s+/.test(lines[0])) {
      const line = lines.shift()
      if (line[0] === '#') title = line.replace(/^#+\s+/, '')
      else note = line.substring(1).trim()
    }
    let text = lines
      .join('\n')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .trim()
    if (!spoken(text)) {
      if (text) pendingCues.push(text)
      pendingTitle = title
      pendingNote = note
      continue
    }
    pendingTitle = ''
    pendingNote = ''
    let blocks = [text]
    if (mode === 'line') blocks = text.split('\n')
    if (mode === 'short') {
      const sentences =
        typeof Intl.Segmenter === 'function'
          ? [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)].map(
              (s) => s.segment,
            )
          : text.split(/(?<=[.!?])\s+/)
      blocks = []
      for (let sentence of sentences) {
        if (count(sentence) > 30) {
          let w = sentence.trim().split(/\s+/)
          while (w.length > 26) {
            let k = w.slice(0, 24).findLastIndex((t) => /[,;:]$/.test(t))
            blocks.push(w.splice(0, k >= 9 ? k + 1 : 21).join(' '))
          }
          blocks.push(w.join(' '))
        } else if (blocks.length && count(blocks.at(-1) + ' ' + sentence) <= 23)
          blocks[blocks.length - 1] += ' ' + sentence
        else blocks.push(sentence)
      }
    }
    for (let [i, txt] of blocks.entries()) {
      if (!spoken(txt)) {
        if (parts.length) parts.at(-1).text += '\n' + txt.trim()
        else pendingCues.push(txt.trim())
        continue
      }
      parts.push({
        title: title ? title + (i ? ' · ' + (i + 1) : '') : '',
        note,
        text: [...pendingCues.splice(0), txt.trim()].join('\n'),
        takes: [],
        choice: 0,
      })
    }
  }
  if (parts.length && pendingCues.length) parts.at(-1).text += '\n' + pendingCues.join('\n')
  return parts
}
export function makeProject(name, parts) {
  return { name: name.trim() || 'Untitled script', parts, id: crypto.randomUUID(), at: 0 }
}
