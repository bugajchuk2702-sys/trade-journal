import React, { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uuid } from '../db.js'
import RichEditor from '../components/RichEditor.jsx'

// Торговая стратегия: набор разделов (как главы), у каждого — название и текст со скриншотами.
// Каждый раздел — отдельная запись meta «strategy:<id>», поэтому правки разных разделов не затирают друг друга и едут в облако вместе с остальным.
const PREFIX = 'strategy:'

export function useSections() {
  const rows = useLiveQuery(() => db.meta.where('key').startsWith(PREFIX).toArray(), [], undefined)
  if (!rows) return undefined
  return rows.map((r) => r.value).filter((v) => v && !v.deleted).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

const patchSection = async (id, fn) => {
  const key = PREFIX + id
  const cur = (await db.meta.get(key))?.value
  if (!cur) return
  await db.meta.put({ key, value: fn(cur) })
}

export default function Strategy() {
  const sections = useSections()
  const [selId, setSelId] = useState(null)

  const list = sections || []
  const cur = list.find((s) => s.id === selId) || list[0] || null

  useEffect(() => { if (cur && cur.id !== selId) setSelId(cur.id) }, [cur, selId])

  const add = async () => {
    const id = uuid()
    const order = list.length ? Math.max(...list.map((s) => s.order ?? 0)) + 1 : 0
    await db.meta.put({ key: PREFIX + id, value: { id, title: '', html: '', order } })
    setSelId(id)
  }
  const remove = async () => {
    if (!cur) return
    if (!confirm(`Удалить раздел «${cur.title || 'Без названия'}» вместе с текстом и скриншотами?`)) return
    await patchSection(cur.id, (v) => ({ ...v, deleted: 1, html: '' }))
    setSelId(null)
  }
  const move = async (dir) => {
    const i = list.findIndex((s) => s.id === cur.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const a = list[i], b = list[j]
    await db.transaction('rw', db.meta, async () => {
      await patchSection(a.id, (v) => ({ ...v, order: j }))
      await patchSection(b.id, (v) => ({ ...v, order: i }))
    })
    // порядок у всех держим плотным (0..n), чтобы ничего не «слипалось»
    await db.transaction('rw', db.meta, async () => {
      const fresh = (await db.meta.where('key').startsWith(PREFIX).toArray()).map((r) => r.value).filter((v) => v && !v.deleted).sort((x, y) => (x.order ?? 0) - (y.order ?? 0))
      for (let k = 0; k < fresh.length; k++) if (fresh[k].order !== k) await patchSection(fresh[k].id, (v) => ({ ...v, order: k }))
    })
  }

  return (
    <>
      <div className="page-title">
        <h2>Strategy</h2>
        <span className="spacer" />
        <button type="button" onClick={add}>+ Раздел</button>
      </div>

      {sections && !list.length ? (
        <section className="card">
          <div className="empty">
            Здесь будет твоя торговая стратегия: разделы с текстом и скриншотами.<br />
            Добавь первый раздел или перенеси готовую стратегию из Notion.
          </div>
        </section>
      ) : (
        <div className="strat">
          <nav className="strat-list card" aria-label="Разделы стратегии">
            {list.map((s, i) => (
              <button key={s.id} type="button" className={'strat-item' + (cur && s.id === cur.id ? ' active' : '')} onClick={() => setSelId(s.id)}>
                <span className="strat-n">{i + 1}</span>
                <span className="strat-t">{s.title || 'Без названия'}</span>
              </button>
            ))}
          </nav>
          {cur && (
            <section className="strat-body card">
              <div className="toolbar">
                <input
                  className="strat-title"
                  style={{ maxWidth: 'none', flex: 1, fontWeight: 600 }}
                  key={cur.id}
                  defaultValue={cur.title}
                  placeholder="Название раздела"
                  onChange={(e) => patchSection(cur.id, (v) => ({ ...v, title: e.target.value }))}
                />
                <button type="button" className="ghost small" onClick={() => move(-1)} disabled={list[0]?.id === cur.id} aria-label="Выше" title="Выше">↑</button>
                <button type="button" className="ghost small" onClick={() => move(1)} disabled={list[list.length - 1]?.id === cur.id} aria-label="Ниже" title="Ниже">↓</button>
                <button type="button" className="danger" onClick={remove}>Удалить</button>
              </div>
              <RichEditor
                key={cur.id}
                value={cur.html || ''}
                placeholder="Текст раздела… Ctrl+V — вставить скриншот прямо в текст."
                onChange={(h) => patchSection(cur.id, (v) => ({ ...v, html: h }))}
              />
            </section>
          )}
        </div>
      )}
    </>
  )
}
