import React, { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uuid } from '../db.js'
import RichEditor from '../components/RichEditor.jsx'

// Торговая стратегия: блоки (Background / Technical Methodology / Performance), в каждом — карточки-страницы.
// Карточка открывается на всю страницу: название, текст и скриншоты. Каждая карточка — отдельная запись meta «strategy:<id>»,
// поэтому правки разных карточек не затирают друг друга и едут в облако вместе с остальным.
const PREFIX = 'strategy:'

export const GROUPS = [
  { id: 'core', title: 'TS Core' },
  { id: 'background', title: 'Background' },
  { id: 'methodology', title: 'Technical Methodology' },
  { id: 'performance', title: 'Performance' },
]
const OTHER = { id: 'other', title: 'Другое' }

const IMPORT_KEY = 'strategyImport.v1'
const SHRINK_KEY = 'strategyShrink.v1'
const STRAT_URL = './strategy/'
const MAX_W = 1400, MAX_H = 1100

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

const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob) })

// Разделы «TS Core» из Notion лежат на сайте вместе со скриншотами. При первом открытии (нужен интернет) они один раз
// копируются в локальную базу как обычные карточки — дальше всё работает офлайн, правится и синхронизируется как остальное.
let importing = null
export function importCore(onProgress) {
  if (!importing) {
    importing = (async () => {
      if ((await db.meta.get(IMPORT_KEY))?.value) return
      const seed = await (await fetch(STRAT_URL + 'seed.json', { cache: 'no-cache' })).json()
      const ids = [...new Set(seed.sections.flatMap((x) => [...x.html.matchAll(/strat-img:(\d+)/g)].map((m) => +m[1])))]
      const urls = {}
      const queue = [...ids]
      let done = 0
      onProgress?.(0, ids.length)
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (queue.length) {
          const k = queue.shift()
          const r = await fetch(STRAT_URL + k + '.webp')
          if (!r.ok) throw new Error('Не загрузился скриншот ' + k)
          urls[k] = await blobToDataUrl(await r.blob())
          onProgress?.(++done, ids.length)
        }
      }))
      await db.transaction('rw', db.meta, async () => {
        for (const x of seed.sections) {
          if (await db.meta.get(PREFIX + x.id)) continue
          const html = x.html.replace(/strat-img:(\d+)/g, (_, k) => urls[k])
          await db.meta.put({ key: PREFIX + x.id, value: { id: x.id, group: x.group, title: x.title, desc: x.desc, order: x.order, html } })
        }
        // пустые заготовки прежней версии вкладки больше не нужны
        for (const r of await db.meta.where('key').startsWith(PREFIX + 'seed-').toArray()) {
          if (r.value && !r.value.deleted && !filled(r.value.html)) await db.meta.put({ key: r.key, value: { ...r.value, deleted: 1, html: '' } })
        }
        await db.meta.put({ key: IMPORT_KEY, value: true })
        await db.meta.put({ key: SHRINK_KEY, value: true }) // скриншоты из набора уже нужного размера
      })
    })().finally(() => { importing = null })
  }
  return importing
}

// Тяжёлые скриншоты (огромные по размеру в пикселях) тормозят прокрутку — один раз уменьшаем их до удобного размера.
// Текст и правки не трогаем: запись обновляется, только если за время работы её никто не менял.
let shrinking = null
export function shrinkStrategyImages(onProgress) {
  if (!shrinking) {
    shrinking = (async () => {
      if ((await db.meta.get(SHRINK_KEY))?.value) return
      const rows = await db.meta.where('key').startsWith(PREFIX).toArray()
      const re = /data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/g
      const cache = new Map()
      const shrink = async (url) => {
        if (cache.has(url)) return cache.get(url)
        let out = url
        try {
          const img = new Image()
          img.src = url
          await img.decode()
          const k = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight)
          if (k < 1) {
            const c = document.createElement('canvas')
            c.width = Math.round(img.naturalWidth * k)
            c.height = Math.round(img.naturalHeight * k)
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
            const w = c.toDataURL('image/webp', 0.9)
            if (w.startsWith('data:image/webp') && w.length < url.length) out = w
          }
        } catch { /* оставляем как есть */ }
        cache.set(url, out)
        return out
      }
      const todo = rows.filter((r) => r.value && !r.value.deleted && /data:image\//.test(r.value.html || ''))
      let allDone = true
      let n = 0
      for (const r of todo) {
        const html = r.value.html
        const urls = [...new Set(html.match(re))]
        onProgress?.(n++, todo.length)
        const map = new Map()
        for (const u of urls) map.set(u, await shrink(u))
        const next = html.replace(re, (u) => map.get(u) || u)
        if (next === html) continue
        const ok = await db.transaction('rw', db.meta, async () => {
          const cur = (await db.meta.get(r.key))?.value
          if (!cur || cur.html !== html) return false
          await db.meta.put({ key: r.key, value: { ...cur, html: next } })
          return true
        })
        if (!ok) allDone = false
      }
      if (allDone) await db.meta.put({ key: SHRINK_KEY, value: true })
    })().finally(() => { shrinking = null })
  }
  return shrinking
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
  const [imp, setImp] = useState(null) // { done, total } | { err }

  useEffect(() => {
    if (!sections) return
    importCore((done, total) => setImp({ done, total }))
      .then(() => shrinkStrategyImages((done, total) => setImp({ opt: true, done, total })))
      .then(() => setImp(null))
      .catch(() => setImp({ err: true }))
  }, [sections === undefined]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // «TS Core» есть всегда, прежние блоки показываем, только если в них что-то лежит
  const groups = [...GROUPS.filter((g) => g.id === 'core' || inGroup(g.id).length), ...(inGroup(OTHER.id).length ? [OTHER] : [])]
  return (
    <>
      <div className="page-title">
        <h2>Strategy</h2>
      </div>
      {imp && !imp.err && <div className="card strat-imp">{imp.opt ? `Оптимизирую скриншоты, чтобы журнал не тормозил: ${imp.done} / ${imp.total} разделов…` : `Загружаю стратегию из Notion: ${imp.done} / ${imp.total} скриншотов…`}</div>}
      {imp?.err && <div className="card strat-imp">Не удалось загрузить стратегию — нужен интернет. Откроешь вкладку снова — попробую ещё раз.</div>}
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
                  <span className="strat-ct">{s.title || 'Без названия'}{s.desc && <small className="strat-cd">{s.desc}</small>}</span>
                  {filled(s.html) && <i className="strat-dot" title="Есть текст" />}
                </button>
              ))}
              {sections && !imp && !inGroup(g.id).length && <div className="strat-none">Пока пусто</div>}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
