// One row per region. A cut is the inclusive upper bound of a class.
function check(ok, message) {
  if (!ok) throw new RangeError(message)
}
function integer(v, lo, hi, label) {
  check(Number.isSafeInteger(v) && v >= lo && v <= hi, label)
}
export function validate(x) {
  check(
    x &&
      typeof x === 'object' &&
      !Array.isArray(x) &&
      Object.keys(x).length === 3 &&
      Object.keys(x).sort().join(',') === 'classes,minimum,rows',
    'classes, minimum, rows',
  )
  integer(x.classes, 2, 8, 'classes (2–8)')
  integer(x.minimum, 1, 160, 'minimum (1–160)')
  check(Array.isArray(x.rows) && x.rows.length >= 2 && x.rows.length <= 160, 'rows (2–160)')
  const ids = new Set()
  for (const [i, row] of x.rows.entries()) {
    const label = 'row ' + (i + 1)
    check(Array.isArray(row) && row.length === 3, label)
    const [id, a, b] = row
    check(
      typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,19}$/.test(id) && !ids.has(id),
      label + ' · ID',
    )
    ids.add(id)
    integer(a, -1000000, 1000000, label + ' · A')
    integer(b, -1000000, 1000000, label + ' · B')
  }
}
export function decode(bytes) {
  check(bytes.byteLength <= 65536, '64 KiB')
  const text = new TextDecoder('utf8', { fatal: true }).decode(bytes)
  const x = JSON.parse(text)
  validate(x)
  // Only three object keys, integer numeric literals and alphanumeric IDs.
  const stripped = text.replace(/"(?:[^"\\]|\\.)*"/g, '')
  check(
    stripped.split(':').length === 4 && !/[.eE]/.test(stripped),
    'unique keys and integer literals',
  )
  return x
}
export function fromCSV(text, classes, minimum) {
  check(typeof text === 'string' && new TextEncoder().encode(text).length <= 65536, '64 KiB')
  const lines = text.trim().split(/\r?\n/)
  if (/^id,a,b$/i.test(lines[0])) lines.shift()
  const rows = lines.map((line, i) => {
    const a = line.split(',').map((v) => v.trim())
    check(a.length === 3 && a.slice(1).every((v) => /^-?\d+$/.test(v)), 'row ' + (i + 1))
    return [a[0], +a[1], +a[2]]
  })
  const x = { classes, minimum, rows }
  validate(x)
  return x
}
function gcd(a, b) {
  while (b) [a, b] = [b, a % b]
  return a
}
function rational(a, b) {
  const d = gcd(a, b)
  return a / d + '/' + b / d
}
export function number(s) {
  const [a, b] = s.split('/')
  return Number(a) / Number(b)
}
export function difference(a, b) {
  const [u, v] = a.split('/').map(BigInt),
    [w, z] = b.split('/').map(BigInt)
  check(u * z >= w * v, 'negative regret')
  return rational(u * z - w * v, v * z)
}
export function band(cuts, value) {
  let i = 0
  while (i < cuts.length && value > cuts[i]) i++
  return i
}
function prepare(x, minimum) {
  validate(x)
  const { rows, classes: k } = x
  const vals = [...new Set(rows.flatMap(([, a, b]) => [a, b]))].sort((a, b) => a - b),
    n = vals.length
  if (n < k || minimum * k > rows.length) return null
  const ranks = new Map(vals.map((v, i) => [v, i]))
  const A = Array(n + 1).fill(0),
    B = A.slice(),
    sum = A.slice(),
    square = A.slice()
  for (const [, a, b] of rows) {
    A[ranks.get(a) + 1]++
    B[ranks.get(b) + 1]++
  }
  for (let j = 1; j <= n; j++) {
    const v = vals[j - 1],
      w = A[j] + B[j]
    sum[j] = sum[j - 1] + v * w
    square[j] = square[j - 1] + v * v * w
    A[j] += A[j - 1]
    B[j] += B[j - 1]
  }
  // A common scale keeps every segment and all DP comparisons integral.
  let scale = 1n
  for (let i = 2n; i <= BigInt(2 * rows.length); i++) scale = (scale / gcd(scale, i)) * i
  const factors = Array.from({ length: 2 * rows.length + 1 }, (_, i) =>
    i ? scale / BigInt(i) : 0n,
  )
  const matrix = () => Array.from({ length: n + 1 }, () => Array(n + 1).fill(null))
  const cost = matrix()
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j <= n; j++) {
      const a = A[j] - A[i],
        b = B[j] - B[i]
      if (a < minimum || b < minimum) continue
      const s = BigInt(sum[j] - sum[i])
      cost[i][j] = BigInt(square[j] - square[i]) * scale - s * s * factors[a + b]
    }
  const table = () => Array.from({ length: k + 1 }, () => Array(n + 1).fill(null))
  const F = table(),
    left = table()
  F[0][0] = 0n
  for (let t = 1; t <= k; t++)
    for (let i = t - 1; i < n; i++) {
      const before = F[t - 1][i]
      if (before === null) continue
      for (let j = i + 1; j <= n; j++) {
        const c = cost[i][j]
        if (c === null) continue
        const value = before + c
        if (F[t][j] === null || value < F[t][j]) {
          F[t][j] = value
          left[t][j] = i
        }
      }
    }
  if (F[k][n] === null) return null
  function prefix(t, j) {
    const result = []
    while (t > 0) {
      result.push(j)
      j = left[t--][j]
    }
    return result.reverse()
  }
  const format = (ends, c) => ({
    cuts: ends.slice(0, -1).map((j) => vals[j - 1]),
    cost: rational(c, scale),
  })
  const best = format(prefix(k, n), F[k][n])
  return { best, n, k, table, F, cost, prefix, format, matrix, ranks }
}
export function pooled(x) {
  return prepare(x, 0)?.best ?? null
}
function cheaper(a, b) {
  return b && (!a || b.value < a.value) ? b : a
}
export function solve(x) {
  validate(x)
  const ctx = prepare(x, x.minimum)
  if (!ctx) return { best: null, alternatives: [] }
  const { best, n, k, table, F, cost, prefix, format, matrix, ranks } = ctx
  const G = table(),
    right = table()
  G[0][n] = 0n
  for (let t = 1; t <= k; t++)
    for (let j = n - t + 1; j > 0; j--) {
      if (G[t - 1][j] === null) continue
      for (let i = 0; i < j; i++) {
        if (cost[i][j] === null) continue
        const value = cost[i][j] + G[t - 1][j]
        if (G[t][i] === null || value < G[t][i]) {
          G[t][i] = value
          right[t][i] = j
        }
      }
    }
  function suffix(t, i) {
    const ends = []
    while (t > 0) {
      i = right[t--][i]
      ends.push(i)
    }
    return ends
  }
  // split[j] is the cheapest complete legend using boundary j.
  const split = Array(n).fill(null)
  for (let j = 1; j < n; j++)
    for (let t = 1; t < k; t++) {
      if (F[t][j] !== null && G[k - t][j] !== null)
        split[j] = cheaper(split[j], { value: F[t][j] + G[k - t][j], j, t })
    }
  // cover[l][h] stores the cheapest complete legend with one bin covering
  // both ranks l and h. Extend exact bin candidates via rectangle minima.
  const cover = matrix()
  for (let l = 0; l < n; l++)
    for (let h = n - 1; h >= l; h--) {
      const j = h + 1,
        c = cost[l][j]
      let pick = cheaper(l ? cover[l - 1][h] : null, cover[l][h + 1])
      if (c !== null)
        for (let t = 0; t < k; t++) {
          const a = F[t][l],
            b = G[k - t - 1][j]
          if (a === null || b === null) continue
          const value = a + c + b
          if (!pick || value < pick.value) pick = { value, i: l, j, t }
        }
      cover[l][h] = pick
    }
  const alternatives = x.rows.map(([, a, b]) => {
    const l = ranks.get(Math.min(a, b)),
      h = ranks.get(Math.max(a, b))
    if (band(best.cuts, a) !== band(best.cuts, b)) {
      const w = cover[l][h]
      return w ? format([...prefix(w.t, w.i), w.j, ...suffix(k - w.t - 1, w.j)], w.value) : null
    }
    let w = null
    for (let j = l + 1; j <= h; j++) w = cheaper(w, split[j])
    return w ? format([...prefix(w.t, w.j), ...suffix(k - w.t, w.j)], w.value) : null
  })
  return { best, alternatives }
}
// Recompute the witness score directly by bin, independently of prefix sums.
export function audit(x, p) {
  validate(x)
  const cuts = p?.cuts
  check(Array.isArray(cuts) && cuts.length === x.classes - 1, 'cut count')
  const values = new Set(x.rows.flatMap(([, a, b]) => [a, b]))
  check(
    cuts.every((v, i) => values.has(v) && (!i || v > cuts[i - 1])),
    'observed cuts',
  )
  const bins = Array.from({ length: x.classes }, () => [[], []])
  for (const [, a, b] of x.rows) {
    bins[band(cuts, a)][0].push(a)
    bins[band(cuts, b)][1].push(b)
  }
  let num = 0n,
    den = 1n
  for (const [a, b] of bins) {
    check(Math.min(a.length, b.length) >= x.minimum, 'coverage')
    const list = [...a, ...b].map(BigInt),
      m = BigInt(list.length)
    const s = list.reduce((a, b) => a + b, 0n),
      q = list.reduce((a, b) => a + b * b, 0n)
    num = num * m + den * (q * m - s * s)
    den *= m
  }
  check(rational(num, den) === p.cost, 'score')
  return true
}
export function verify(x, r) {
  const correct = solve(x)
  check(
    Array.isArray(r?.alternatives) && r.alternatives.length === correct.alternatives.length,
    'alternatives',
  )
  if (correct.best === null) {
    check(r.best === null, 'infeasible')
    return true
  }
  audit(x, r.best)
  check(
    r.best.cost === correct.best.cost && correct.best.cuts.every((v, i) => v === r.best.cuts[i]),
    'canonical optimum',
  )
  for (const [i, expected] of correct.alternatives.entries()) {
    const alt = r.alternatives[i]
    if (!expected) {
      check(alt === null, 'impossible')
      continue
    }
    audit(x, alt)
    const [, a, b] = x.rows[i],
      change = (p) => band(p.cuts, a) !== band(p.cuts, b)
    check(change(alt) !== change(r.best) && expected.cost === alt.cost, 'alternative')
  }
  return true
}
export function csv(x, r) {
  check(r.best, 'no feasible legend')
  const rows = [
    'id,a,b,class_a,class_b,changed,best_cuts,best_sse,alternative_sse,extra_sse,alternative_cuts',
  ]
  for (const [i, [id, a, b]] of x.rows.entries()) {
    const u = 1 + band(r.best.cuts, a),
      v = 1 + band(r.best.cuts, b),
      alt = r.alternatives[i]
    rows.push(
      [
        id,
        a,
        b,
        u,
        v,
        Number(u !== v),
        'cuts ' + r.best.cuts.join('|'),
        number(r.best.cost),
        ...(alt
          ? [
              number(alt.cost),
              number(difference(alt.cost, r.best.cost)),
              'cuts ' + alt.cuts.join('|'),
            ]
          : ['', '', '']),
      ].join(','),
    )
  }
  return rows.join('\r\n') + '\r\n'
}
