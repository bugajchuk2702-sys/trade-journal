import React, { useEffect, useId, useRef, useState } from 'react'

// Инструменты, которые торгуются. Для каждого — свой значок.
// «Совпадение» считаем без разделителей: EUR/USD = EURUSD = eur-usd.
export const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9А-ЯЁ]/g, '')

// ---- Круглые флаги (упрощённые, нарисованы вручную) ----
const Flag = ({ id, children }) => (
  <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <defs><clipPath id={id}><circle cx="12" cy="12" r="12" /></clipPath></defs>
    <g clipPath={`url(#${id})`}>{children}</g>
  </svg>
)

// Пятиконечная звезда: центр, внешний радиус
const star = (cx, cy, R) => {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.382 : R
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`)
  }
  return pts.join(' ')
}

const FLAGS = {
  // США: 13 полос и синее поле с рядами звёзд (5-4-5-4-5)
  US: (id) => {
    const h = 24 / 13
    const rows = [[1.5, 5], [3.45, 4], [5.4, 5], [7.35, 4], [9.3, 5], [11.25, 4]]
    return (
      <Flag id={id}>
        <rect width="24" height="24" fill="#fff" />
        {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 2 * h} width="24" height={h} fill="#c8202f" />)}
        <rect width="12.6" height={h * 7} fill="#1f3a8a" />
        {rows.flatMap(([y, n], r) => Array.from({ length: n }, (_, i) => {
          const step = 11.2 / 5
          const x = n === 5 ? 1.4 + i * step : 1.4 + step / 2 + i * step
          return <polygon key={r + '-' + i} points={star(x, y, 0.95)} fill="#fff" />
        }))}
      </Flag>
    )
  },
  // Евросоюз: 12 звёзд по кругу
  EU: (id) => (
    <Flag id={id}>
      <rect width="24" height="24" fill="#1f4aa8" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2
        return <polygon key={i} points={star(12 + Math.cos(a) * 7.2, 12 + Math.sin(a) * 7.2, 1.7)} fill="#ffd617" />
      })}
    </Flag>
  ),
  // Великобритания: настоящий Union Jack (диагональные красные полосы смещены), берём центральный квадрат флага
  GB: (id) => (
    <svg viewBox="15 0 30 30" width="100%" height="100%" aria-hidden="true">
      <defs>
        <clipPath id={id + 'r'}><circle cx="30" cy="15" r="15" /></clipPath>
        <clipPath id={id + 't'}><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}r)`}>
        <rect width="60" height="30" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#c8102e" strokeWidth="4" clipPath={`url(#${id}t)`} />
        <path d="M30,0 V30 M0,15 H60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 V30 M0,15 H60" stroke="#c8102e" strokeWidth="6" />
      </g>
    </svg>
  ),
  DE: (id) => (
    <Flag id={id}>
      <rect width="24" height="8" y="0" fill="#1a1a1a" />
      <rect width="24" height="8" y="8" fill="#d6252b" />
      <rect width="24" height="8" y="16" fill="#f5c400" />
    </Flag>
  ),
  JP: (id) => (
    <Flag id={id}>
      <rect width="24" height="24" fill="#f4f4f4" />
      <circle cx="12" cy="12" r="6" fill="#c8102e" />
    </Flag>
  ),
  CH: (id) => (
    <Flag id={id}>
      <rect width="24" height="24" fill="#d52b1e" />
      <rect x="9.6" y="4.6" width="4.8" height="14.8" fill="#fff" />
      <rect x="4.6" y="9.6" width="14.8" height="4.8" fill="#fff" />
    </Flag>
  ),
  AU: (id) => (
    <Flag id={id}>
      <rect width="24" height="24" fill="#1c2f7a" />
      <rect width="12" height="12" fill="#243b8f" />
      <path d="M0 0L12 12M12 0L0 12" stroke="#fff" strokeWidth="2.2" />
      <path d="M6 0V12M0 6H12" stroke="#fff" strokeWidth="3.4" />
      <path d="M6 0V12M0 6H12" stroke="#cf2b3d" strokeWidth="1.8" />
      {[[18, 6], [17, 17], [8, 19], [21, 13]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.3" fill="#fff" />)}
    </Flag>
  ),
}

// Золото: стопка слитков на золотистом фоне (нарисовано вручную)
const Gold = ({ id }) => {
  const bar = (x, y, w, h, k) => (
    <g key={k}>
      <path d={`M${x} ${y + h} L${x + w} ${y + h} L${x + w - h * 0.5} ${y} L${x + h * 0.5} ${y} Z`} fill={`url(#${id}b)`} stroke="#7a4a00" strokeWidth=".6" strokeLinejoin="round" />
      <path d={`M${x + h * 0.5 + 0.6} ${y + 1.1} L${x + w - h * 0.5 - 0.6} ${y + 1.1}`} stroke="#ffffff" strokeWidth="1" strokeLinecap="round" opacity=".9" />
    </g>
  )
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'g'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0b324" />
          <stop offset="1" stopColor="#b86f00" />
        </linearGradient>
        <linearGradient id={id + 'b'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="1" stopColor="#ffc933" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="12" fill={`url(#${id}g)`} />
      {bar(2.6, 13.4, 9.6, 5.2, 'l')}
      {bar(11.8, 13.4, 9.6, 5.2, 'r')}
      {bar(7.2, 7.8, 9.6, 5.2, 't')}
    </svg>
  )
}

const Bitcoin = () => (
  <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#f7931a" />
    <g fill="#fff">
      <path d="M8.6 6.8h4.1c1.9 0 3 .9 3 2.4 0 1-.6 1.8-1.5 2.1 1.2.3 1.9 1.2 1.9 2.4 0 1.7-1.3 2.7-3.3 2.7H8.6V6.8zm2 1.7v2.2h1.7c.8 0 1.3-.4 1.3-1.1s-.5-1.1-1.3-1.1h-1.7zm0 3.8v2.4h2c.9 0 1.4-.5 1.4-1.2s-.5-1.2-1.4-1.2h-2z" />
      <rect x="10.2" y="5" width="1.3" height="2.2" rx=".4" />
      <rect x="12.6" y="5" width="1.3" height="2.2" rx=".4" />
      <rect x="10.2" y="16.8" width="1.3" height="2.2" rx=".4" />
      <rect x="12.6" y="16.8" width="1.3" height="2.2" rx=".4" />
    </g>
  </svg>
)

// code — как отображается, a/b — значки (пара валют = два флага)
export const SYMBOLS = [
  { code: 'EUR/USD', icons: ['EU', 'US'] },
  { code: 'GBP/USD', icons: ['GB', 'US'] },
  { code: 'GER40', icons: ['DE'] },
  { code: 'XAU/USD', icons: ['XAU'] },
  { code: 'BTC', icons: ['BTC'] },
  { code: 'JP225', icons: ['JP'] },
]

function One({ kind, uid }) {
  if (kind === 'XAU') return <Gold id={uid} />
  if (kind === 'BTC') return <Bitcoin />
  return FLAGS[kind](uid)
}

// Значок инструмента. Для неизвестного инструмента — серый кружок с буквами.
export function SymbolIcon({ symbol, size = 22 }) {
  const uid = useId().replace(/:/g, '')
  const known = SYMBOLS.find((s) => norm(s.code) === norm(symbol))
  const cls = { width: size, height: size }
  if (!known) {
    const t = String(symbol || '?').replace(/[^A-Za-zА-Яа-я0-9]/g, '').slice(0, 2).toUpperCase() || '?'
    return (
      <span className="sico sico-generic" style={{ ...cls, fontSize: size * 0.4 }} aria-hidden="true">{t}</span>
    )
  }
  if (known.icons.length === 1) {
    return <span className="sico" style={cls}><One kind={known.icons[0]} uid={uid + 'a'} /></span>
  }
  // пара: два перекрывающихся значка
  const w = size * 1.7
  return (
    <span className="sico-pair" style={{ width: w, height: size }} aria-hidden="true">
      <span className="sico" style={cls}><One kind={known.icons[0]} uid={uid + 'a'} /></span>
      <span className="sico second" style={{ ...cls, left: size * 0.7 }}><One kind={known.icons[1]} uid={uid + 'b'} /></span>
    </span>
  )
}

// Текстовое поле с выпадающим списком инструментов (можно и вписать свой).
export function SymbolInput({ value, onChange, placeholder, autoFocus, required, className, style }) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(-1)
  const wrap = useRef(null)

  const q = norm(value)
  const list = SYMBOLS // это выбор из списка, не ввод текста

  useEffect(() => setHi(-1), [value, open])
  useEffect(() => {
    if (!open) return
    const off = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])

  const pick = (code) => {
    onChange(code)
    setOpen(false)
  }

  const onKey = (e) => {
    if (e.key === 'Escape') return setOpen(false)
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return setOpen(true)
    if (!list.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % list.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h <= 0 ? list.length - 1 : h - 1)) }
    else if (e.key === 'Enter' && open && hi >= 0) { e.preventDefault(); pick(list[hi].code) }
  }

  const pair = SYMBOLS.find((s) => norm(s.code) === q)?.icons.length === 2
  const iconW = pair ? 22 * 1.7 : 22

  return (
    <div className={'symbox ' + (className || '')} ref={wrap} style={style}>
      <span className="symbox-ico" style={{ width: iconW }}>
        {value ? <SymbolIcon symbol={value} size={22} /> : <span className="sico sico-empty" style={{ width: 22, height: 22 }} />}
      </span>
      <input
        autoFocus={autoFocus}
        required={required}
        autoComplete="off"
        style={{ paddingLeft: 20 + iconW }}
        value={value}
        className="symbox-input"
        inputMode="none"
        onChange={() => {}}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          // печатать здесь не нужно — только выбирать из списка
          if (e.key === 'Enter' && !open) { e.preventDefault(); setOpen(true); return }
          if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') e.preventDefault()
          onKey(e)
        }}
        onPaste={(e) => e.preventDefault()}
        onDrop={(e) => e.preventDefault()}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open}
      />
      <svg className="symbox-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {open && list.length > 0 && (
        <ul className="symlist" role="listbox">
          {list.map((s, i) => (
            <li key={s.code}>
              <button
                type="button"
                role="option"
                className={'symopt' + (i === hi ? ' hi' : '') + (norm(s.code) === q ? ' sel' : '')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s.code)}
              >
                <span className="symopt-ico"><SymbolIcon symbol={s.code} size={22} /></span>
                <span>{s.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
