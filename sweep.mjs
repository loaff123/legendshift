// Exhaust all multisets of five ordered pairs from a four-value lattice.
// Use the pairwise difference identity and integer ticks of 1/2520.
import assert from 'node:assert/strict'
import { solve } from './core.mjs'
const support = [-3, -1, 0, 4],
  unit = 2520
const pairs = support.flatMap((a) => support.map((b) => [a, b]))
const totals = { cases: 0, feasible: 0, witnesses: 0, free: 0, fixed: 0 }
function check(rows, classes, minimum) {
  const x = { rows, classes, minimum },
    r = solve(x)
  totals.cases++
  const plans = new Map()
  const values = support.filter((v) => rows.some(([, a, b]) => a === v || b === v))
  for (let mask = 1; mask < 1 << (values.length - 1); mask++) {
    const cuts = values.filter((_, i) => mask & (1 << i))
    if (cuts.length !== classes - 1) continue
    const bins = Array.from({ length: classes }, () => [[], []])
    const flags = rows.map(([, a, b]) => {
      const index = (v) => cuts.filter((c) => c < v).length
      bins[index(a)][0].push(a)
      bins[index(b)][1].push(b)
      return index(a) !== index(b)
    })
    if (bins.flat().some((side) => side.length < minimum)) continue
    let ticks = 0
    for (const sides of bins) {
      const list = sides.flat()
      for (let j = 0; j < list.length; j++)
        for (let i = 0; i < j; i++) ticks += (list[i] - list[j]) ** 2 * (unit / list.length)
    }
    plans.set(JSON.stringify(cuts), { ticks, flags })
  }
  const all = [...plans.values()]
  if (!all.length) {
    assert.deepEqual(r, { best: null, alternatives: [] })
    return
  }
  totals.feasible++
  function witness(p, choices) {
    const w = plans.get(JSON.stringify(p.cuts))
    assert(choices.includes(w))
    const [num, den] = p.cost.split('/').map(Number)
    assert(den > 0 && num * unit === w.ticks * den)
    assert.equal(w.ticks, Math.min(...choices.map((c) => c.ticks)))
    return w
  }
  const best = witness(r.best, all)
  assert.equal(r.alternatives.length, 5)
  for (const [i, b] of best.flags.entries()) {
    const alts = all.filter((w) => w.flags[i] !== b)
    if (!alts.length) {
      assert.equal(r.alternatives[i], null)
      totals.fixed++
      continue
    }
    const w = witness(r.alternatives[i], alts)
    totals.witnesses++
    if (best.ticks === w.ticks) totals.free++
  }
}
function visit(rows, start) {
  if (rows.length === 5) {
    for (const [k, m] of [
      [2, 1],
      [2, 2],
      [3, 1],
      [4, 1],
    ])
      check(rows, k, m)
    return
  }
  for (let i = start; i < pairs.length; i++) visit([...rows, ['S' + rows.length, ...pairs[i]]], i)
}
visit([], 0)
assert.equal(totals.cases, 62016)
console.log(JSON.stringify(totals))
