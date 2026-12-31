// Run with Node 24. Use --case 0..422 to replay a single generated input.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'

const seed = 0x51f72026
const families = ['uniform', 'skew', 'clusters', 'outliers', 'rounded', 'drift']
const stressNames = ['all-distinct', 'heavy-ties', 'reversed']
const count = families.length * 70
const limitMs = 3000,
  limitKiB = 384 * 1024

function randomInt(index) {
  let state = (seed + Math.imul(index, 0x9e3779b9)) >>> 0
  assert(state !== 0)
  return (n) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return Math.floor(((state >>> 0) * n) / 2 ** 32)
  }
}

function input(index) {
  if (index >= count) {
    const rows = Array.from({ length: 160 }, (_, i) => {
      const [a, b] = [
        [-1000000 + 12000 * i, -994000 + 12000 * ((i + 7) % 160)],
        [i % 16, (i % 16) + (i % 3 === 0 ? 1 : 0)],
        [i * 6001, 1000000 - i * 6001],
      ][index - count]
      return ['R' + i, a, b]
    })
    return { rows, classes: 8, minimum: [1, 10, 4][index - count] }
  }
  const family = families[Math.floor(index / 70)]
  const rand = randomInt(index)
  const classes = 2 + (index % 7),
    minimum = 1 + rand(4)
  const n = 48 + rand(33),
    shift = 150 + rand(501)
  const rows = Array.from({ length: n }, (_, i) => {
    const u = rand(1001),
      noise = rand(121) - 60
    let a = u,
      b = u + noise
    switch (family) {
      case 'skew':
        a = Math.floor(u ** 3 / 1000000)
        b = a + Math.trunc(noise / 4)
        break
      case 'clusters':
        a = 300 * rand(4) + rand(61)
        b = a + Math.trunc(noise / 2)
        break
      case 'outliers':
        if (i === 0) b += 4000 + rand(6001)
        break
      case 'rounded':
        a = Math.round(a / 100)
        b = Math.round(b / 100)
        break
      case 'drift':
        b += shift
        break
    }
    return ['R' + i, a, b]
  })
  return { rows, classes, minimum }
}

function baselines(x) {
  const sorted = x.rows.flatMap(([, a, b]) => [a, b]).sort((a, b) => a - b)
  const lo = sorted[0],
    hi = sorted.at(-1),
    k = x.classes
  const width = [],
    quantile = []
  for (let j = 1; j < k; j++) {
    width.push(sorted.findLast((v) => (v - lo) * k <= j * (hi - lo)))
    quantile.push(sorted[Math.ceil((j * sorted.length) / k) - 1])
  }
  return { width, quantile, values: new Set(sorted), hi }
}

if (process.argv.length > 2) {
  const i = Number(process.argv[3])
  assert(
    process.argv.length === 4 &&
      process.argv[2] === '--case' &&
      Number.isInteger(i) &&
      i >= 0 &&
      i < count + stressNames.length,
    'Usage: node benchmark.mjs [--case 0..422]',
  )
  console.log(JSON.stringify(input(i)))
  process.exit(0)
}

// Independently assign observations and rescore cuts. Use bigint for the
// rational SSE even when the pooled values span the entire allowed range.
function evaluate(x, base, cuts) {
  if (
    cuts.length !== x.classes - 1 ||
    cuts.some((v, i) => !base.values.has(v) || v === base.hi || (i > 0 && v <= cuts[i - 1]))
  )
    return null
  const groups = Array.from({ length: x.classes }, () => ({ a: 0, b: 0, sum: 0n, sq: 0n }))
  function add(v, panel) {
    let i = 0
    while (i < cuts.length && v > cuts[i]) i++
    const group = groups[i]
    group[panel]++
    group.sum += BigInt(v)
    group.sq += BigInt(v) ** 2n
    return i
  }
  const changed = x.rows.map(([, a, b]) => add(a, 'a') !== add(b, 'b'))
  let num = 0n,
    den = 1n,
    valid = true
  for (const g of groups) {
    if (Math.min(g.a, g.b) < x.minimum) valid = false
    const n = BigInt(g.a + g.b)
    assert(n > 0n)
    num = num * n + den * (g.sq * n - g.sum * g.sum)
    den *= n
  }
  let a = num,
    b = den
  while (b) [a, b] = [b, a % b]
  return { valid, changed, num, den, cost: num / a + '/' + den / a }
}

