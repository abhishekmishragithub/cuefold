import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, count, spoken } from '../src/script.js'
import { wav, mix, rate } from '../src/audio.js'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
test('Silent cues stay outside word count', () => {
  const parts = parse(readFileSync('examples/story.txt', 'utf8'))
  assert.equal(parts.length, 5)
  assert.equal(parts[0].title, 'The hook')
  assert.equal(parts[0].note, 'Curious, like a secret')
  assert.equal(count(parts[0].text), 13)
  assert.equal(spoken('Before [pause for two seconds] after'), 'Before after')
})
test('Subtitle timestamps, headers, tags and sequence numbers are omitted', () => {
  for (const prefix of ['WEBVTT\n\n', '1\r\n']) {
    const parts = parse(
      prefix +
        '00:00:00.500 --> 00:00:01.300\n<i>Hello</i>\nthere\n\n2\n00:00:01,301 --> 00:00:03,200\nGoodbye',
    )
    assert.deepEqual(
      parts.map((p) => p.text),
      ['Hello there', 'Goodbye'],
    )
  }
})
test('Markdown and line modes', () => {
  const p = parse('# First\n\n> Softly\n**Hello**\n[beat]\nWorld', 'line')
  assert.equal(p[0].note, 'Softly')
  assert.equal(p[0].title, 'First')
  assert.equal(p[0].text, 'Hello\n[beat]')
  assert.equal(p[1].text, 'World')
  assert.equal(parse('word '.repeat(70), 'short').length, 4)
})
test('Silent gap is exact in a two-part WAV', () => {
  const wave = wav([new Float32Array(500), new Float32Array(400)], 0.5)
  assert.equal(new DataView(wave.buffer).getUint32(24, true), 48000)
  assert.equal(wave.length, 44 + (900 + rate / 2) * 2)
})
test('ZIP exports the chosen trimmed takes in script order, skipping empty parts', async () => {
  const project = { parts: parse('Unrecorded\n\nReady') }
  const take = { start: 0.25, end: 1, samples: new Float32Array(rate) }
  Object.assign(project.parts[1], { takes: [{ ...take, start: 0 }, take], choice: 1 })
  const files = unzipSync(new Uint8Array(await mix(project, 1, true).arrayBuffer()))
  assert.deepEqual(Object.keys(files), ['02-part.wav'])
  assert.equal(files['02-part.wav'].length, 44 + rate * 0.75 * 2)
})
test('Keep silent directions around paragraphs and at the start of a line-split script', () => {
  const parts = parse('[Smile]\n\n# Intro\nHello!\n\n[Breath]\n\nGoodbye.\n\n[Wait]')
  assert.deepEqual(
    parts.map((p) => p.text),
    ['[Smile]\nHello!', '[Breath]\nGoodbye.\n[Wait]'],
  )
  assert.equal(parts[0].title, 'Intro')
  assert.equal(parse('[Softly]\nHi', 'line')[0].text, '[Softly]\nHi')
  assert.equal(parse('[Softly]').length, 0)
})
test('Decode subtitle entities once, preserving literal angle brackets and plain text', () => {
  const [p] = parse(
    'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n<v Lee>Hello &amp; welcome &lt;here&gt; &amp;lt;',
  )
  assert.equal(p.text, 'Hello & welcome <here> &lt;')
  assert.equal(parse('Regular &amp; script')[0].text, 'Regular &amp; script')
})
