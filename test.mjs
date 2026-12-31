import test from 'node:test'
import assert from 'node:assert/strict'
import {
  solve,
  band,
  verify,
  audit,
  pooled,
  decode,
  fromCSV,
  csv,
  difference,
  validate,
} from './core.mjs'
import { demo, tie } from './presets.mjs'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const raw = readFileSync('examples/census.json')
const r = solve(demo)
test('offline observations match both entry points', () => {
  assert.deepEqual(decode(raw), demo)
  assert.deepEqual(r.best, { cuts: [771, 1748, 2906, 6361], cost: '16203773261/396' })
  assert.deepEqual(
    demo.rows.filter(([, a, b]) => band(r.best.cuts, a) !== band(r.best.cuts, b)).map((a) => a[0]),
    ['GA', 'MI'],
  )
  assert.equal(verify(demo, r), true)
})
test('MI alternative and inclusive boundary', () => {
  assert.equal(band(r.best.cuts, 1748), 1)
  const w = r.alternatives[demo.rows.findIndex(([id]) => id === 'MI')]
  assert.deepEqual(w.cuts, [771, 1702, 2906, 6361])
  assert.equal(band(w.cuts, 1748), band(w.cuts, 1780))
})
test('two optima flip AA for free and CC is fixed', () => {
  const s = solve(tie)
  assert.deepEqual(s.best, { cuts: [0], cost: '1/1' })
  assert.equal(difference(s.alternatives[0].cost, s.best.cost), '0/1')
  assert.equal(s.alternatives[2], null)
  assert(verify(tie, s))
})
test('zero SSE at extreme integer values', () => {
  const x = fromCSV('A,-1000000,1000000\nB,1000000,-1000000', 2, 1)
  assert.deepEqual(solve(x), {
    best: { cuts: [-1000000], cost: '0/1' },
    alternatives: [null, null],
  })
})
test('pooled classes can lack a whole panel', () => {
  const x = fromCSV('A,0,3\nB,1,4', 2, 1)
  assert(pooled(x))
  assert.equal(solve(x).best, null)
  assert.throws(() => csv(x, solve(x)))
  assert.throws(() => audit(x, pooled(x)), /coverage/)
})
test('reject fraudulent feasibility and infeasibility', () => {
  assert.throws(() => verify({ ...tie, minimum: 2 }, { best: r.best, alternatives: [] }))
  assert.throws(() => verify(demo, { best: null, alternatives: [] }))
})
test('corrupt optimum and alternatives fail', () => {
  for (const fn of [
    (v) => (v.best.cost = '5/1'),
    (v) => v.best.cuts[1]++,
    (v) => (v.alternatives[0] = null),
    (v) => (v.alternatives[0] = v.best),
    (v) => v.alternatives.pop(),
  ]) {
    const v = structuredClone(r)
    fn(v)
    assert.throws(() => verify(demo, v))
  }
})
test('paired rows can be reversed or swapped between panels', () => {
  const x = { ...demo, rows: demo.rows.map(([id, a, b]) => [id, b, a]).reverse() }
  assert.deepEqual(solve(x), { best: r.best, alternatives: r.alternatives.slice().reverse() })
})
test('translating inputs preserves the entire witness cost vector', () => {
  const x = { ...demo, rows: demo.rows.map(([id, a, b]) => [id, a - 999999, b - 999999]) }
  const translate = (p) => p && { cuts: p.cuts.map((v) => v - 999999), cost: p.cost }
  assert.deepEqual(solve(x), {
    best: translate(r.best),
    alternatives: r.alternatives.map(translate),
  })
})
test('minimum never improves the relaxed optimum', () => {
  for (let m = 1; m <= 10; m++) {
    const x = { ...demo, minimum: m },
      s = solve(x)
    if (s.best) difference(s.best.cost, pooled(x).cost)
  }
})
test('input shape and spreadsheet hygiene', () => {
  for (const row of [
    ['=x', 1, 2],
    ['-x', 0, 0],
    ['AA', 1, 2],
    ['invalid,', 1, 2],
    ['X', 0.1, 0],
    ['Z', 1000001, 0],
    ['Y', Infinity, 0],
  ]) {
    assert.throws(() => validate({ ...tie, rows: [...tie.rows, row] }))
  }
  for (const x of [
    { ...tie, classes: 9 },
    { ...tie, minimum: 0 },
    { ...tie, name: 1 },
    { ...tie, rows: Array(161).fill([]) },
  ])
    assert.throws(() => validate(x))
  assert.deepEqual(fromCSV('id,a,b\r\nAA,0,1\r\nBB,1,0\r\nCC,2,2', 2, 1), tie)
  assert.throws(() => fromCSV('A,1e2,0\nB,0,1', 2, 1))
})
test('UTF-8, duplicate keys, decimal, exponent and size', () => {
  for (const a of [
    Buffer.from([255]),
    Buffer.alloc(65537),
    Buffer.from('{"minimum":1,' + raw.toString().slice(1)),
    ...['4.0', '4e0', '4.00000000000000001'].map((n) =>
      Buffer.from(raw.toString().replace('": 4,', '": ' + n)),
    ),
  ]) {
    assert.throws(() => decode(a))
  }
})
test('CLI stdin, CSV and malformed bytes', () => {
  const run = (input, ...args) =>
    spawnSync(process.execPath, ['cli.mjs', '-', ...args], { input, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(run(raw).stdout), { input: demo, ...r })
  assert.equal(run(raw, '--csv').stdout, csv(demo, r))
  for (const bad of [Buffer.from([255]), Buffer.alloc(65537), '{}', '{']) {
    const p = run(bad)
    assert.equal(p.status, 1)
    assert.equal(p.stdout, '')
  }
})