const compare = (a, b) => a.num * b.den - b.num * a.den
const price = (plan) => (plan ? plan.cost : null)
const numeric = (cost) => {
  const [num, den] = cost.split('/').map(Number)
  return num / den
}

function trial(index, solve, pooled) {
  const x = input(index)
  const beforeShared = performance.now()
  const base = baselines(x)
  const heuristicMs = performance.now() - beforeShared
  const start = performance.now()
  const { best, alternatives } = solve(x)
  const ms = performance.now() - start
  const beforeRelaxed = performance.now()
  const relaxed = pooled(x)
  const pooledMs = performance.now() - beforeRelaxed

  function check(plan, requireMinimum) {
    if (plan === null) return null
    const score = evaluate(x, base, plan.cuts)
    assert(score && (!requireMinimum || score.valid), 'invalid plan')
    assert.equal(plan.cost, score.cost)
    return score
  }

  const optimum = check(best, true)
  const lower = check(relaxed, false)
  assert.equal(lower !== null, base.values.size >= x.classes)
  if (optimum) assert(compare(lower, optimum) <= 0n)
  assert.equal(alternatives.length, optimum ? x.rows.length : 0)
  let flips = 0,
    freeFlips = 0
  for (let i = 0; i < alternatives.length; i++) {
    const other = check(alternatives[i], true)
    if (!other) continue
    assert.notEqual(other.changed[i], optimum.changed[i])
    assert(compare(other, optimum) >= 0n)
    flips++
    if (other.cost === optimum.cost) freeFlips++
  }
  const methods = {
    width: evaluate(x, base, base.width),
    quantile: evaluate(x, base, base.quantile),
    pooled: lower,
  }
  const row = {
    index,
    family: families[Math.floor(index / 70)] ?? stressNames[index - count],
    n: x.rows.length,
    k: x.classes,
    m: x.minimum,
    unique: base.values.size,
    best: price(optimum),
    flips,
    freeFlips,
    ms,
    heuristicMs,
    pooledMs,
  }
  for (const [name, score] of Object.entries(methods)) {
    // Null prices indicate that fewer than k distinct, nonempty bins were made.
    // A price for an invalid partition is recorded but excluded from paired SSE.
    row[name] = price(score)
    row[name + 'Valid'] = !!score?.valid
    if (score) assert(compare(lower, score) <= 0n)
    if (score?.valid) assert(optimum && compare(optimum, score) <= 0n)
  }
  return row
}

const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0)
const rate = (n, d) => (d ? n / d : null)

function medianRate(items, fn) {
  const rates = items
    .map(fn)
    .filter((v) => v !== null)
    .sort((a, b) => a - b)
  const mid = rates.length / 2
  return !rates.length ? null : (rates[Math.floor(mid)] + rates[Math.ceil(mid) - 1]) / 2
}

function comparison(rows, name) {
  const paired = rows.filter((r) => r[name + 'Valid'])
  const bestSSE = sum(paired, (r) => numeric(r.best))
  const baselineSSE = sum(paired, (r) => numeric(r[name]))
  const ties = paired.filter((r) => r.best === r[name]).length
  return {
    valid: paired.length,
    validRate: rate(paired.length, rows.length),
    collapsed: rows.filter((r) => r[name] === null).length,
    missedFeasible: rows.filter((r) => r.best && !r[name + 'Valid']).length,
    paired: paired.length,
    ties,
    bestWins: paired.length - ties,
    bestSSE,
    baselineSSE,
    savingRate: rate(baselineSSE - bestSSE, baselineSSE),
    medianSavingRate: medianRate(paired, (r) =>
      rate(numeric(r[name]) - numeric(r.best), numeric(r[name])),
    ),
  }
}

