import React, { useMemo } from 'react'
import { byOpenedDesc, calcTrade, fmt, hasResult, isMissed } from '../stats.js'
import { qualityIndex, qualityLabel, QUALITY_PARTS } from '../quality.js'
import { SymbolIcon } from './Symbols.jsx'
import { ResultPill } from '../pages/Trades.jsx'
import AnimNum from '../AnimNum.jsx'

const sign = (n) => (n == null || !isFinite(n) ? '' : n > 0 ? 'pos' : n < 0 ? 'neg' : '')
const usd = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + fmt(n, 0) + ' $')

// Индекс качества: кольцо с общей оценкой и расшифровка по четырём частям
export function QualityCard({ trades }) {
  const q = useMemo(() => qualityIndex(trades), [trades])
  const R = 52
  const C = 2 * Math.PI * R
  const score = q?.score
  const [label, tone] = score == null ? ['нет данных', 'none'] : qualityLabel(score)
  const weak = q ? QUALITY_PARTS.filter((p) => q.scores[p.id] != null).sort((a, b) => q.scores[a.id] - q.scores[b.id])[0] : null
  return (
    <div className="card q-card">
      <div className="q-head">
        <h2>Индекс качества</h2>
        <span className="q-help" title={'Комплексная оценка торговли от 0 до 100.\n' + QUALITY_PARTS.map((p) => `${p.name} (${p.weight}%): ${p.tip}`).join('\n')}>?</span>
        {q && <span className="q-n">по {q.n} сделкам</span>}
      </div>
      <div className="q-body">
        <div className={'q-ring ' + tone}>
          <svg viewBox="0 0 128 128" aria-hidden="true">
            <circle className="q-trk" cx="64" cy="64" r={R} />
            <circle className="q-arc" cx="64" cy="64" r={R} strokeDasharray={`${C} ${C}`} strokeDashoffset={C * (1 - (score || 0) / 100)} />
          </svg>
          <div className="q-mid">
            <span className="q-score">{score == null ? '—' : <AnimNum value={String(score)} />}</span>
            <span className={'q-label ' + tone}>{label}</span>
          </div>
        </div>
        <div className="q-box">
          <div className="q-box-t">Из чего складывается</div>
          {QUALITY_PARTS.map((p) => {
            const v = q?.scores[p.id]
            return (
              <div className="q-row" key={p.id} title={p.tip}>
                <span className="q-name">{p.name}</span>
                <span className="q-w">{p.weight}%</span>
                <span className={'q-v ' + (v == null ? '' : qualityLabel(v)[1])}>{v == null ? '—' : v}</span>
                <span className="q-bar"><i className={v == null ? '' : qualityLabel(v)[1]} style={{ width: (v || 0) + '%' }} /></span>
              </div>
            )
          })}
        </div>
      </div>
      {weak && (
        <div className="q-foot">
          {q.scores[weak.id] >= 90
            ? 'Все четыре части в порядке — так держать.'
            : <>Что подтянуть: <b>{weak.name.toLowerCase()}</b> ({q.scores[weak.id]}) — {weak.fix}.</>}
        </div>
      )}
      {!q && <div className="q-foot">Индекс появится после первой закрытой сделки.</div>}
    </div>
  )
}

