import React, { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uuid } from '../db.js'
import RichEditor from '../components/RichEditor.jsx'

// Торговая стратегия: блоки (Background / Technical Methodology / Performance), в каждом — карточки-страницы.
// Карточка открывается на всю страницу: название, текст и скриншоты. Каждая карточка — отдельная запись meta «strategy:<id>»,
// поэтому правки разных карточек не затирают друг друга и едут в облако вместе с остальным.
const PREFIX = 'strategy:'

export const GROUPS = [
  { id: 'background', title: 'Background' },
  { id: 'methodology', title: 'Technical Methodology' },
  { id: 'performance', title: 'Performance' },
]
const OTHER = { id: 'other', title: 'Другое' }

// Стартовый набор карточек (фиксированные id — чтобы на другом устройстве не получились дубли)
const SEED = [
  ['background', 'Technical Background'],
  ['methodology', 'Instruments | Logic'],
  ['methodology', 'TDA | Narrative | Storyline'],
  ['methodology', 'Risk Management System'],
  ['methodology', 'Trading Pairs | Hours'],
  ['methodology', 'Execution | Management'],
  ['methodology', 'System Optimization'],
  ['performance', 'Psychological Note'],
]
const SEED_KEY = 'strategySeeded'

export function useSections() {
  const rows = useLiveQuery(() => db.meta.where('key').startsWith(PREFIX).toArray(), [], undefined)
  if (!rows) return undefined
  return rows.map((r) => r.value).filter((v) => v && v.id && !v.deleted).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

// Чтение и запись — одной транзакцией, чтобы быстрые подряд правки (название, блок, текст) не затирали друг друга
const patchSection = (id, fn) => db.transaction('rw', db.meta, async () => {
  const key = PREFIX + id
  const cur = (await db.meta.get(key))?.value
  if (!cur) return
  await db.meta.put({ key, value: fn(cur) })
})
const filled = (h) => !!(h && (/<img/i.test(h) || h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()))

async function seedOnce() {
  if ((await db.meta.get(SEED_KEY))?.value) return
  await db.transaction('rw', db.meta, async () => {
    for (let i = 0; i < SEED.length; i++) {
      const [group, title] = SEED[i]
      const id = 'seed-' + i
      if (!(await db.meta.get(PREFIX + id))) await db.meta.put({ key: PREFIX + id, value: { id, group, title, html: '', order: i } })
    }
  })
  await db.meta.put({ key: SEED_KEY, value: true })
}

function Editor({ sec, siblings, onBack }) {
  const i = siblings.findIndex((s) => s.id === sec.id)
  const swap = async (dir) => {
    const j = i + dir
    if (j < 0 || j >= siblings.length) return
    const a = siblings[i], b = siblings[j]
    await db.transaction('rw', db.meta, async () => {
      await patchSection(a.id, (v) => ({ ...v, order: b.order ?? j }))
      await patchSection(b.id, (v) => ({ ...v, order: a.order ?? i }))
    })
  }
  const remove = async () => {
    if (!confirm(`Удалить «${sec.title || 'Без названия'}» вместе с текстом и скриншотами?`)) return
    await patchSection(sec.id, (v) => ({ ...v, deleted: 1, html: '' }))
    onBack()
  }
  return (
    <section className="strat-body card">
      <div className="toolbar">
        <input
          className="strat-title"
          style={{ maxWidth: 'none', flex: 1, fontWeight: 600 }}
          defaultValue={sec.title}
          placeholder="Название"
          onChange={(e) => { const t = e.target.value; patchSection(sec.id, (v) => ({ ...v, title: t })) }}
        />
        <select aria-label="Блок" value={GROUPS.some((g) => g.id === sec.group) ? sec.group : OTHER.id} onChange={(e) => { const g = e.target.value; patchSection(sec.id, (v) => ({ ...v, group: g, order: Date.now() })) }} style={{ width: 'auto' }}>
          {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          {!GROUPS.some((g) => g.id === sec.group) && <option value={OTHER.id}>{OTHER.title}</option>}
        </select>
        <button type="button" className="ghost small" onClick={() => swap(-1)} disabled={i <= 0} aria-label="Выше в блоке" title="Выше в блоке">↑</button>
        <button type="button" className="ghost small" onClick={() => swap(1)} disabled={i < 0 || i >= siblings.length - 1} aria-label="Ниже в блоке" title="Ниже в блоке">↓</button>
        <button type="button" className="danger" onClick={remove}>Удалить</button>
      </div>
      <RichEditor
        key={sec.id}
        value={sec.html || ''}
        placeholder="Текст… Ctrl+V — вставить скриншот прямо в текст."
        onChange={(h) => patchSection(sec.id, (v) => ({ ...v, html: h }))}
      />
    </section>
  )
}

export default function Strategy() {
  const sections = useSections()
  const [selId, setSelId] = useState(null)

  useEffect(() => { if (sections) seedOnce() }, [sections === undefined]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = sections || []
  const sel = list.find((s) => s.id === selId) || null
  const inGroup = (gid) => list.filter((s) => (GROUPS.some((g) => g.id === s.group) ? s.group : OTHER.id) === gid)

  const add = async (group) => {
    const id = uuid()
    const order = list.length ? Math.max(...list.map((s) => s.order ?? 0)) + 1 : 0
    await db.meta.put({ key: PREFIX + id, value: { id, group, title: '', html: '', order } })
    setSelId(id)
  }

  if (sel) {
    const gid = GROUPS.some((g) => g.id === sel.group) ? sel.group : OTHER.id
    return (
      <>
        <div className="page-title">
          <h2>Strategy</h2>
          <span className="spacer" />
          <button type="button" className="ghost" onClick={() => setSelId(null)}>← Все блоки</button>
        </div>
        <Editor key={sel.id} sec={sel} siblings={inGroup(gid)} onBack={() => setSelId(null)} />
      </>
    )
  }

  const groups = [...GROUPS, ...(inGroup(OTHER.id).length ? [OTHER] : [])]
  return (
    <>
      <div className="page-title">
        <h2>Strategy</h2>
      </div>
      <div className="strat-board">
        {groups.map((g) => (
          <section key={g.id} className={'strat-group card g-' + g.id}>
            <div className="strat-gh">
              <h3>{g.title}</h3>
              {g.id !== OTHER.id && <button type="button" className="ghost small" onClick={() => add(g.id)} aria-label={'Добавить карточку в «' + g.title + '»'} title="Добавить карточку">+</button>}
            </div>
            <div className="strat-cards">
              {inGroup(g.id).map((s) => (
                <button key={s.id} type="button" className="strat-card" onClick={() => setSelId(s.id)}>
                  <span className="strat-ct">{s.title || 'Без названия'}</span>
                  {filled(s.html) && <i className="strat-dot" title="Есть текст" />}
                </button>
              ))}
              {sections && !inGroup(g.id).length && <div className="strat-none">Пока пусто</div>}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
