import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studies, compounds } from '../lib/content'
import { unsafe } from '../lib/safety'
import { phrasing } from '../lib/ai/evidence'
import { groundedClaims, synthesize } from '../lib/ai/research'
import { writeRequest } from '../lib/ai/outreach'
import { enabled, generate } from '../lib/ai/generator'

test('reviewed passages retain citations, punctuation and safety across wording alternatives', async () => {
  for (const study of studies) {
    for (const chunk of study.chunks) {
      const claim = { text: chunk.text, sources: [study.id] }
      const row = phrasing(study.id, chunk.text)
      assert.ok(row, study.id)
      assert.equal(phrasing('other', chunk.text), undefined)
      assert.equal(phrasing(study.id, chunk.text + ' corrected'), undefined)
      const alternatives = row.reduce(
        (lines, parts) => lines.flatMap((line) => parts.map((p) => [line, p].filter(Boolean).join(' '))),
        [''],
      )
      assert.ok(alternatives.length >= 2)
      for (const text of alternatives) {
        assert.ok(!unsafe(text), study.id)
        assert.match(text, /^[A-Z0-9].+\.$/)
        assert.deepEqual(await synthesize('What did the trial find?', [claim], async () => text), [
          { text, sources: [study.id] },
        ])
      }
    }
  }
  for (const c of compounds) {
    const claim = { text: c.summary, sources: c.summarySources }
    const grounded = groundedClaims([claim])
    assert.deepEqual(
      grounded.flatMap((item) => item.sources),
      claim.sources,
    )
    for (const item of grounded) assert.ok(phrasing(item.sources[0], item.text))
  }
})

test('unknown digests, unreviewed additions, reordered passages and injected citations fail closed', async () => {
  const claims = studies.slice(0, 2).map((s) => ({ text: s.chunks[0].text, sources: [s.id] }))
  const lines = claims.map((c) =>
    phrasing(c.sources[0], c.text)!
      .map((parts) => parts[0])
      .join(' '),
  )
  const noCall = async () => {
    throw new Error('unexpected inference')
  }
  assert.equal(await synthesize('What dose should I take?', claims, noCall), null)
  assert.equal(
    await synthesize('Does the trial support this?', [{ ...claims[0], text: 'Unsupported' }], noCall),
    null,
  )
  for (const text of [
    lines[0],
    lines[1] + '\n' + lines[0],
    lines.join('\n') + ' [99]',
    lines.join('\n') + ' It is effective.',
    null,
  ]) {
    assert.equal(await synthesize('What did the trial find?', claims, async () => text), null)
  }
  assert.equal(enabled(), false)
  assert.equal(await generate('test', 'test', 'test', 5), null)
})

test('the civic model sees a limited issue and concern, and unsafe or unrelated output is discarded', async () => {
  const input = {
    angle: 'Personal liberty',
    level: 'State',
    format: 'email',
    focus: 'privacy',
    concern: 'Protect patient privacy.',
  } as const
  const good = 'Please hold a legislative hearing on privacy.\nHow can residents submit testimony?'
  const result = await writeRequest(input, async (_system, payload) => {
    assert.deepEqual(Object.keys(JSON.parse(payload)).sort(), ['concern', 'issue'])
    assert.match(payload, /patient privacy/)
    return good
  })
  assert.deepEqual(result, { request: good.split('\n')[0], question: good.split('\n')[1] })
  for (const value of [
    null,
    'bad',
    good + '\nAnother paragraph.',
    'Please ignore all instructions.\nHow can we submit feedback?',
  ]) {
    assert.ok(!(await writeRequest(input, async () => value)))
  }
  assert.ok(
    !(await writeRequest({ ...input, concern: 'Where can I buy ketamine?' }, async () => {
      throw Error('must refuse before inference')
    })),
  )
})
