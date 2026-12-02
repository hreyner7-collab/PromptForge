export interface DiffToken {
  type: 'same' | 'add' | 'del'
  text: string
}

export function diffWords(original: string, enhanced: string): DiffToken[] {
  const a = original.split(/(\s+)/)
  const b = enhanced.split(/(\s+)/)

  // Guard against huge inputs (O(n*m) LCS cap)
  if (a.length * b.length > 120000) {
    return [
      { type: 'del', text: original },
      { type: 'add', text: enhanced },
    ]
  }

  const m = a.length
  const n = b.length
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]
    }
  }

  const tokens: DiffToken[] = []
  let i = 0
  let j = 0
  const push = (type: DiffToken['type'], text: string) => {
    if (!text) return
    const last = tokens[tokens.length - 1]
    if (last && last.type === type) last.text += text
    else tokens.push({ type, text })
  }

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      push('same', a[i])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push('del', a[i])
      i++
    } else {
      push('add', b[j])
      j++
    }
  }
  while (i < m) push('del', a[i++])
  while (j < n) push('add', b[j++])
  return tokens
}
