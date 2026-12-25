import { zipSync } from 'fflate'
import { pad, slug } from './script.js'
export const rate = 48000
export const minTakeSeconds = 0.08
export function wav(arrays, gap = 0) {
  const silence = Math.round(rate * gap)
  const frames = arrays.reduce((n, a) => n + a.length, 0) + Math.max(0, arrays.length - 1) * silence
  const buf = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(buf)
  function ascii(index, str) {
    for (let j = 0; j < str.length; j++) view.setUint8(index + j, str.charCodeAt(j))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + 2 * frames, true)
  ascii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, 2 * rate, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, frames * 2, true)
  let offset = 44
  for (const a of arrays) {
    for (let i = 0; i < a.length; i++) {
      const edge = Math.min(1, i / 96, (a.length - 1 - i) / 96)
      view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, a[i])) * edge * 32767), true)
      offset += 2
    }
    offset += silence * 2
  }
  return new Uint8Array(buf)
}
export async function decode(blob) {
  const context = new OfflineAudioContext(1, 1, rate)
  const buffer = await context.decodeAudioData(await blob.arrayBuffer())
  const samples = buffer.getChannelData(0).slice()
  for (let c = 1; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < samples.length; i++) samples[i] += channel[i]
  }
  if (buffer.numberOfChannels > 1)
    for (let i = 0; i < samples.length; i++) samples[i] /= buffer.numberOfChannels
  if (samples.length < rate * minTakeSeconds) throw Error('Take too short. Try reading the line again.')
  return { samples, start: 0, end: samples.length / rate }
}
export const crop = (t) => t.samples.subarray(Math.round(rate * t.start), Math.round(rate * t.end))
export function mix(project, gap, zip = false) {
  const takes = [],
    files = {}
  project.parts.forEach((p, i) => {
    if (!p.takes.length) return
    const samples = crop(p.takes[p.choice])
    if (zip) files[pad(i + 1) + '-' + slug(p.title || 'part') + '.wav'] = wav([samples])
    else takes.push(samples)
  })
  if (zip) return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
  return new Blob([wav(takes, gap)], { type: 'audio/wav' })
}
export function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 45000)
}
