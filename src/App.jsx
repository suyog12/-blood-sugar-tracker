import { useEffect, useMemo, useRef, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceArea, CartesianGrid } from 'recharts'
import { isConfigured, fetchBin, updateBin } from './storage'

const MEAL_CONTEXTS = [
  { id: 'fasting', label: 'Fasting' },
  { id: 'before_meal', label: 'Before meal' },
  { id: 'after_meal', label: 'After meal' },
  { id: 'bedtime', label: 'Bedtime' },
  { id: 'random', label: 'Random' }
]

const LOCAL_CACHE_KEY = 'glucose_cache_v1'

function loadCache() {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveCache(d) {
  localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(d))
}

function nowLocalIso() {
  const d = new Date()
  d.setSeconds(0, 0)
  const tz = d.getTimezoneOffset() * 60000
  return new Date(d - tz).toISOString().slice(0, 16)
}

function fmtDateTime(iso) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  })
}

function statusFor(value, min, max) {
  const v = Number(value)
  if (v < min) return { label: 'Low', tone: 'low' }
  if (v > max) return { label: 'High', tone: 'high' }
  return { label: 'In range', tone: 'good' }
}

function toneClasses(tone) {
  switch (tone) {
    case 'low': return 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
    case 'high': return 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
    case 'good': return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
    default: return 'bg-zinc-700/40 text-zinc-300 border border-zinc-600/40'
  }
}