// Последние 5 сделок: клик открывает сделку
export function LastTrades({ trades, go }) {
  const rows = useMemo(
    () => trades.filter((t) => !isMissed(t) && hasResult(t) && t.openedAt).sort(byOpenedDesc).slice(0, 5).map((t) => ({ t, c: calcTrade(t) })),
    [trades]
  )
  const sum = rows.reduce((s, { c }) => s + (c.pnl || 0), 0)
  return (
    <div className="card last-card">
      <div className="q-head">
        <h2>Последние {rows.length || 5} сделок</h2>
        {rows.length > 0 && <span className={'q-sum ' + sign(sum)}>{rows.length} · {usd(sum)}</span>}
      </div>
      {rows.length === 0 ? <div className="empty">Сделок пока нет</div> : (
        <div className="tablewrap">
          <table className="last-t">
            <thead>
              <tr><th className="left">Дата</th><th className="left">Пара</th><th className="left">Направление</th><th>R:R</th><th>P/L</th><th className="left">Результат</th></tr>
            </thead>
            <tbody>
              {rows.map(({ t, c }) => (
                <tr key={t.id} className="perf-row" onClick={() => go && go('trades', { tradeId: t.id })}>
                  <td className="left sub">{new Date(t.openedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</td>
                  <td className="left"><span className="symcell"><SymbolIcon symbol={t.symbol} size={20} />{t.symbol || '—'}</span></td>
                  <td className={'left ' + t.side}>{t.side === 'long' ? '↗ Лонг' : '↘ Шорт'}</td>
                  <td className={c.res === 'be' ? 'be-num' : sign(c.r)}>{c.r == null ? '—' : fmt(c.r) + 'R'}</td>
                  <td className={c.res === 'be' ? 'be-num' : sign(c.pnl)}>{c.pnl == null ? '—' : usd(c.pnl)}</td>
                  <td className="left"><ResultPill c={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// Свёртка набора сделок: проценты от счёта, если размер счёта известен, иначе доллары
function agg(list) {
  const r = { n: 0, pct: 0, hasPct: false, usd: 0, win: 0, loss: 0 }
  for (const c of list) {
    r.n += 1
    if (c.netPct != null) { r.pct += c.netPct; r.hasPct = true }
    r.usd += c.pnl || 0
    if (c.res === 'win') r.win += 1
    if (c.res === 'loss') r.loss += 1
  }
  r.v = r.hasPct ? r.pct : r.usd
  r.text = (r.v > 0 ? '+' : '') + (r.hasPct ? fmt(r.v) + '%' : fmt(r.v, 0) + ' $')
  return r
}

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

// Винрейт по дням недели (по дню открытия сделки; BE в винрейт не входят, как и везде в журнале)
export function WeekdayCard({ trades }) {
  const days = useMemo(() => {
    const by = WD.map(() => [])
    for (const t of trades) {
      if (isMissed(t) || !t.openedAt) continue
      const c = calcTrade(t)
      if (!c.closed) continue
      by[(new Date(t.openedAt).getDay() + 6) % 7].push(c)
    }
    const rows = by.map((l, i) => {
      const a = agg(l)
      return { name: WD[i], ...a, rate: a.win + a.loss ? (a.win / (a.win + a.loss)) * 100 : null }
    })
    return { shown: rows.filter((r, i) => i < 5 || r.n > 0), any: rows.some((r) => r.n > 0) }
  }, [trades])
  return (
    <div className="card side-card">
      <div className="q-head"><h2>По дням недели</h2><span className="q-n">винрейт</span></div>
      {!days.any ? <div className="empty">Появится после первых закрытых сделок</div> : (
        <div className="wd">
          {days.shown.map((r) => {
            const tone = r.rate == null ? '' : r.rate >= 50 ? 'pos' : 'neg'
            return (
              <div className="wd-row" key={r.name} title={r.n ? `${r.n} сделок: ${r.win} win / ${r.loss} loss, остальные BE. Результат дня: ${r.text}` : 'Сделок нет'}>
                <span className="wd-n">{r.name}</span>
                <span className="wd-track"><i className={tone} style={{ width: (r.rate || 0) + '%' }} /></span>
                <span className={'wd-v ' + tone}>{r.rate == null ? '—' : fmt(r.rate, 0) + '%'}</span>
                <span className="wd-c">{r.n}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Инструменты: где больше всего сделок и чем они закончились
export function SymbolsCard({ trades }) {
  const rows = useMemo(() => {
    const m = new Map()
    for (const t of trades) {
      if (isMissed(t) || !t.symbol) continue
      const c = calcTrade(t)
      if (!c.closed) continue
      if (!m.has(t.symbol)) m.set(t.symbol, [])
      m.get(t.symbol).push(c)
    }
    return [...m]
      .map(([symbol, l]) => {
        const a = agg(l)
        return { symbol, ...a, rate: a.win + a.loss ? (a.win / (a.win + a.loss)) * 100 : null }
      })
      .sort((a, b) => b.n - a.n || (b.rate ?? -1) - (a.rate ?? -1))
      .slice(0, 5)
  }, [trades])
  return (
    <div className="card side-card">
      <div className="q-head"><h2>Инструменты</h2><span className="q-n">винрейт</span></div>
      {rows.length === 0 ? <div className="empty">Появится после первых закрытых сделок</div> : (
        <div className="sy">
          {rows.map((r) => (
            <div className="sy-row" key={r.symbol}>
              <span className="symcell"><SymbolIcon symbol={r.symbol} size={22} />{r.symbol}</span>
              <span className="sy-c">{r.n} · {r.win}W/{r.loss}L</span>
              <span className={'sy-v ' + (r.rate == null ? '' : r.rate >= 50 ? 'pos' : 'neg')} title={'Результат по паре: ' + r.text}>{r.rate == null ? '—' : fmt(r.rate, 0) + '%'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
