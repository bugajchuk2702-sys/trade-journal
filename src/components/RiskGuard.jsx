import React, { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db.js'
import { useAccounts } from '../pages/data/accounts.js'
import { DD_REDUCE, DD_RESTORE, RISK_BASE, RISK_REDUCED, RG_KEY, pendingAlerts, riskStates } from '../riskGuard.js'

const f1 = (n) => n.toFixed(1).replace('.', ',')

// Следит за просадкой счетов: плашка на всех вкладках, пока риск должен быть сниженным, и окно при смене режима
export default function RiskGuard() {
  const trades = useLiveQuery(() => db.trades.where('deleted').equals(0).toArray(), [], undefined)
  const row = useLiveQuery(async () => (await db.meta.get(RG_KEY)) ?? null, [], undefined) // null — записи ещё нет, undefined — ещё грузится
  const { list: accounts } = useAccounts()
  const ack = row?.value || {}

  const states = useMemo(() => (trades ? riskStates(trades, accounts) : []), [trades, accounts])
  const reduced = states.filter((s) => s.reduced)
  const pending = row === undefined || !trades ? [] : pendingAlerts(states, ack)

  const confirm = () => db.meta.put({ key: RG_KEY, value: { ...ack, ...Object.fromEntries(pending.map((s) => [s.name, s.key])) } })

  if (!reduced.length && !pending.length) return null

  return (
    <>
      {reduced.map((s) => (
        <div key={s.name} className="rg-strip" role="status">
          <b>Риск {f1(RISK_REDUCED)}%</b>
          <span>
            {s.name}: просадка −{f1(s.ddPct)}% от максимума. Вернуться на {RISK_BASE}% можно, когда она сократится до −{DD_RESTORE}%
            {s.ddPct > DD_RESTORE ? ` (осталось ${f1(s.ddPct - DD_RESTORE)}%)` : ''}.
          </span>
        </div>
      ))}
      {pending.length > 0 && (
        <div className="modal-back rg-back">
          <section className="card modal rg-modal" role="alertdialog" aria-label="Риск по счёту">
            {pending.map((s) => (
              <div key={s.name} className={'rg-item ' + (s.reduced ? 'warn' : 'ok')}>
                {s.reduced ? (
                  <>
                    <h2>Снизь риск до {f1(RISK_REDUCED)}%</h2>
                    <p>
                      Счёт «{s.name}» просел на −{f1(s.ddPct)}% от максимума (порог −{DD_REDUCE}%). Со следующей сделки риск {f1(RISK_REDUCED)}%.
                      На {RISK_BASE}% можно вернуться, только когда просадка сократится до −{DD_RESTORE}%.
                    </p>
                  </>
                ) : (
                  <>
                    <h2>Можно вернуться к риску {RISK_BASE}%</h2>
                    <p>Просадка счёта «{s.name}» сократилась до −{f1(s.ddPct)}% (порог −{DD_RESTORE}%).</p>
                  </>
                )}
              </div>
            ))}
            <div className="rg-actions">
              <button type="button" onClick={confirm} autoFocus>Понял</button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
