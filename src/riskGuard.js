// Правило риска по счёту: при просадке −3% от максимума риск на сделку снижается с 1% до 0,5%,
// и вернуться на 1% можно только когда просадка сократится до −1%.
import { calcTrade, isMissed, toNum } from './stats.js'

export const DD_REDUCE = 3 // % просадки, с которой риск снижается
export const DD_RESTORE = 1 // % просадки, при которой можно вернуться на базовый риск
export const RISK_BASE = 1
export const RISK_REDUCED = 0.5
const EPS = 1e-9

// Счета, за которыми следим: действующие (не архивные, не «Passed» / «Failed»)
const watched = (a) => !a.archived && a.status !== 'Passed' && a.status !== 'Failed'

// Состояние по каждому счёту. Просадка — от максимума кривой капитала (в % от размера счёта), по закрытым сделкам.
// Проходим сделки по порядку: режим «сниженный риск» включается при просадке ≥ 3% и выключается только при ≤ 1%.
export function riskStates(trades, accounts) {
  const out = []
  for (const a of accounts) {
    if (!watched(a)) continue
    const own = trades
      .filter((t) => t.account === a.name && !isMissed(t))
      .map((t) => ({ t, c: calcTrade(t) }))
      .filter((x) => x.c.closed)
      .sort((x, y) => (x.t.closedAt || x.t.openedAt) - (y.t.closedAt || y.t.openedAt) || (x.t.createdAt || 0) - (y.t.createdAt || 0))
    if (!own.length) continue
    let eq = 0
    let peak = 0
    let reduced = false
    let key = null // что именно произошло последним: на какой сделке риск снизили / вернули
    let since = null
    for (const { t, c } of own) {
      const size = a.size > 0 ? a.size : toNum(t.accountSize) || 0
      if (!(size > 0)) continue
      eq += (c.pnl / size) * 100
      peak = Math.max(peak, eq)
      const dd = peak - eq
      if (!reduced && dd >= DD_REDUCE - EPS) {
        reduced = true
        key = 'reduced:' + t.id
        since = t.closedAt || t.openedAt
      } else if (reduced && dd <= DD_RESTORE + EPS) {
        reduced = false
        key = 'restored:' + t.id
        since = t.closedAt || t.openedAt
      }
    }
    out.push({ name: a.name, ddPct: Math.max(0, peak - eq), peakPct: peak, eqPct: eq, reduced, key, since })
  }
  return out
}

export const RG_KEY = 'riskGuard.v1' // что уже показано пользователю: { "<счёт>": "<key>" }

// Что показать в окне: новые снижения риска и (если снижение было подтверждено) возврат к базовому риску
export function pendingAlerts(states, ack) {
  return states.filter((s) => s.key && ack?.[s.name] !== s.key && (s.reduced || (ack?.[s.name] || '').startsWith('reduced:')))
}