export default function App() {
  const [tab, setTab] = useState('log')
  const [data, setData] = useState(() => loadCache() || { readings: [], targetMin: 70, targetMax: 140 })
  const [editing, setEditing] = useState(null)
  const [syncStatus, setSyncStatus] = useState('idle')
  const [syncError, setSyncError] = useState(null)
  const [lastSync, setLastSync] = useState(null)
  const saveTimer = useRef(null)
  const skipNextSave = useRef(true)
  const configured = isConfigured()

  useEffect(() => {
    if (configured) pullFromCloud()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    saveCache(data)
    if (skipNextSave.current) {
      skipNextSave.current = false
      return
    }
    if (!configured) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(pushToCloud, 800)
    return () => saveTimer.current && clearTimeout(saveTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  async function pullFromCloud() {
    setSyncStatus('syncing')
    setSyncError(null)
    try {
      const remote = await fetchBin()
      skipNextSave.current = true
      setData(remote)
      setLastSync(new Date())
      setSyncStatus('idle')
    } catch (err) {
      setSyncError(err.message)
      setSyncStatus('error')
    }
  }

  async function pushToCloud() {
    setSyncStatus('syncing')
    setSyncError(null)
    try {
      await updateBin(data)
      setLastSync(new Date())
      setSyncStatus('idle')
    } catch (err) {
      setSyncError(err.message)
      setSyncStatus('error')
    }
  }

  function upsertReading(entry) {
    setData(prev => {
      const idx = prev.readings.findIndex(r => r.id === entry.id)
      let readings
      if (idx >= 0) {
        readings = [...prev.readings]
        readings[idx] = entry
      } else {
        readings = [entry, ...prev.readings]
      }
      readings.sort((a, b) => new Date(b.takenAt) - new Date(a.takenAt))
      return { ...prev, readings }
    })
  }

  function deleteReading(id) {
    setData(prev => ({ ...prev, readings: prev.readings.filter(r => r.id !== id) }))
  }

  function updateTargets(targetMin, targetMax) {
    setData(prev => ({ ...prev, targetMin, targetMax }))
  }

  return (
    <div className="min-h-full max-w-2xl mx-auto px-5 pt-7 pb-32 md:pb-12">
      <Header
        syncStatus={syncStatus}
        syncError={syncError}
        lastSync={lastSync}
        configured={configured}
        onRefresh={pullFromCloud}
      />

      <div className="mt-7 fade-in" key={tab}>
        {tab === 'log' && (
          <LogForm
            data={data}
            editing={editing}
            onClearEditing={() => setEditing(null)}
            onSave={(entry) => {
              upsertReading(entry)
              setEditing(null)
              setTab('history')
            }}
          />
        )}
        {tab === 'history' && (
          <History
            data={data}
            onEdit={(r) => { setEditing(r); setTab('log') }}
            onDelete={deleteReading}
          />
        )}
        {tab === 'trends' && <Trends data={data} />}
        {tab === 'settings' && (
          <Settings
            data={data}
            onTargetsChange={updateTargets}
            onPull={pullFromCloud}
            configured={configured}
          />
        )}
      </div>

      <TabBar tab={tab} onChange={(t) => { if (t !== 'log') setEditing(null); setTab(t) }} />
    </div>
  )
}

function Header({ syncStatus, syncError, lastSync, configured, onRefresh }) {
  const dot = syncStatus === 'syncing' ? 'bg-sky-400 animate-pulse'
    : syncStatus === 'error' ? 'bg-rose-400'
    : configured ? 'bg-emerald-400' : 'bg-zinc-500'
  const label = !configured ? 'Local only'
    : syncStatus === 'syncing' ? 'Syncing'
    : syncStatus === 'error' ? 'Sync error'
    : lastSync ? `Synced ${lastSync.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Synced'

  return (
    <header>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-medium">Personal log</p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-zinc-100 tracking-tight mt-1">
            Glucose<span className="text-emerald-400">.</span>
          </h1>
        </div>
        <button
          onClick={onRefresh}
          disabled={!configured || syncStatus === 'syncing'}
          className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          <span className={`w-2 h-2 rounded-full ${dot}`} />
          {label}
        </button>
      </div>
      {syncError && (
        <p className="mt-3 text-xs text-rose-300/90 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2 break-words">
          {syncError}
        </p>
      )}
    </header>
  )
}

function LogForm({ data, editing, onClearEditing, onSave }) {
  const blank = {
    id: '',
    value: '',
    takenAt: nowLocalIso(),
    context: 'before_meal',
    food: '',
    notes: ''
  }
  const [form, setForm] = useState(editing ? { ...editing, takenAt: editing.takenAt.slice(0, 16) } : blank)

  useEffect(() => {
    setForm(editing ? { ...editing, takenAt: editing.takenAt.slice(0, 16) } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  function update(k, v) {
    setForm(prev => ({ ...prev, [k]: v }))
  }

  function submit(e) {
    e.preventDefault()
    const value = parseFloat(form.value)
    if (!value || value <= 0) return
    onSave({
      ...form,
      id: form.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
      value,
      takenAt: new Date(form.takenAt).toISOString(),
      food: form.food.trim(),
      notes: form.notes.trim()
    })
  }

  const status = form.value ? statusFor(form.value, data.targetMin, data.targetMax) : null

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-medium text-zinc-100">
          {editing ? 'Edit reading' : 'New reading'}
        </h2>
        {editing && (
          <button type="button" onClick={onClearEditing} className="text-xs text-zinc-400 hover:text-zinc-200">
            Cancel edit
          </button>
        )}
      </div>

      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5">
        <label className="block text-xs uppercase tracking-wider text-zinc-500 font-medium mb-2">
          Blood sugar (mg/dL)
        </label>
        <div className="flex items-baseline gap-3">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            autoFocus={!editing}
            value={form.value}
            onChange={(e) => update('value', e.target.value)}
            placeholder="0"
            className="bg-transparent border-none outline-none font-mono text-5xl md:text-6xl font-semibold text-zinc-100 w-full placeholder:text-zinc-700"
            required
          />
          {status && (
            <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium ${toneClasses(status.tone)}`}>
              {status.label}
            </span>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-2">
          Target range: {data.targetMin}-{data.targetMax} mg/dL
        </p>
      </div>

      <Field label="When">
        <input
          type="datetime-local"
          value={form.takenAt}
          onChange={(e) => update('takenAt', e.target.value)}
          className="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 outline-none focus:border-emerald-500/50"
          required
        />
      </Field>

      <Field label="Context">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {MEAL_CONTEXTS.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => update('context', c.id)}
              className={`px-3 py-2.5 rounded-xl text-sm font-medium transition border ${
                form.context === c.id
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Food / meal" optional>
        <input
          type="text"
          value={form.food}
          onChange={(e) => update('food', e.target.value)}
          placeholder="oatmeal with berries"
          className="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-emerald-500/50"
        />
      </Field>

      <Field label="Notes" optional>
        <textarea
          value={form.notes}
          onChange={(e) => update('notes', e.target.value)}
          rows={3}
          placeholder="medication, exercise, how you felt"
          className="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-emerald-500/50 resize-none"
        />
      </Field>

      <button
        type="submit"
        className="w-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold py-4 rounded-xl transition active:scale-[0.99]"
      >
        {editing ? 'Save changes' : 'Save reading'}
      </button>
    </form>
  )
}

function Field({ label, optional, children }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500 font-medium mb-2">
        {label}
        {optional && <span className="text-zinc-600 normal-case tracking-normal">optional</span>}
      </label>
      {children}
    </div>
  )
}

function History({ data, onEdit, onDelete }) {
  const grouped = useMemo(() => {
    const map = new Map()
    for (const r of data.readings) {
      const key = new Date(r.takenAt).toLocaleDateString(undefined, {
        weekday: 'long', month: 'long', day: 'numeric'
      })
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(r)
    }
    return Array.from(map.entries())
  }, [data.readings])

  if (data.readings.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="font-display text-xl text-zinc-300">No readings yet</p>
        <p className="text-sm text-zinc-500 mt-2">Tap Log to add your first one.</p>
      </div>
    )
  }

  return (
    <div className="space-y-7">
      <h2 className="font-display text-2xl font-medium text-zinc-100">History</h2>
      {grouped.map(([date, items]) => (
        <section key={date}>
          <h3 className="text-xs uppercase tracking-wider text-zinc-500 font-medium mb-3">{date}</h3>
          <ul className="space-y-2">
            {items.map(r => (
              <ReadingCard
                key={r.id}
                reading={r}
                data={data}
                onEdit={() => onEdit(r)}
                onDelete={() => {
                  if (confirm('Delete this reading?')) onDelete(r.id)
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function ReadingCard({ reading, data, onEdit, onDelete }) {
  const status = statusFor(reading.value, data.targetMin, data.targetMax)
  const ctx = MEAL_CONTEXTS.find(c => c.id === reading.context)
  return (
    <li className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 hover:border-zinc-700 transition">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-3xl font-semibold text-zinc-100 tabular-nums">{reading.value}</span>
          <span className="text-xs text-zinc-500">mg/dL</span>
        </div>
        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${toneClasses(status.tone)}`}>
          {status.label}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
        <span>{fmtDateTime(reading.takenAt)}</span>
        {ctx && <span className="text-zinc-500">• {ctx.label}</span>}
      </div>
      {(reading.food || reading.notes) && (
        <div className="mt-3 space-y-1 text-sm text-zinc-300">
          {reading.food && <p><span className="text-zinc-500">Food: </span>{reading.food}</p>}
          {reading.notes && <p className="text-zinc-400">{reading.notes}</p>}
        </div>
      )}
      <div className="mt-3 flex gap-2 pt-3 border-t border-zinc-800/80">
        <button onClick={onEdit} className="text-xs text-zinc-400 hover:text-emerald-300 font-medium">Edit</button>
        <span className="text-zinc-700">|</span>
        <button onClick={onDelete} className="text-xs text-zinc-400 hover:text-rose-300 font-medium">Delete</button>
      </div>
    </li>
  )
}

function Trends({ data }) {
  const [range, setRange] = useState(7)

  const { chartData, stats } = useMemo(() => {
    const since = Date.now() - range * 24 * 60 * 60 * 1000
    const filtered = data.readings
      .filter(r => new Date(r.takenAt).getTime() >= since)
      .map(r => ({
        t: new Date(r.takenAt).getTime(),
        value: Number(r.value),
        label: fmtDateTime(r.takenAt)
      }))
      .sort((a, b) => a.t - b.t)

    if (filtered.length === 0) return { chartData: [], stats: null }

    const values = filtered.map(d => d.value)
    const avg = values.reduce((s, v) => s + v, 0) / values.length
    const inRange = values.filter(v => v >= data.targetMin && v <= data.targetMax).length
    return {
      chartData: filtered,
      stats: {
        avg: Math.round(avg),
        min: Math.min(...values),
        max: Math.max(...values),
        count: values.length,
        inRangePct: Math.round((inRange / values.length) * 100)
      }
    }
  }, [data, range])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-medium text-zinc-100">Trends</h2>
        <div className="flex bg-zinc-900/60 border border-zinc-800 rounded-lg p-1">
          {[7, 30, 90].map(d => (
            <button
              key={d}
              onClick={() => setRange(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                range === d ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="text-center py-16 bg-zinc-900/40 border border-zinc-800 rounded-2xl">
          <p className="text-zinc-500 text-sm">No readings in this range yet.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Average" value={stats.avg} unit="mg/dL" />
            <Stat label="In range" value={stats.inRangePct} unit="%" />
            <Stat label="Lowest" value={stats.min} unit="mg/dL" />
            <Stat label="Highest" value={stats.max} unit="mg/dL" />
          </div>
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 pt-5">
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <ReferenceArea
                    y1={data.targetMin}
                    y2={data.targetMax}
                    fill="#10b981"
                    fillOpacity={0.08}
                    stroke="#10b981"
                    strokeOpacity={0.2}
                  />
                  <XAxis
                    dataKey="t"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    stroke="#52525b"
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis stroke="#52525b" tick={{ fontSize: 11 }} domain={['dataMin - 10', 'dataMax + 10']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid #27272a',
                      borderRadius: 8,
                      fontSize: 12
                    }}
                    labelFormatter={(t) => new Date(t).toLocaleString(undefined, {
                      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
                    })}
                    formatter={(v) => [`${v} mg/dL`, 'Reading']}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ fill: '#10b981', r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, unit }) {
  return (
    <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">{label}</p>
      <p className="font-mono text-2xl font-semibold text-zinc-100 mt-1 tabular-nums">{value}</p>
      <p className="text-[10px] text-zinc-500">{unit}</p>
    </div>
  )
}

function Settings({ data, onTargetsChange, onPull, configured }) {
  const [min, setMin] = useState(data.targetMin)
  const [max, setMax] = useState(data.targetMax)

  useEffect(() => { setMin(data.targetMin); setMax(data.targetMax) }, [data.targetMin, data.targetMax])

  function saveTargets() {
    const lo = Math.max(20, Math.min(300, Number(min) || 70))
    const hi = Math.max(lo + 10, Math.min(500, Number(max) || 140))
    onTargetsChange(lo, hi)
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `glucose-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-7">
      <h2 className="font-display text-2xl font-medium text-zinc-100">Settings</h2>

      <section className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-lg text-zinc-100">Target range</h3>
          <p className="text-xs text-zinc-500 mt-1">Used for the in/out-of-range badges.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Min (mg/dL)">
            <input
              type="number"
              value={min}
              onChange={(e) => setMin(e.target.value)}
              onBlur={saveTargets}
              className="w-full bg-zinc-950/60 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 font-mono outline-none focus:border-emerald-500/50"
            />
          </Field>
          <Field label="Max (mg/dL)">
            <input
              type="number"
              value={max}
              onChange={(e) => setMax(e.target.value)}
              onBlur={saveTargets}
              className="w-full bg-zinc-950/60 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 font-mono outline-none focus:border-emerald-500/50"
            />
          </Field>
        </div>
      </section>

      <section className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="font-display text-lg text-zinc-100">Sync</h3>
          <p className="text-xs text-zinc-500 mt-1">
            {configured
              ? 'Cloud sync is active. Your data appears on every device with this URL.'
              : 'Running in local-only mode. Set VITE_JSONBIN_BIN_ID and VITE_JSONBIN_API_KEY env vars to enable sync.'}
          </p>
        </div>
        <button
          onClick={onPull}
          disabled={!configured}
          className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium py-3 rounded-xl transition disabled:opacity-40"
        >
          Pull latest from cloud
        </button>
      </section>

      <section className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="font-display text-lg text-zinc-100">Backup</h3>
          <p className="text-xs text-zinc-500 mt-1">{data.readings.length} readings stored.</p>
        </div>
        <button
          onClick={exportJson}
          className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium py-3 rounded-xl transition"
        >
          Export as JSON
        </button>
      </section>
    </div>
  )
}

function TabBar({ tab, onChange }) {
  const items = [
    { id: 'log', label: 'Log' },
    { id: 'history', label: 'History' },
    { id: 'trends', label: 'Trends' },
    { id: 'settings', label: 'Settings' }
  ]
  return (
    <nav className="fixed bottom-0 left-0 right-0 md:static md:mt-12 md:max-w-2xl md:mx-auto z-10">
      <div className="bg-zinc-950/95 md:bg-transparent border-t md:border-t-0 border-zinc-800 backdrop-blur-md md:backdrop-blur-none">
        <div className="max-w-2xl mx-auto px-3 py-2 md:p-0 grid grid-cols-4 gap-1 md:flex md:gap-2 md:justify-center">
          {items.map(it => {
            const active = tab === it.id
            return (
              <button
                key={it.id}
                onClick={() => onChange(it.id)}
                className={`py-3 md:px-5 md:py-2 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-zinc-800 text-zinc-100 md:bg-emerald-500/15 md:text-emerald-200'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {it.label}
              </button>
            )
          })}
        </div>
        <div className="h-[env(safe-area-inset-bottom)] md:hidden" />
      </div>
    </nav>
  )
}
