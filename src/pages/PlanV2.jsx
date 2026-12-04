import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, savePlan, addTrade, updateTrade, uuid } from '../db.js'
import { byOpenedDesc, fmt, isMissed, summarize } from '../stats.js'
import { newTradeData, tradeToForm } from './Trades.jsx'
import TradeModal from '../components/TradeModal.jsx'
import TradeCounts from '../components/TradeCounts.jsx'
import ShotCard from '../components/ShotCard.jsx'
import NotesLinker from '../components/NotesLinker.jsx'
import AutoTextarea from '../components/AutoTextarea.jsx'
import RichEditor from '../components/RichEditor.jsx'
import Lightbox from '../components/Lightbox.jsx'
import { toDataUrl } from '../components/ShotCard.jsx'
import { SymbolInput } from '../components/Symbols.jsx'
import { PARAMS, ENTRY_CATS, useParamCats, useParamOptions, catOf } from '../components/Params.jsx'
import { TradesList, sign, money } from './WeeklyPlan.jsx'

// Новая структура плана (plan.v === 2). Старые планы открываются прежним редактором и не меняются.

const FIELDS = [
  'symbol', 'status', 'dir', 'date', 'until',
  'setups', // [{ id, model, done: [тексты отмеченных пунктов чек-листа] }]
  'tfBlocks', // [{ id, tf, html, imgs }] — разбор по таймфреймам (W1, D1, H4, H1) в порядке добавления
  'ioc', // { entry, exit, cancel } — Вход / Выход / Что отменяет план
  'tfs', // прежний формат разбора (до tfBlocks): не показывается, остаётся в базе и переносится в tfBlocks при открытии
  'adapt', // [{ id, createdAt, img, text }] — адаптация плана
  'outcome', 'outcomeImg', // итог плана
  'mistakes', // [{ id, text }] — ошибки, которых избегаем
  'narrative', 'result', // Narrative Result / Weekly Result — нужны для списка планов и Performance
]
const blank = { symbol: '', status: 'planning', dir: '', date: '', until: '', setups: [], tfBlocks: [], ioc: { entry: '', exit: '', cancel: '' }, tfs: {}, adapt: [], outcome: '', outcomeImg: '', mistakes: [], narrative: '', result: '' }
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')
// Планы, созданные до tfBlocks, переносим из прежнего формата: ничего не теряется, исходные tfs остаются в записи
function migrate(p) {
  const old = p.tfs || {}
  const txt = (L) => (L || []).map((x) => x.text).filter(Boolean).join('\n')
  const g = old[''] || {}
  const ioc = { entry: txt(g.entry), exit: txt(g.exit), cancel: txt(g.cancel) }
  const LBL = { entry: 'Вход', exit: 'Выход', cancel: 'Что отменяет план' }
  const blocks = Object.keys(old).filter((k) => k).map((tf) => {
    const sec = old[tf] || {}
    const html = ['entry', 'exit', 'cancel'].filter((c) => txt(sec[c])).map((c) => `<div><b>${LBL[c]}:</b> ${esc(txt(sec[c]))}</div>`).join('')
    const imgs = ['entry', 'exit', 'cancel'].flatMap((c) => (sec[c] || []).map((x) => x.img).filter(Boolean))
    return { id: uuid(), tf, html, imgs }
  })
  return { tfBlocks: blocks, ioc: p.ioc || ioc }
}
const pick = (p) => {
  const base = Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? blank[k]]))
  return p.tfBlocks === undefined ? { ...base, ...migrate(p) } : base
}

const STATUS = [['planning', 'Планирование'], ['active', 'В работе'], ['done', 'Завершён'], ['cancelled', 'Отменён']]
const TF_PRESETS = ['W1', 'D1', 'H4', 'H1']
const IOC = [
  ['entry', 'Вход', 'напр. вход от H1 SNR после формирования'],
  ['exit', 'Выход', 'напр. выход по H4 фракталу'],
  ['cancel', 'Что отменяет план', 'напр. закрытие H1 ниже свипа, или после NFP идея уже не действительна'],
]

