import { useEffect, useRef, useState } from 'react'

// ===== CONFIG: compare with scripts/wsclient.js; fix only if your URL differs =====
const MATCH = 'demo'
const wsUrl = (since) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${since}`
// =================================================================================

const tok = {
  get: () => { try { return localStorage.getItem('token') || '' } catch { return '' } },
  set: (t) => { try { t ? localStorage.setItem('token', t) : localStorage.removeItem('token') } catch {} },
}

const userStore = {
  get: () => { try { return JSON.parse(localStorage.getItem('user') || 'null') } catch { return null } },
  set: (u) => { try { u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user') } catch {} },
}

async function api(path, method = 'GET', body) {
  const res = await fetch(`/api/matches/${MATCH}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tok.get() && { Authorization: `Bearer ${tok.get()}` }) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

function useMatch() {
  const [balls, setBalls] = useState([])
  const [comm, setComm] = useState({})
  const [chat, setChat] = useState([])
  const [status, setStatus] = useState('connecting')
  const [note, setNote] = useState('')
  const [lbTick, setLbTick] = useState(0)
  const last = useRef(0)

  useEffect(() => {
    let ws, timer, closed = false
    const connect = () => {
      setStatus('connecting')
      ws = new WebSocket(wsUrl(last.current))
      ws.onopen = () => setStatus('live')
      ws.onmessage = (e) => {
        let d
        try { d = JSON.parse(e.data) } catch { return }
        if (d.type === 'ball') {
          const b = d.ball || d
          if (b.seq <= last.current) return
          last.current = b.seq
          setBalls((p) => [...p, b].slice(-1000))
          setNote('')
        } else if (d.type === 'reset') {
          last.current = 0; setBalls([]); setComm({}); setNote('New match cycle started')
        } else if (d.type === 'innings_end') {
          setNote('Innings ended')
        } else if (d.type === 'commentary') {
          setComm((p) => ({ ...p, [d.seq]: { text: d.text, source: d.source } }))
        } else if (d.type === 'chat') {
          setChat((p) => [...p, d.message || d].slice(-100))
        } else if (d.type === 'leaderboard') {
          setLbTick((t) => t + 1)
        }
      }
      ws.onclose = () => {
        if (closed) return
        setStatus('reconnecting')
        timer = setTimeout(connect, 1500)
      }
      ws.onerror = () => ws.close()
    }
    connect()
    return () => { closed = true; clearTimeout(timer); ws && ws.close() }
  }, [])

  return { balls, comm, chat, setChat, status, note, lbTick }
}

function score(balls) {
  const inn = balls.length ? balls[balls.length - 1].innings : 1
  const cur = balls.filter((b) => b.innings === inn)
  const runs = cur.reduce((s, b) => s + (b.runs || 0), 0)
  const wk = cur.filter((b) => b.wicket).length
  const legal = cur.filter((b) => b.isLegal !== false && b.extra !== 'wide' && b.extra !== 'noball').length
  return { inn, runs, wk, legal, overs: `${Math.floor(legal / 6)}.${legal % 6}`, cur }
}

const chipOf = (b) => (b.wicket ? ['W', 'w'] : b.extra === 'wide' ? ['Wd', ''] : b.extra === 'noball' ? ['Nb', ''] : b.runs === 6 ? ['6', 's'] : b.runs === 4 ? ['4', 'f'] : [String(b.runs), ''])

function Live({ m }) {
  const s = score(m.balls)
  const lastB = s.cur[s.cur.length - 1]
  // only the deliveries of the current over (wides / no-balls included, so it can exceed 6)
  const recent = lastB ? s.cur.filter((b) => b.over === lastB.over) : []
  const feed = [...m.balls].slice(-15).reverse()
  return (
    <>
      <div className="card">
        <div className="muted">Innings {s.inn} · {m.status}{m.note && ` · ${m.note}`}</div>
        <div className="score">{s.runs}/{s.wk}</div>
        <div className="muted">{s.overs} overs{s.legal > 0 && ` · RR ${(s.runs / (s.legal / 6)).toFixed(2)}`}</div>
        {lastB && <div className="muted" style={{ marginTop: 8 }}>This over: {lastB.over + 1}</div>}
        <div className="chips">
          {recent.map((b) => { const [t, c] = chipOf(b); return <span key={b.seq} className={`chip ${c}`}>{t}</span> })}
        </div>
      </div>
      <div className="card">
        <b>Commentary</b>
        {feed.length === 0 && <div className="muted">Waiting for balls…</div>}
        {feed.map((b) => {
          const c = m.comm[b.seq] || (b.commentary && { text: b.commentary, source: b.commentarySource })
          return (
            <div className="line" key={b.seq}>
              <span className="muted">{b.over}.{b.ballInOver}</span> {c ? c.text : `${b.bowler} to ${b.batter}`}
              {c && <span className={`badge ${c.source === 'ai' ? 'ai' : ''}`}>{c.source}</span>}
            </div>
          )
        })}
      </div>
    </>
  )
}

