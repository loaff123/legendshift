import { demo, tie } from './presets.mjs'
import { solve, band, number, difference, decode, fromCSV, csv } from './core.mjs'
const $ = (id) => document.getElementById(id)
const positions = new Map()
;[
  'AK . . . . . . . . . . ME',
  '. . . . . . . . . VT NH .',
  'WA ID MT ND MN WI MI . NY MA RI .',
  'OR NV WY SD IA IL IN OH PA NJ CT .',
  'CA UT CO NE MO KY WV VA MD DE . .',
  '. AZ NM KS AR TN NC SC . . . .',
  'HI . . OK LA MS AL GA . . . .',
  '. . . TX . . . . FL . . .',
].forEach((line, y) => line.split(' ').forEach((id, x) => positions.set(id, [x + 1, y + 1])))
const colors = [
  '#eeeaf8',
  '#d9cef2',
  '#beafe6',
  '#a899db',
  '#7963b3',
  '#604398',
  '#43297c',
  '#291553',
]
let zh = false,
  x,
  r,
  picked,
  showAlt,
  census,
  sorted,
  offset,
  dirty = false,
  badFile = false,
  busy = false
const t = (a, b) => (zh ? b : a)
function label(id, a, b) {
  $(id).textContent = t(a, b)
}
const value = (v) => (census ? (v / 10).toFixed(1) : String(v))
const fmt = (v) => Number(v.toPrecision(4)).toString()
const error = (cost) => fmt(number(cost) / (census ? 100 : 1))
const extra = (i) => (r.alternatives[i] ? difference(r.alternatives[i].cost, r.best.cost) : null)
function margin(i) {
  const d = extra(i)
  if (!d) return t('Fixed', '固定')
  if (d === '0/1') return t('Tie', '并列')
  if (r.best.cost === '0/1') return '+' + error(d) + ' SSE'
  return '+' + fmt((100 * number(d)) / number(r.best.cost)) + '%'
}
const classes = (p, i) => x.rows[i].slice(1).map((v) => band(p.cuts, v) + 1)
function changed(p, i) {
  const [a, b] = classes(p, i)
  return a !== b
}
function load(input) {
  x = input
  r = solve(x)
  census = JSON.stringify(x.rows) === JSON.stringify(demo.rows)
  picked = census ? x.rows.findIndex(([id]) => id === 'MI') : 0
  if (r.best && !r.alternatives[picked]) picked = Math.max(0, r.alternatives.findIndex(Boolean))
  showAlt = sorted = dirty = badFile = false
  offset = 0
  $('k').value = x.classes
  $('m').value = x.minimum
  draw()
}
function choose(i, from) {
  picked = i
  showAlt = false
  draw()
  if (from === 'rows') $('flip').disabled ? $('detail').focus() : $('flip').focus()
  else $(from).children[i].focus({ preventScroll: true })
}
function draw() {
  document.documentElement.lang = t('en', 'zh-CN')
  document.title = t('LegendShift · Shared map classes', 'LegendShift · 双图分级')
  label('lang', '简体中文', 'English')
  label('title', 'Would a different legend change the map?', '换个分界线，地图会怎么变？')
  label(
    'sub',
    census
      ? 'U.S. Census · 50 states · People per square mile'
      : 'Paired observations · A and B · Input units',
    census ? '美国人口普查 · 50 州 · 每平方英里人口' : '配对观测 · A 与 B · 输入单位',
  )
  label('demo', 'US density', '美国人口密度')
  label('tie', 'Tied example', '并列示例')
  label('edit', 'Edit data', '编辑数据')
  label('bins', 'Classes', '档数')
  label('minlabel', 'Min. per class in each map', '每图每档至少')
  label('apply', 'Recalculate', '重新计算')
  label('load', 'Open JSON', '导入 JSON')
  label('save', 'Save input', '保存输入')
  label('csv', 'Best plan CSV', '最优分档 CSV')
  label('editTitle', 'Edit paired values', '编辑配对数据')
  label(
    'rules',
    '2–160 rows. Unique IDs start with a letter, then letters, digits, _ or - (ASCII, up to 20 characters). Integers from −1,000,000 to 1,000,000. Census inputs use tenths. Edited pairs display in raw units.',
    '2 至 160 行。唯一编号以英文字母开头，限英文、数字、下划线或短横线，最多 20 字符。整数范围 ±1,000,000。普查输入以十分之一为单位，修改配对数据后显示原始数值。',
  )
  label('commit', 'Use rows', '应用数据')
  label('cancel', 'Cancel', '取消')
  $('credit').innerHTML = t(
    'Computed in this tab · Sample from the <a href="https://www.census.gov/data/tables/time-series/dec/density-data-text.html">US Census Bureau</a> · Schematic tiles',
    '本页即时计算 · 示例取自<a href="https://www.census.gov/data/tables/time-series/dec/density-data-text.html">美国人口普查局</a> · 方块仅示意位置',
  )
  $('alert').textContent = busy
    ? t('Reading…', '读取中…')
    : badFile
      ? t(
          'Invalid JSON input. Load a valid file or select a sample.',
          'JSON 无效。请重新导入或选择示例。',
        )
      : dirty
        ? t('Recalculate to apply these settings.', '请重新计算以应用设置。')
        : !r.best
          ? t(
              'No feasible legend. Reduce the minimum or the number of classes.',
              '没有可行分档，请降低每档最少数量或档数。',
            )
          : ''
  $('result').hidden = $('csv').disabled = busy || badFile || dirty || !r.best
  $('save').disabled = busy || badFile || dirty
  for (const id of ['demo', 'tie', 'load', 'apply', 'edit', 'k', 'm']) $(id).disabled = busy
  for (const id of ['apply', 'edit', 'k', 'm']) $(id).disabled = busy || badFile
  if ($('result').hidden) return
  const p = showAlt ? r.alternatives[picked] : r.best
  const [id, a, b] = x.rows[picked],
    [ca, cb] = classes(p, picked)
  label(
    'view',
    showAlt ? 'Alternative for ' + id : 'Best shared legend',
    showAlt ? id + ' 的替代分档' : '最优共用分档',
  )
  const moves = x.rows.filter((_, i) => changed(p, i)).length
  $('total').textContent =
    moves + ' / ' + x.rows.length + t(' change class', ' 跨档') + '   ·   SSE ≈ ' + error(p.cost)
  $('a').textContent = census ? '2010' : 'A'
  $('b').textContent = census ? '2020' : 'B'
  const bins = Array.from({ length: x.classes }, () => [0, 0])
  const color = (j) => {
    const i = Math.round((j * 7) / (x.classes - 1))
    return '--bg:' + colors[i] + ';--fg:' + (i < 4 ? '#201331' : '#fff')
  }
  for (const [side, name] of ['mapA', 'mapB'].entries()) {
    const box = $(name)
    box.classList.toggle('custom', !census)
    box.replaceChildren()
    x.rows.forEach(([key, ...data], i) => {
      const v = data[side],
        j = band(p.cuts, v)
      bins[j][side]++
      const btn = document.createElement('button')
      btn.textContent = key
      btn.title =
        key +
        ' · ' +
        $(side ? 'b' : 'a').textContent +
        ' · ' +
        value(v) +
        t(' · Class ', ' · 档 ') +
        (j + 1) +
        (changed(p, i) ? t(' · Changes', ' · 跨档') : '')
      btn.setAttribute('aria-label', btn.title)
      btn.className = 'tile' + (i === picked ? ' selected' : '') + (changed(p, i) ? ' changed' : '')
      btn.style.cssText = color(j)
      if (census) {
        const [x, y] = positions.get(key)
        btn.style.gridColumn = x
        btn.style.gridRow = y
      }
      btn.tabIndex = picked === i ? 0 : -1
      btn.onkeydown = (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key]
        if (!step) return
        e.preventDefault()
        const next = (i + step + x.rows.length) % x.rows.length
        choose(next, name)
        box.children[next].scrollIntoView({ block: 'nearest' })
      }
      btn.onclick = () => choose(i, name)
      box.append(btn)
    })
  }
  label(
    'key',
    'Select a tile or use arrow keys in input order · Underline marks a class change · Counts follow map order',
    '点击方块或用方向键按行切换 · 下划线表示跨档 · 数量按两图顺序排列',
  )
  $('legend').innerHTML = bins
    .map(
      ([m, n], i) =>
        '<div class="bin" style="' +
        color(i) +
        '">' +
        (i === x.classes - 1 ? '> ' + value(p.cuts.at(-1)) : '≤ ' + value(p.cuts[i])) +
        '<small>' +
        t('Class ', '档 ') +
        (i + 1) +
        ' · ' +
        m +
        ' / ' +
        n +
        '</small></div>',
    )
    .join('')
  const flip = r.alternatives[picked]
  $('detail').innerHTML =
    '<b>' +
    id +
    ' &nbsp; ' +
    value(a) +
    ' → ' +
    value(b) +
    ' &nbsp; · &nbsp; ' +
    t('Class ', '档 ') +
    ca +
    ' → ' +
    cb +
    '</b><div>' +
    (flip
      ? t('Cheapest reversal vs best', '相对最优分档，反转结论的最低代价') +
        ' &nbsp; ' +
        margin(picked) +
        ' &nbsp; (+' +
        error(extra(picked)) +
        ' SSE)'
      : t('Every feasible legend agrees for this pair.', '所有可行分档对这一组的结论相同。')) +
    '</div>'
  if (flip) {
    const changes = x.rows
      .filter((_, i) => changed(flip, i) !== changed(r.best, i))
      .map((row) => row[0])
    const moved = flip.cuts.flatMap((c, i) =>
      c === r.best.cuts[i] ? [] : [value(r.best.cuts[i]) + ' → ' + value(c)],
    )
    const list =
      changes.slice(0, 6).join(', ') + (changes.length > 6 ? ' … (' + changes.length + ')' : '')
    $('detail').innerHTML +=
      '<div class="impact">' +
      t('Breaks ', '分界 ') +
      moved.join(', ') +
      t(' · Flags reversed for ', ' · 跨档结论反转 ') +
      list +
      '</div>'
  }
  $('flip').disabled = !flip
  label(
    'flip',
    showAlt ? 'Restore best legend' : 'Show alternative',
    showAlt ? '恢复最优分档' : '查看替代分档',
  )
  label(
    'help',
    'SSE sums squared distances from pooled class means. A reversal changes whether this pair crosses a class boundary. The values stay fixed. Each row has its own alternative, which may affect others. A tie means both legends fit equally well. CSV uses raw inputs and squared raw units.',
    'SSE 是各观测值与所在档合并均值之差的平方和。反转仅改变这组是否跨档，原始数值保持不变。各行分别求解，也可能影响其他行。并列表示两套分档拟合同样好。CSV 使用原始输入和原始单位的平方。',
  )
  label('records', 'Best legend · all pairs', '最优分档 · 全部配对')
  label('sort', sorted ? 'Input order' : 'Cheapest first', sorted ? '按输入顺序' : '代价从低到高')
  $('head').innerHTML =
    '<tr>' +
    [
      'ID',
      census ? '2010' : 'A',
      census ? '2020' : 'B',
      t('Class', '档位'),
      t('Extra SSE', '增加 SSE'),
    ]
      .map((s) => '<th scope="col">' + s + '</th>')
      .join('') +
    '</tr>'
  const order = x.rows.map((_, i) => i)
  if (sorted)
    order.sort((a, b) => {
      const u = r.alternatives[a],
        v = r.alternatives[b]
      if (!u || !v) return Number(!!v) - Number(!!u)
      const [m, n] = u.cost.split('/').map(BigInt),
        [p, q] = v.cost.split('/').map(BigInt)
      return m * q === p * n ? 0 : m * q < p * n ? -1 : 1
    })
  $('rows').innerHTML = order
    .slice(offset, offset + 10)
    .map((i) => {
      const [code, u, v] = x.rows[i]
      return (
        '<tr><th scope="row"><button data-i="' +
        i +
        '">' +
        code +
        '</button></th><td>' +
        value(u) +
        '</td><td>' +
        value(v) +
        '</td><td>' +
        classes(r.best, i).join('→') +
        '</td><td>' +
        margin(i) +
        '</td></tr>'
      )
    })
    .join('')
  $('count').textContent =
    offset + 1 + '–' + Math.min(offset + 10, order.length) + ' / ' + order.length
  label('next', 'Next', '下一页')
  label('back', 'Previous', '上一页')
  $('back').disabled = !offset
  $('next').disabled = offset + 10 >= order.length
}
$('detail').tabIndex = -1
$('rows').onclick = (e) => {
  if (e.target.dataset.i) choose(+e.target.dataset.i, 'rows')
}
$('sort').onclick = () => {
  sorted = !sorted
  offset = 0
  draw()
}
$('back').onclick = () => {
  offset -= 10
  draw()
}
$('next').onclick = () => {
  offset += 10
  draw()
}
$('flip').onclick = () => {
  showAlt = !showAlt
  draw()
}
$('lang').onclick = () => {
  zh = !zh
  draw()
}
$('demo').onclick = () => load(demo)
$('tie').onclick = () => load(tie)
for (let i = 2; i <= 8; i++) $('k').add(new Option(i, i))
$('config').oninput = () => {
  dirty = true
  draw()
}
const settings = () => ({ classes: +$('k').value, minimum: +$('m').value })
$('config').onsubmit = (e) => {
  e.preventDefault()
  if (busy || badFile) return
  load({ ...x, ...settings() })
}
$('edit').onclick = () => {
  $('data').value = 'id,a,b\n' + x.rows.map((a) => a.join(',')).join('\n')
  $('invalid').textContent = ''
  $('editor').showModal()
}
$('cancel').onclick = () => $('editor').close()
$('input').onsubmit = (e) => {
  e.preventDefault()
  try {
    const { classes, minimum } = settings()
    load(fromCSV($('data').value, classes, minimum))
    $('editor').close()
  } catch (e) {
    $('invalid').textContent = t('Check input · ', '请检查输入 · ') + e.message
  }
}
$('load').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  const f = e.target.files[0]
  if (!f) return
  e.target.value = ''
  busy = true
  draw()
  try {
    if (f.size > 65536) throw Error()
    const input = decode(await f.arrayBuffer())
    busy = false
    load(input)
  } catch {
    busy = false
    badFile = true
    draw()
  }
}
function download(name, text, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
$('save').onclick = () =>
  download('legend.json', JSON.stringify(x, null, 2) + '\n', 'application/json')
$('csv').onclick = () => download('legend.csv', csv(x, r), 'text/csv')
load(demo)