// Скриншоты разбора: можно перетащить, вставить Ctrl+V (когда зона в фокусе) или выбрать файлом
function ShotsDrop({ imgs, onChange }) {
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [big, setBig] = useState(null)
  const latest = useRef(imgs)
  latest.current = imgs
  const take = async (files) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setBusy(true)
    try {
      const urls = []
      for (const f of list) urls.push(await toDataUrl(f))
      onChange([...latest.current, ...urls])
    } catch {
      alert('Не удалось прочитать картинку')
    } finally {
      setBusy(false)
    }
  }
  const onPaste = (e) => {
    const files = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean)
    if (files.length) { e.preventDefault(); take(files) }
  }
  return (
    <div className="sd" tabIndex={0} onPaste={onPaste} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files) }}>
      {imgs.length > 0 && (
        <div className="sd-grid">
          {imgs.map((src, i) => (
            <div key={i} className="sd-img">
              <img src={src} alt="" onClick={() => setBig(src)} />
              <button type="button" className="danger small" title="Убрать скриншот" onClick={() => onChange(imgs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      )}
      {imgs.length === 0 && (
      <div className="sd-empty">
        <span className="sd-ico" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="22" height="22"><path d="M2.5 11.5l3-3 2.5 2.5 2-2 3.5 3.5M2.5 3.5h5M5 1v5M13.5 8.5v-4a1 1 0 00-1-1H10M2.5 8.5v4a1 1 0 001 1h9a1 1 0 001-1" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        <span>{busy ? 'Загружаю…' : 'перетащи скриншот или вставь его'}</span>
        <span className="sd-keys"><kbd>Ctrl</kbd><kbd>V</kbd></span>
        <button type="button" className="sd-file" onClick={() => fileRef.current?.click()}>Выбрать файл</button>
      </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      {big && <Lightbox src={big} alt="" onClose={() => setBig(null)} />}
    </div>
  )
}

const TABS = [
  ['details', 'Детали плана и сетапы', 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5.5 8h5M5.5 11h5'],
  ['review', 'Разбор плана', 'M2.5 3.5h7M2.5 6.5h5M2.5 9.5h4M10 13.5l-.5-2.5 5-5 2 2-5 5z'],
  ['trades', 'Сделки', 'M6.5 9.5l3-3M5 11a2.5 2.5 0 010-3.5l1.5-1.5M11 5a2.5 2.5 0 010 3.5L9.5 10'],
]

const dayTitle = (ts) => {
  const s = new Date(ts).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
const timeOf = (ts) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

// Чек-листы сетапов: общие для всех планов, ключ — название Entry Model
const CK_KEY = 'setupChecklists.v1'
function useChecklists() {
  const row = useLiveQuery(() => db.meta.get(CK_KEY), [], undefined)
  return row?.value || {}
}
async function saveChecklist(model, items) {
  const row = await db.meta.get(CK_KEY)
  const v = { ...(row?.value || {}) }
  if (items.length) v[model] = items
  else delete v[model]
  await db.meta.put({ key: CK_KEY, value: v })
}

// Один выбранный сетап: тип, название и его чек-лист (отметки хранятся в плане, сам список — общий)
function SetupBlock({ model, cat, items, done, onToggle, onEdit, onRemove }) {
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const open = () => { setText(items.join('\n')); setEdit(true) }
  const save = async () => {
    await saveChecklist(model, text.split('\n').map((x) => x.trim()).filter(Boolean))
    setEdit(false)
    onEdit?.()
  }
  const doneN = items.filter((x) => done.includes(x)).length
  return (
    <div className="sb">
      <div className="sb-head">
        <div className="sb-title">
          <b>{model}</b>
          <span className="sb-sub">{cat || 'Без типа'}{items.length > 0 && ` · ${doneN}/${items.length}`}</span>
        </div>
        <button type="button" className="ghost small" onClick={edit ? () => setEdit(false) : open}>{edit ? 'Отмена' : 'Править чек-лист'}</button>
        <button type="button" className="danger small" title="Убрать сетап из плана" onClick={onRemove}>✕</button>
      </div>
      {edit ? (
        <div className="sb-edit">
          <AutoTextarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Один пункт — одна строка" autoFocus />
          <div className="hint">Чек-лист общий для этого сетапа: он будет таким же в других планах.</div>
          <button type="button" onClick={save}>Сохранить чек-лист</button>
        </div>
      ) : items.length === 0 ? (
        <div className="sb-empty">Чек-лист пока пуст. «Править чек-лист» — добавь пункты.</div>
      ) : (
        <ul className="ck">
          {items.map((it) => (
            <li key={it}>
              <label className={done.includes(it) ? 'on' : ''}>
                <input type="checkbox" checked={done.includes(it)} onChange={() => onToggle(it)} />
                <span>{it}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function PlanEditorV2({ plan, onDelete, go }) {
  const [p, setP] = useState(() => pick(plan))
  const latest = useRef(p)
  const timer = useRef(null)
  const [tradeModal, setTradeModal] = useState(null)
  const [picker, setPicker] = useState(false)
  const [pickCat, setPickCat] = useState('')
  const [customTf, setCustomTf] = useState(null) // null — поле закрыто
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [mistake, setMistake] = useState('')

  const cats = useParamCats()
  const { get: getOpts } = useParamOptions()
  const checklists = useChecklists()
  const modelOpts = getOpts(PARAMS.find((x) => x.key === 'entryModel'))

  const attached = useLiveQuery(
    () => db.trades.filter((t) => t.planId === plan.id && !t.deleted).toArray().then((a) => a.sort(byOpenedDesc)),
    [plan.id],
    []
  )

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
        savePlan(plan.id, latest.current)
      }
    },
    [plan.id]
  )
  const update = (patch) => {
    const next = { ...latest.current, ...patch }
    latest.current = next
    setP(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      savePlan(plan.id, next)
    }, 500)
  }

  const [tab, setTabState] = useState(() => {
    try { const v = sessionStorage.getItem('plantab:' + plan.id); return TABS.some((x) => x[0] === v) ? v : 'details' } catch { return 'details' }
  })
  const setTab = (v) => { setTabState(v); try { sessionStorage.setItem('plantab:' + plan.id, v) } catch {} }

  const info = useMemo(() => {
    const real = attached.filter((t) => !isMissed(t))
    const sides = new Set(real.map((t) => (t.side === 'short' ? 'short' : 'long')))
    return { sides, s: summarize(attached) }
  }, [attached])

  const created = plan.createdAt && plan.createdAt > 9.5e11 ? new Date(plan.createdAt) : null

  // ----- сетапы -----
  const setups = p.setups
  const typeOf = (m) => catOf(cats, 'entryModel', m)
  const types = [...new Set(setups.map((x) => typeOf(x.model)).filter(Boolean))]
  const addSetup = (model) => {
    if (setups.some((x) => x.model === model)) return
    update({ setups: [...latest.current.setups, { id: uuid(), model, done: [] }] })
    setPicker(false)
  }
  const patchSetup = (id, patch) => update({ setups: latest.current.setups.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const toggleItem = (s, it) => patchSetup(s.id, { done: s.done.includes(it) ? s.done.filter((x) => x !== it) : [...s.done, it] })
  const pickList = modelOpts.filter((m) => !pickCat || typeOf(m) === pickCat)

  // ----- разбор по таймфреймам -----
  const blocks = p.tfBlocks
  const tfKeys = blocks.map((b) => b.tf)
  const addTf = (tf) => {
    if (latest.current.tfBlocks.some((b) => b.tf === tf)) return
    update({ tfBlocks: [...latest.current.tfBlocks, { id: uuid(), tf, html: '', imgs: [] }] })
  }
  const patchBlock = (id, patch) => update({ tfBlocks: latest.current.tfBlocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })
  const removeBlock = (b) => {
    if ((b.html || b.imgs.length) && !confirm('Убрать ' + b.tf + ' вместе с описанием и скриншотами?')) return
    update({ tfBlocks: latest.current.tfBlocks.filter((x) => x.id !== b.id) })
  }
  const setIoc = (k, v) => update({ ioc: { ...latest.current.ioc, [k]: v } })

  // ----- адаптация / ошибки -----
  const addAdapt = () => update({ adapt: [{ id: uuid(), createdAt: Date.now(), img: '', text: '' }, ...latest.current.adapt] })
  const patchAdapt = (id, patch) => update({ adapt: latest.current.adapt.map((u) => (u.id === id ? { ...u, ...patch } : u)) })
  const addMistake = () => {
    const t = mistake.trim()
    if (!t) return
    update({ mistakes: [...latest.current.mistakes, { id: uuid(), text: t }] })
    setMistake('')
  }

  // ----- сделка из плана: символ, направление, модель входа и привязка к плану подставляются сами -----
  const startTrade = async () => {
    const f = { symbol: latest.current.symbol, planId: plan.id }
    if (latest.current.dir) f.side = latest.current.dir
    const first = latest.current.setups[0]
    if (first) f.params = { entryModel: first.model }
    const trade = await addTrade(newTradeData(f))
    setTradeModal({ trade, isNew: true })
  }


  const side = (
    <aside className="pl-side">
      {info.s.total + info.s.missed > 0 && (
        <div className="card">
          <h2>Итоги плана</h2>
          <TradeCounts total={info.s.total} win={info.s.winCount} loss={info.s.lossCount} be={info.s.beCount} open={info.s.open} missed={info.s.missed} />
          <div className="pl-stats">
            <div><span>PnL</span><b className={sign(info.s.pctTotal ?? info.s.totalPnl)}>{info.s.pctTotal != null ? (info.s.pctTotal > 0 ? '+' : '') + fmt(info.s.pctTotal) + '%' : money(info.s.totalPnl)}</b></div>
            <div><span>Ср. R</span><b className={sign(info.s.avgR)}>{info.s.avgR == null ? '—' : fmt(info.s.avgR)}</b></div>
            <div><span>Винрейт</span><b>{info.s.winrate == null ? '—' : fmt(info.s.winrate, 0) + '%'}</b></div>
          </div>
        </div>
      )}
      <div className="card mist">
        <div className="mist-head"><h2>Ошибки, которых избегаем</h2><span className="mist-n">{p.mistakes.length}</span></div>
        {p.mistakes.length === 0 ? <div className="pl-box-s">Разбор пуст.</div> : (
          <ul className="mist-list">
            {p.mistakes.map((m) => (
              <li key={m.id}>
                <span>{m.text}</span>
                <button type="button" className="ghost small" title="Убрать" onClick={() => update({ mistakes: latest.current.mistakes.filter((x) => x.id !== m.id) })}>✕</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mist-add">
          <input value={mistake} onChange={(e) => setMistake(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMistake() } }} placeholder="Добавить ошибку…" />
          <button type="button" onClick={addMistake} disabled={!mistake.trim()}>+</button>
        </div>
      </div>
      <div className="card">
        <h2>Заметки</h2>
        <NotesLinker kind="plan" id={plan.id} go={go} />
      </div>
    </aside>
  )

  return (
    <>
      <div className="pl-tabs" role="tablist" aria-label="Разделы плана">
        {TABS.map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={'pl-tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={icon} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {label}
            {id === 'trades' && attached.length > 0 && <span className="pl-badge">{attached.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'details' && (
        <div className="pl-grid">
          <section className="card pl-main">
            <div className="pl-col">
              <h2>Детали плана</h2>
              <div className="pl-row"><span>Статус</span>
                <select className={'pl-status st-' + p.status} value={p.status} onChange={(e) => update({ status: e.target.value })}>
                  {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div className="pl-row"><span>Пара</span>
                <SymbolInput className="pl-sym" value={p.symbol} onChange={(v) => update({ symbol: v })} placeholder="Выбери инструмент" />
              </div>
              <div className="pl-row"><span>Направление</span>
                <select value={p.dir} onChange={(e) => update({ dir: e.target.value })}>
                  <option value="">{info.sides.size ? 'По сделкам: ' + [...info.sides].map((x) => (x === 'long' ? 'Лонг' : 'Шорт')).join(' + ') : '—'}</option>
                  <option value="long">Лонг</option>
                  <option value="short">Шорт</option>
                </select>
              </div>
              <div className="pl-row"><span>Таймфреймы</span><b>{tfKeys.length ? tfKeys.join(' · ') : <i className="pl-dim">—</i>}</b></div>
              <div className="pl-row"><span>Дата</span>
                <input type="date" className="pl-date" value={p.date} onChange={(e) => update({ date: e.target.value })} />
              </div>
              <div className="pl-row"><span>Действителен до</span>
                <span className="pl-until">
                  <input type="date" className="pl-date" value={p.until} min={p.date || undefined} onChange={(e) => update({ until: e.target.value })} />
                  {p.until ? <button type="button" className="ghost small" onClick={() => update({ until: '' })}>Без срока</button> : <i className="pl-dim">без срока</i>}
                </span>
              </div>
              {created && <div className="pl-row"><span>Создан</span><b>{created.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })}</b></div>}
            </div>

            <div className="pl-col">
              <h2>Сетапы и чек-лист</h2>
              <div className="pl-row"><span>Тип</span><b>{types.length ? types.join(' · ') : <i className="pl-dim">—</i>}</b></div>
              <div className="pl-row top"><span>Сетап</span>
                <b className="pl-models">{setups.length ? setups.map((x) => <span key={x.id} className="pl-model">{x.model}</span>) : <i className="pl-dim">—</i>}</b>
              </div>
              {setups.length === 0 && !picker && <div className="pl-box-s pl-hint">Выберите «Тип», чтобы увидеть сетапы этого типа и их чек-лист.</div>}
              <div className="pl-pick-btn">
                <button type="button" className="ghost" onClick={() => setPicker((v) => !v)}>{picker ? 'Закрыть' : setups.length ? '+ Ещё сетап' : 'Выбрать сетап'}</button>
              </div>
              {picker && (
                <div className="sp">
                  <div className="sp-types">
                    {['', ...ENTRY_CATS].map((c) => (
                      <button key={c || 'all'} type="button" className={'chip' + (pickCat === c ? ' active' : '')} onClick={() => setPickCat(c)}>{c || 'Все типы'}</button>
                    ))}
                  </div>
                  {pickList.length === 0 ? <div className="pl-box-s">В этом типе пока нет сетапов. Entry Model добавляются на вкладке Trades в форме сделки.</div> : (
                    <ul className="sp-list">
                      {pickList.map((m) => {
                        const on = setups.some((x) => x.model === m)
                        return (
                          <li key={m}>
                            <button type="button" disabled={on} onClick={() => addSetup(m)}>
                              <span>{m}</span>
                              <i>{typeOf(m) || 'без типа'}{on ? ' · выбран' : ''}</i>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}
              {setups.map((x) => (
                <SetupBlock
                  key={x.id}
                  model={x.model}
                  cat={typeOf(x.model)}
                  items={checklists[x.model] || []}
                  done={x.done}
                  onToggle={(it) => toggleItem(x, it)}
                  onRemove={() => update({ setups: latest.current.setups.filter((s) => s.id !== x.id) })}
                />
              ))}
            </div>
          </section>
          {side}
        </div>
      )}

      {tab === 'review' && (
        <div className="pl-grid">
          <div className="pl-stack">
            <section className="card tf-card">
              <h2>Разбор по таймфреймам</h2>
              <div className="tf-add">
                <span className="hint">Добавить TF:</span>
                {TF_PRESETS.map((tf) => (
                  <button key={tf} type="button" className="chip" disabled={tfKeys.includes(tf)} onClick={() => addTf(tf)}>+ {tf}</button>
                ))}
              </div>
              {blocks.map((b) => (
                <div key={b.id} className="tf-sec">
                  <span className="tf-name">{b.tf}</span>
                  <div className="tf-block">
                    <div className="tf-desc">
                      <span className="tf-lbl">Описание</span>
                      <RichEditor value={b.html} onChange={(v) => patchBlock(b.id, { html: v })} placeholder="Что ты увидел на этом ТФ, почему это важно, что должно было случиться дальше." />
                    </div>
                    <div className="tf-shots">
                      <div className="tf-shots-head"><span className="tf-lbl">Скриншоты</span><button type="button" className="ghost small tf-x" title={'Убрать ' + b.tf} aria-label={'Убрать ' + b.tf} onClick={() => removeBlock(b)}>✕</button></div>
                      <ShotsDrop imgs={b.imgs} onChange={(v) => patchBlock(b.id, { imgs: v })} />
                    </div>
                  </div>
                </div>
              ))}
              <div className="ioc">
                {IOC.map(([k, label, ph]) => (
                  <label key={k}>
                    <span>{label}</span>
                    <AutoTextarea value={p.ioc[k] || ''} onChange={(e) => setIoc(k, e.target.value)} placeholder={ph} />
                  </label>
                ))}
              </div>
            </section>

            <div className="pl-sec-head"><h3><i className="dot adapt" />Адаптация плана</h3><span className="spacer" /><button type="button" onClick={addAdapt}>+ Добавить</button></div>
            {p.adapt.length === 0 ? <div className="pl-empty-box">Адаптаций плана пока нет</div> : (
              <div className="row2">
                {p.adapt.map((u) => (
                  <ShotCard
                    key={u.id}
                    title={dayTitle(u.createdAt)}
                    subtitle={timeOf(u.createdAt)}
                    img={u.img}
                    text={u.text}
                    onImg={(v) => patchAdapt(u.id, { img: v })}
                    onText={(v) => patchAdapt(u.id, { text: v })}
                    onRemove={() => confirm('Удалить эту адаптацию?') && update({ adapt: latest.current.adapt.filter((x) => x.id !== u.id) })}
                    placeholder="Что изменилось в плане и почему"
                  />
                ))}
              </div>
            )}

            <div className="pl-sec-head"><h3><i className="dot out" />Итог плана</h3></div>
            <div className="pl-out-sel">
              <label>Narrative Result
                <select className={'res ' + ({ worked: 'profit', failed: 'loss', progress: 'prog' }[p.narrative] || '')} value={p.narrative} onChange={(e) => update({ narrative: e.target.value })}>
                  <option value="">Не выбран</option>
                  <option value="worked">Отработал</option>
                  <option value="failed">Не отработал</option>
                  <option value="progress">В процессе отработки</option>
                </select>
              </label>
              <label>Weekly Result
                <select className={'res ' + p.result} value={p.result} onChange={(e) => update({ result: e.target.value })}>
                  <option value="">Итог: не выбран</option>
                  <option value="profit">Прибыльная</option>
                  <option value="loss">Убыточная</option>
                  <option value="be">Безубыточная</option>
                </select>
              </label>
            </div>
            {!p.outcome && !p.outcomeImg && !outcomeOpen ? (
              <button type="button" className="pl-empty-box pl-empty-btn" onClick={() => setOutcomeOpen(true)}>Итога плана пока нет · написать итог</button>
            ) : (
              <ShotCard
                title="Итог плана"
                img={p.outcomeImg}
                text={p.outcome}
                onImg={(v) => update({ outcomeImg: v })}
                onText={(v) => update({ outcome: v })}
                placeholder="Что отработало, что нет, что заберу в следующий план"
              />
            )}
          </div>
          {side}
        </div>
      )}

      {tab === 'trades' && (
        <section className="card pl-trades">
          <div className="pl-trades-head">
            <h2>Сделки из этого плана</h2>
            <span className="spacer" />
            <button type="button" className="pl-intrade" onClick={startTrade}>В сделку</button>
          </div>
          {attached.length === 0 ? (
            <div className="pl-trades-empty">
              <span className="pl-trades-ico" aria-hidden="true"><svg viewBox="0 0 16 16" width="20" height="20"><path d="M6.5 9.5l3-3M5 11a2.5 2.5 0 010-3.5l1.5-1.5M11 5a2.5 2.5 0 010 3.5L9.5 10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
              пока нет — «В сделку» создаст её со всем прикреплённым
            </div>
          ) : (
            <TradesList trades={attached} onAdd={startTrade} onOpen={(t) => go('trades', { tradeId: t.id, back: { weekStart: plan.weekStart, planId: plan.id } })} />
          )}
        </section>
      )}

      <div className="plan-footer">
        <button className="danger" onClick={() => confirm('Удалить этот план?') && onDelete()}>Удалить план</button>
      </div>

      {tradeModal && (
        <TradeModal
          title={(tradeModal.isNew ? 'Новая сделка' : 'Редактировать сделку') + (p.symbol ? ' · ' + p.symbol : '')}
          initial={tradeToForm(tradeModal.trade)}
          tradeId={tradeModal.trade.id}
          go={go}
          onClose={() => setTradeModal(null)}
          onSave={(d) => updateTrade(tradeModal.trade.id, d)}
        />
      )}
    </>
  )
}
