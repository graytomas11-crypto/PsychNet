import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tokenizer } from '../lib/ai/tokens'
import { validOrder } from '../lib/ai/rank'

test('WordPiece encodes case, accents, segment IDs and masked padding', () => {
  const encode = tokenizer(readFileSync('data/ai/vocab.txt', 'utf8'))
  const { inputs, shape } = encode('Héllo', ['World!', 'hello'])
  assert.deepEqual(shape, [2, 6])
  assert.deepEqual(
    [...inputs.input_ids].map(Number),
    [101, 7592, 102, 2088, 999, 102, 101, 7592, 102, 7592, 102, 0],
  )
  assert.deepEqual([...inputs.token_type_ids].map(Number), [0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0])
  assert.deepEqual([...inputs.attention_mask].map(Number), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0])
  assert.equal(encode('hello '.repeat(1000), ['world '.repeat(1000)]).shape[1], 291)
  assert.throws(() => tokenizer('wrong model'))
})

test('a model can only reorder real choices', () => {
  assert.ok(validOrder([2, 0, 1], 3))
  for (const order of [[0, 0], [0], [0, 2], [-1, 1], [0.5, 1], ['0', 1], [NaN, 1], null, 'invented'])
    assert.equal(validOrder(order, 2), false)
})
