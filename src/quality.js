import { calcTrade, isMissed, summarize, toNum } from './stats.js'

// Индекс качества торговли: 0–100 из четырёх частей. Считается по закрытым сделкам (Missed не входят).
// Если для части нет данных (например, не указан риск), она пропускается, а веса остальных пересчитываются.
export const QUALITY_PARTS = [
  { id: 'discipline', name: 'Дисциплина', weight: 30, tip: 'Доля сделок, оформленных по правилам: привязан план недели и указан риск в %', fix: 'привязывай каждую сделку к плану недели и указывай риск в %' },
  { id: 'risk', name: 'Риск', weight: 30, tip: 'Размер риска на сделку (до 1% — максимум, 3% и больше — ноль) и доля убытков, не превысивших план больше чем на 20%', fix: 'держи риск около 1% и не двигай стоп, убыток не должен быть больше −1R' },
  { id: 'edge', name: 'Перевес', weight: 25, tip: 'Средний R и профит-фактор: средний R 0 и PF 1 дают 50 баллов, средний R +0,5 и PF 2 — 100', fix: 'бери сетапы с лучшим R:R и не режь прибыль раньше времени' },
  { id: 'stability', name: 'Стабильность', weight: 15, tip: 'Макс. просадка (5% и больше — ноль) и серия убытков подряд (каждый лишний убыток в серии снимает 25 баллов)', fix: 'после двух убытков подряд делай паузу и снижай риск' },
]

const clamp = (x) => Math.max(0, Math.min(100, x))
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const avgOf = (a) => mean(a.filter((v) => v != null))

export function qualityIndex(all) {
  const closed = all.filter((t) => !isMissed(t)).map((t) => ({ t, c: calcTrade(t) })).filter((x) => x.c.closed)
  if (!closed.length) return null
  const s = summarize(all)

  const discipline = mean(closed.map(({ t }) => ((t.planId ? 1 : 0) + (toNum(t.riskPct) != null ? 1 : 0)) / 2)) * 100

  const risks = closed.map(({ t }) => toNum(t.riskPct)).filter((r) => r != null && r > 0)
  const size = risks.length ? mean(risks.map((r) => clamp(100 - (r - 1) * 50))) : null
  const losses = closed.filter(({ c }) => c.res === 'loss' && c.r != null)
  const held = losses.length ? (losses.filter(({ c }) => c.r >= -1.2).length / losses.length) * 100 : null
  const risk = avgOf([size, held])

  const edge = avgOf([
    s.avgR == null ? null : clamp(50 + s.avgR * 100),
    s.profitFactor == null ? null : s.profitFactor === Infinity ? 100 : clamp(50 + (s.profitFactor - 1) * 50),
  ])

  const stability = avgOf([
    s.maxDdPct == null ? null : clamp(100 - s.maxDdPct * 20),
    clamp(100 - Math.max(0, s.maxLossStreak - 1) * 25),
  ])

  const scores = { discipline, risk, edge, stability }
  let sum = 0
  let w = 0
  for (const p of QUALITY_PARTS) {
    if (scores[p.id] == null) continue
    sum += scores[p.id] * p.weight
    w += p.weight
  }
  const score = w ? Math.round(sum / w) : null
  return { score, n: closed.length, scores: Object.fromEntries(QUALITY_PARTS.map((p) => [p.id, scores[p.id] == null ? null : Math.round(scores[p.id])])) }
}

// Словесная оценка и цвет кольца
export const qualityLabel = (v) => (v >= 80 ? ['отлично', 'great'] : v >= 60 ? ['здорово', 'good'] : v >= 40 ? ['так себе', 'mid'] : ['тревожно', 'bad'])