function summarize(rows) {
  const feasible = rows.filter((r) => r.best)
  const constrainedSSE = sum(feasible, (r) => numeric(r.best))
  const relaxedSSE = sum(feasible, (r) => numeric(r.pooled))
  const entities = sum(feasible, (r) => r.n),
    flips = sum(feasible, (r) => r.flips)
  const freeFlips = sum(feasible, (r) => r.freeFlips)
  return {
    cases: rows.length,
    feasible: feasible.length,
    feasibleRate: rate(feasible.length, rows.length),
    tiedInputs: rows.filter((r) => r.unique < 2 * r.n).length,
    entities,
    flips,
    freeFlips,
    flipRate: rate(flips, entities),
    freeFlipRate: rate(freeFlips, entities),
    casesWithFreeFlips: feasible.filter((r) => r.freeFlips > 0).length,
    width: comparison(rows, 'width'),
    quantile: comparison(rows, 'quantile'),
    pooled: comparison(rows, 'pooled'),
    constraint: {
      paired: feasible.length,
      positiveCost: feasible.filter((r) => r.best !== r.pooled).length,
      constrainedSSE,
      relaxedSSE,
      costRate: rate(constrainedSSE - relaxedSSE, relaxedSSE),
      medianCostRate: medianRate(feasible, (r) =>
        rate(numeric(r.best) - numeric(r.pooled), numeric(r.pooled)),
      ),
    },
  }
}

function timing(rows, field = 'ms') {
  const times = rows.map((r) => r[field]).sort((a, b) => a - b)
  const percentile = (p) => times[Math.ceil(times.length * p) - 1]
  return { p50: percentile(0.5), p95: percentile(0.95), max: times.at(-1) }
}

const { solve, pooled } = await import('./core.mjs')
const rows = [],
  stress = []
for (let i = 0; i < count + stressNames.length; i++) {
  try {
    ;(i < count ? rows : stress).push(trial(i, solve, pooled))
  } catch (error) {
    throw new Error('Failed benchmark case ' + i, { cause: error })
  }
}
const comparisons = summarize(rows)
const timings = {
  trials: timing(rows),
  stress: timing(stress),
  heuristics: timing(rows, 'heuristicMs'),
  pooled: timing(rows, 'pooledMs'),
  heuristicStress: timing(stress, 'heuristicMs'),
  pooledStress: timing(stress, 'pooledMs'),
}
const peakKiB = process.resourceUsage().maxRSS
const passed =
  comparisons.quantile.paired >= 300 &&
  stress.every((r) => r.best && r.n === 160 && r.k === 8) &&
  stress[0].unique === 320 &&
  Math.max(...Object.values(timings).map((t) => t.max)) < limitMs &&
  peakKiB < limitKiB

const metadata = {
  seed,
  families,
  casesPerFamily: 70,
  stressNames,
  limitMs,
  limitKiB,
  design:
    '7 class counts x 10 repeats per family. Independent xorshift32 streams indexed from 0. No filtering or retries. Stress cases excluded from comparisons.',
  methods:
    'Inclusive observed cuts at or below pooled equal-width thresholds, pooled nearest-rank quantiles and minimum pooled SSE without panel minimums. No repair or tie splitting.',
  validity:
    'Null method costs indicate collapsed classes. Valid requires both panel minimums in every class. Ties compare exact SSE. Flips count rows with any reversing witness, freeFlips those with one at optimal cost.',
  aggregation:
    'SSE totals use floating point on each valid paired subset. Saving rate divides total savings by baseline SSE. Constraint cost compares all feasible cases to the relaxed optimum and divides by relaxed SSE. Medians give each case equal weight, excluding undefined rates. Flip rates use all rows in feasible inputs. Null rates indicate zero denominators.',
  timing:
    'One solve per input in index order including all alternatives. Heuristics timed together for shared sorting. Pooled computes a single plan. Scoring checks excluded. Wall milliseconds, nearest-rank percentiles. No warm-up. Linux peak process RSS includes benchmark and checks.',
  byFamily: Object.fromEntries(
    families.map((f) => [f, summarize(rows.filter((r) => r.family === f))]),
  ),
}
const examples = {
  firstInfeasible: rows.findIndex((r) => !r.best),
  firstCostlyConstraint: rows.findIndex((r) => r.best && r.best !== r.pooled),
  firstFreeFlip: rows.findIndex((r) => r.freeFlips > 0),
}
const report = JSON.stringify({
  summary: { passed, comparisons, timings, peakKiB },
  metadata,
  rows,
  stress,
  examples,
})
assert(Buffer.byteLength(report) < 260000)
console.log(report)
if (!passed) process.exitCode = 1
