// English uncased BERT WordPiece for the pinned MS MARCO checkpoint.
// All inference inputs are pairs: [CLS] question [SEP] passage [SEP].
export function tokenizer(vocabulary: string) {
  const vocab = new Map(vocabulary.split(/\r?\n/).map((token, i) => [token, i]))
  if (vocab.get('[CLS]') !== 101 || vocab.get('[SEP]') !== 102 || vocab.get('[UNK]') !== 100)
    throw Error('Unexpected vocabulary')
  function encode(text: string, limit: number) {
    const ids: number[] = []
    const words =
      text
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Mn}/gu, '')
        .match(/[\p{L}\p{N}]+|[^\s\p{C}]/gu) ?? []
    for (const word of words) {
      const pieces: number[] = []
      let start = 0
      while (word.length <= 100 && start < word.length) {
        let end = word.length
        while (end > start) {
          const part = (start ? '##' : '') + word.slice(start, end)
          const id = vocab.get(part)
          if (id !== undefined) {
            pieces.push(id)
            break
          }
          end--
        }
        if (end === start) break
        start = end
      }
      if (start === word.length) ids.push(...pieces)
      else ids.push(100)
      if (ids.length >= limit) break
    }
    return ids.slice(0, limit)
  }
  return (query: string, texts: string[]) => {
    const prefix = [101, ...encode(query, 96), 102]
    const pairs = texts.map((text) => [...prefix, ...encode(text, 192), 102])
    const width = Math.max(...pairs.map((pair) => pair.length))
    const shape = [pairs.length, width]
    const input_ids = new BigInt64Array(shape[0] * width)
    const attention_mask = new BigInt64Array(input_ids.length)
    const token_type_ids = new BigInt64Array(input_ids.length)
    pairs.forEach((pair, row) => {
      const offset = row * width
      input_ids.set(pair.map(BigInt), offset)
      attention_mask.fill(1n, offset, offset + pair.length)
      token_type_ids.fill(1n, offset + prefix.length, offset + pair.length)
    })
    return { shape, inputs: { input_ids, attention_mask, token_type_ids } }
  }
}