function Predict({ m, loggedIn }) {
  const s = score(m.balls)
  const [overUi, setOverUi] = useState('')
  const [msg, setMsg] = useState(null)
  const [lb, setLb] = useState([])
  const nextUi = Math.floor(s.legal / 6) + 2
  useEffect(() => { api('/leaderboard').then((r) => r.ok && setLb(r.data.leaderboard || [])) }, [m.lbTick])

  const send = async (bucket) => {
    const ui = overUi === '' ? nextUi : Number(overUi)
    const over = ui - 1
    const r = await api('/predictions', 'POST', { innings: s.inn, over, bucket, predicted: bucket })
    setMsg({ ok: r.ok, text: r.ok ? `Saved: over ${ui} → ${bucket}` : r.data.error || `Error ${r.status}` })
  }
  return (
    <>
      <div className="card">
        <b>Predict runs in an over</b>
        <div className="muted">Innings {s.inn}. Locked once the over starts.</div>
        {!loggedIn && <div className="err">Log in on the Account tab first.</div>}
        <input type="number" min="1" placeholder={`Over number (default ${nextUi})`} value={overUi} onChange={(e) => setOverUi(e.target.value)} />
        <div className="row" style={{ marginTop: 8 }}>
          {['0-5', '6-10', '11+'].map((b) => <button key={b} className="btn" onClick={() => send(b)}>{b}</button>)}
        </div>
        {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
      </div>
      <div className="card">
        <b>Leaderboard</b>
        {lb.length === 0 && <div className="muted">No scores yet.</div>}
        {lb.map((r) => <div className="line" key={r.userId}>#{r.rank} {r.name} — {r.points} pts <span className="muted">({r.correct}/{r.predictions})</span></div>)}
      </div>
    </>
  )
}

function Chat({ m, loggedIn }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    api('/chat').then((r) => r.ok && m.setChat(r.data.messages || r.data.chat || []))
  }, [])
  const send = async () => {
    if (!text.trim()) return
    const r = await api('/chat', 'POST', { text, message: text })
    if (r.ok) { setText(''); setErr('') }
    else setErr(r.status === 429 ? 'Slow down: max 5 messages per 10 seconds.' : r.data.error || `Error ${r.status}`)
  }
  return (
    <div className="card">
      <b>Live chat</b>
      {m.chat.map((c, i) => <div className="line" key={c._id || i}><b>{c.name || c.userName || 'fan'}:</b> {c.text || c.message}</div>)}
      {!loggedIn && <div className="err">Log in on the Account tab to chat.</div>}
      <input maxLength={300} value={text} placeholder="Say something…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
      <button className="btn" onClick={send}>Send</button>
      {err && <div className="err">{err}</div>}
    </div>
  )
}

function Ask() {
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  const [busy, setBusy] = useState(false)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition

  const ask = async (question = q) => {
    if (!question.trim()) return
    setBusy(true); setA('')
    const r = await api('/ask', 'POST', { question, q: question })
    setBusy(false)
    setA(r.ok ? r.data.answer || r.data.text || JSON.stringify(r.data) : r.status === 429 ? 'Too many questions, wait a minute.' : r.data.error || `Error ${r.status}`)
  }
  const listen = () => {
    const rec = new SR()
    rec.lang = 'en-IN'
    rec.onresult = (e) => { const t = e.results[0][0].transcript; setQ(t); ask(t) }
    rec.start()
  }
  return (
    <div className="card">
      <b>Ask the match</b>
      <div className="muted">Try: "Who is the top scorer?"</div>
      <input value={q} placeholder="Ask about this match…" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} />
      <div className="row">
        <button className="btn" onClick={() => ask()} disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</button>
        {SR && <button className="btn" onClick={listen}>🎤 Speak</button>}
      </div>
      {a && <div className="line">{a}</div>}
    </div>
  )
}

function Account({ user, setUser }) {
  const [mode, setMode] = useState('login')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')

  const go = async () => {
    const r = await fetch(`/api/auth/${mode}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f),
    })
    const d = await r.json().catch(() => ({}))
    if (r.ok) { tok.set(d.token); setUser(d.user); setErr('') } else setErr(d.error || `Error ${r.status}`)
  }

  const simulate = async () => {
    const r = await api('/simulate', 'POST', {})
    setInfo(r.ok ? 'Simulated' : r.data.error || `Error ${r.status}`)
  }

  if (user) return (
    <div className="card">
      <b>{user.name}</b> <span className="muted">({user.role})</span>
      <button className="btn" onClick={() => { tok.set(''); setUser(null); setInfo('') }}>Log out</button>
      {user.role === 'admin' && (
        <>
          <button className="btn" style={{ background: '#2563eb' }} onClick={simulate}>Admin: simulate next ball</button>
          {info && <div className="muted" style={{ marginTop: 6 }}>{info}</div>}
        </>
      )}
    </div>
  )
  return (
    <div className="card">
      <b>{mode === 'login' ? 'Log in' : 'Sign up'}</b>
      {mode === 'signup' && <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      <input placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input type="password" placeholder="Password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      <button className="btn" onClick={go}>{mode === 'login' ? 'Log in' : 'Create account'}</button>
      <button className="btn" style={{ background: '#2a3440' }} onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        {mode === 'login' ? 'New here? Sign up' : 'Have an account? Log in'}
      </button>
      {err && <div className="err">{err}</div>}
    </div>
  )
}

export default function App() {
  const m = useMatch()
  const [tab, setTab] = useState('Live')
  const [user, setUserState] = useState(userStore.get())
  const setUser = (u) => { userStore.set(u); setUserState(u) }
  const tabs = ['Live', 'Predict', 'Chat', 'Ask', 'Account']
  return (
    <>
      <h1>🏏 Krikbuzz Live</h1>
      {tab === 'Live' && <Live m={m} />}
      {tab === 'Predict' && <Predict m={m} loggedIn={!!tok.get()} />}
      {tab === 'Chat' && <Chat m={m} loggedIn={!!tok.get()} />}
      {tab === 'Ask' && <Ask />}
      {tab === 'Account' && <Account user={user} setUser={setUser} />}
      <div className="tabs">
        {tabs.map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
    </>
  )
}