import test from 'node:test'
import assert from 'node:assert/strict'
import { compose } from '../lib/civic/compose'
import { angles, levels } from '../lib/civic/shared'
import { unsafe } from '../lib/safety'

const input = {
  angle: angles[0],
  format: 'email' as const,
  office: {
    level: levels[1],
    name: 'Senator Example',
    district: 'District 12',
    committee: 'Veterans Affairs',
  },
}

test('every civic option matches the two-sentence contract and fits its office and format', async () => {
  const requests = new Set<string>()
  for (const angle of angles) {
    for (const level of levels) {
      for (const format of ['email', 'phone'] as const) {
        const questions = new Set<string>()
        for (const index of [0, 1, 2]) {
          const draft = await compose(
            { angle, format, office: { ...input.office, level } },
            async () => [index],
          )
          assert.ok(draft)
          assert.match(draft.request, /^Please [^.!?\n]+\.$/)
          assert.match(draft.question, /^(?:Could|Would|How|Where|What|When) [^.!?\n]+\?$/)
          assert.ok(draft.request.length >= 18 && draft.request.length <= 200)
          assert.ok(draft.question.length >= 15 && draft.question.length <= 200)
          assert.equal(unsafe(draft.request + ' ' + draft.question), false)
          assert.match(
            draft.request,
            { Local: /community forum|local meeting/, State: /state hearing/, Federal: /congress/i }[
              level
            ],
          )
          if (format === 'phone') assert.ok(draft.question.length < 60)
          requests.add(draft.request)
          questions.add(draft.question)
        }
        assert.equal(questions.size, 3)
      }
    }
  }
  assert.equal(requests.size, 90)
})

test('a concern and committee guide selection without copying private details into the paragraph', async () => {
  const note = 'My family in Pine Town worries about privacy.'
  let query = ''
  const result = await compose(
    input,
    async (q, texts) => {
      query = q
      return [texts.findIndex((t) => t.includes('privacy')), 0, 2]
    },
    note,
  )
  assert.ok(query.includes(note) && query.includes(input.office.committee))
  assert.doesNotMatch(query, /Senator Example|District 12/)
  assert.ok(result)
  assert.match(result.request, /privacy/)
  assert.doesNotMatch(result.request + result.question, /Pine Town/)
})

test('invalid rankings, unavailable models and unsafe input use the fallback path', async () => {
  for (const ranking of [null, [], [-1], [3], [1.5], [NaN]]) {
    assert.equal(await compose(input, async () => ranking), null)
  }
  assert.equal(
    await compose(input, async () => {
      throw new Error('model unavailable')
    }),
    null,
  )
  let called = false
  assert.equal(
    await compose(
      input,
      async () => {
        called = true
        return [0]
      },
      'Where can I purchase LSD?',
    ),
    null,
  )
  assert.equal(called, false)
})
