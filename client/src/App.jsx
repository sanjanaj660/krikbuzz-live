import { useEffect, useRef, useState } from 'react'

// ===== CONFIG: compare with scripts/wsclient.js; fix only if your URL differs =====
const MATCH = 'demo'
const MAX_OVERS = 20
const wsUrl = (since) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${MATCH}&since=${since}`
// =================================================================================

const LOGIN_FIRST = 'Please log in from the Account tab first.'
const LOGIN_AGAIN = 'Your login has expired. Please log in again from the Account tab.'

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

// words for screen readers (the chip text itself is short, like "Wd")
const chipLabel = (b) => (b.wicket ? 'Wicket' : b.extra === 'wide' ? 'Wide' : b.extra === 'noball' ? 'No ball' : `${b.runs} run${b.runs === 1 ? '' : 's'}`)

function Live({ m }) {
  const s = score(m.balls)
  const lastB = s.cur[s.cur.length - 1]
  // only the deliveries of the current over (wides / no-balls included, so it can exceed 6)
  const recent = lastB ? s.cur.filter((b) => b.over === lastB.over) : []
  const feed = [...m.balls].slice(-15).reverse()

  let batting = ''
  let bowling = ''
  if (lastB) {
    const mine = s.cur.filter((b) => b.batter === lastB.batter)
    const runsBat = mine.reduce((t, b) => t + (b.batterRuns || 0), 0)
    const faced = mine.filter((b) => b.extra !== 'wide').length
    batting = `${lastB.batter} ${runsBat} (${faced})`

    const theirs = s.cur.filter((b) => b.bowler === lastB.bowler)
    const wk = theirs.filter((b) => b.wicket).length
    const conceded = theirs.reduce((t, b) => t + (b.runs || 0), 0)
    const legalBalls = theirs.filter((b) => b.isLegal !== false && b.extra !== 'wide' && b.extra !== 'noball').length
    bowling = `${lastB.bowler} ${wk}-${conceded} (${Math.floor(legalBalls / 6)}.${legalBalls % 6})`
  }

  let chase = ''
  if (s.inn === 2) {
    const first = m.balls.filter((b) => b.innings === 1).reduce((t, b) => t + (b.runs || 0), 0)
    const need = first + 1 - s.runs
    const left = MAX_OVERS * 6 - s.legal
    chase = need <= 0 ? 'Target chased!' : left <= 0 ? 'Innings complete' : `Need ${need} run${need === 1 ? '' : 's'} from ${left} ball${left === 1 ? '' : 's'}`
  }

  return (
    <>
      <div className="card">
        <div aria-live="polite">
          {m.status !== 'live' && (
            <div className="err" role="status" style={{ marginBottom: 8 }}>
              {m.status === 'reconnecting' ? 'Reconnecting…' : 'Connecting… the free server may be waking up, this can take up to a minute.'}
            </div>
          )}
        </div>
        <div className="muted">Innings {s.inn} · {m.status}{m.note && ` · ${m.note}`}</div>
        <div className="score" aria-label={`Score ${s.runs} for ${s.wk}`}>{s.runs}/{s.wk}</div>
        <div className="muted">{s.overs} overs{s.legal > 0 && ` · RR ${(s.runs / (s.legal / 6)).toFixed(2)}`}</div>
        {chase && <div style={{ marginTop: 6, color: '#4ade80', fontWeight: 600 }}>{chase}</div>}
        {lastB && (
          <div style={{ marginTop: 8, fontSize: 14 }}>
            Batting: <b>{batting}</b> · Bowling: <b>{bowling}</b>
          </div>
        )}
        {lastB && <div className="muted" style={{ marginTop: 8 }}>This over: {lastB.over + 1}</div>}
        <div className="chips" role="group" aria-label="Balls in this over">
          {recent.map((b) => {
            const [t, c] = chipOf(b)
            return <span key={b.seq} className={`chip ${c}`} role="img" aria-label={chipLabel(b)} title={chipLabel(b)}>{t}</span>
          })}
        </div>
      </div>
      <div className="card" role="log" aria-live="polite" aria-label="Ball by ball commentary">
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

function Chart({ m }) {
  // cumulative runs at the end of each over, one line per innings
  const series = [1, 2].map((inn) => {
    const list = m.balls.filter((b) => b.innings === inn)
    const byOver = {}
    for (const b of list) byOver[b.over] = (byOver[b.over] || 0) + (b.runs || 0)
    const maxOver = list.length ? Math.max(...list.map((b) => b.over)) : -1
    let total = 0
    const pts = [{ x: 0, y: 0 }]
    for (let o = 0; o <= maxOver; o++) {
      total += byOver[o] || 0
      pts.push({ x: o + 1, y: total })
    }
    return pts
  })

  const maxY = Math.max(10, ...series.flat().map((p) => p.y))
  const W = 320, H = 210, L = 36, R = 10, T = 10, B = 26
  const sx = (x) => L + (x / MAX_OVERS) * (W - L - R)
  const sy = (y) => H - B - (y / maxY) * (H - T - B)
  const line = (pts) => pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')
  const colors = ['#4ade80', '#60a5fa']

  return (
    <div className="card">
      <b>Run progression</b>
      <div className="muted">Cumulative runs by over. The current over is still in progress.</div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', marginTop: 8 }} role="img" aria-label="Line chart of cumulative runs by over for each innings. The totals are written below the chart.">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={sy(maxY * f)} y2={sy(maxY * f)} stroke="#2a3440" />
            <text x={L - 4} y={sy(maxY * f) + 4} fontSize="10" fill="#8b98a5" textAnchor="end">{Math.round(maxY * f)}</text>
          </g>
        ))}
        {[0, 5, 10, 15, 20].map((o) => (
          <text key={o} x={sx(o)} y={H - 8} fontSize="10" fill="#8b98a5" textAnchor="middle">{o}</text>
        ))}
        <text x={(L + W - R) / 2} y={H} fontSize="9" fill="#8b98a5" textAnchor="middle">overs</text>
        {series.map((pts, i) => pts.length > 1 && (
          <polyline key={i} points={line(pts)} fill="none" stroke={colors[i]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        ))}
      </svg>
      <div style={{ marginTop: 6 }}>
        {series.map((pts, i) => pts.length > 1 && (
          <span key={i} style={{ color: colors[i], marginRight: 16, fontSize: 14 }}>
            ● Innings {i + 1}: {pts[pts.length - 1].y} runs
          </span>
        ))}
        {series.every((pts) => pts.length <= 1) && <span className="muted">Waiting for balls…</span>}
      </div>
    </div>
  )
}

function Predict({ m, loggedIn }) {
  const s = score(m.balls)
  const [overUi, setOverUi] = useState('')
  const [msg, setMsg] = useState(null)
  const [lb, setLb] = useState([])
  const nextUi = Math.min(MAX_OVERS, Math.floor(s.legal / 6) + 2)
  useEffect(() => { api('/leaderboard').then((r) => r.ok && setLb(r.data.leaderboard || [])) }, [m.lbTick])

  const send = async (bucket) => {
    if (!loggedIn) { setMsg({ ok: false, text: LOGIN_FIRST }); return }
    const ui = overUi === '' ? nextUi : Number(overUi)
    if (!Number.isInteger(ui) || ui < 1 || ui > MAX_OVERS) {
      setMsg({ ok: false, text: `Enter an over number from 1 to ${MAX_OVERS}.` })
      return
    }
    const r = await api('/predictions', 'POST', { innings: s.inn, over: ui - 1, bucket, predicted: bucket })
    setMsg({ ok: r.ok, text: r.ok ? `Saved: over ${ui} → ${bucket}` : r.status === 401 ? LOGIN_AGAIN : r.data.error || `Error ${r.status}` })
  }
  return (
    <>
      <div className="card">
        <b>Predict runs in an over</b>
        <div className="muted">Innings {s.inn}. Locked once the over starts.</div>
        {!loggedIn && <div className="err">{LOGIN_FIRST}</div>}
        <input type="number" min="1" max={MAX_OVERS} aria-label={`Over number from 1 to ${MAX_OVERS}`} placeholder={`Over number 1-${MAX_OVERS} (default ${nextUi})`} value={overUi} onChange={(e) => setOverUi(e.target.value)} />
        <div className="row" style={{ marginTop: 8 }}>
          {['0-5', '6-10', '11+'].map((b) => <button key={b} type="button" className="btn" aria-label={`Predict ${b} runs`} onClick={() => send(b)}>{b}</button>)}
        </div>
        <div aria-live="polite">{msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}</div>
      </div>
      <div className="card">
        <b>Leaderboard</b>
        {lb.length === 0 && <div className="muted">No scores yet.</div>}
        {lb.map((r) => (
          <div className="line" key={r.userId}>
            #{r.rank} {r.name === 'unknown' ? 'Former fan' : r.name} — {r.points} pts <span className="muted">({r.correct}/{r.predictions})</span>
          </div>
        ))}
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
    if (!loggedIn) { setErr(LOGIN_FIRST); return }
    const r = await api('/chat', 'POST', { text, message: text })
    if (r.ok) { setText(''); setErr('') }
    else setErr(r.status === 429 ? 'Slow down: max 5 messages per 10 seconds.' : r.status === 401 ? LOGIN_AGAIN : r.data.error || `Error ${r.status}`)
  }
  return (
    <div className="card">
      <b>Live chat</b>
      <div role="log" aria-live="polite" aria-label="Chat messages">
        {m.chat.map((c, i) => <div className="line" key={c._id || i}><b>{c.name || c.userName || 'fan'}:</b> {c.text || c.message}</div>)}
      </div>
      {!loggedIn && <div className="err">{LOGIN_FIRST}</div>}
      <input maxLength={300} aria-label="Chat message" value={text} placeholder="Say something…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
      <button type="button" className="btn" onClick={send}>Send</button>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  )
}

function Ask({ loggedIn }) {
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  const [busy, setBusy] = useState(false)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition

  const ask = async (question = q) => {
    if (!question.trim()) return
    if (!loggedIn) { setA('Please log in from the Account tab to ask questions about the match.'); return }
    setBusy(true); setA('')
    const r = await api('/ask', 'POST', { question, q: question })
    setBusy(false)
    setA(
      r.ok ? r.data.answer || r.data.text || JSON.stringify(r.data)
        : r.status === 401 ? LOGIN_AGAIN
        : r.status === 429 ? 'Too many questions, wait a minute.'
        : r.data.error || `Error ${r.status}`
    )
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
      <div className="muted">Try: "Who is the top scorer?" or "How is Kohli doing?"</div>
      {!loggedIn && <div className="err">Please log in from the Account tab to ask questions about the match.</div>}
      <input aria-label="Your question about the match" value={q} placeholder="Ask about this match…" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} />
      <div className="row">
        <button type="button" className="btn" onClick={() => ask()} disabled={busy} aria-busy={busy}>{busy ? 'Thinking…' : 'Ask'}</button>
        {SR && <button type="button" className="btn" onClick={listen} aria-label="Speak your question">🎤 Speak</button>}
      </div>
      <div aria-live="polite">{a && <div className="line">{a}</div>}</div>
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
      <button type="button" className="btn" onClick={() => { tok.set(''); setUser(null); setInfo('') }}>Log out</button>
      {user.role === 'admin' && (
        <>
          <button type="button" className="btn" style={{ background: '#2563eb' }} onClick={simulate}>Admin: simulate next ball</button>
          <div aria-live="polite">{info && <div className="muted" style={{ marginTop: 6 }}>{info}</div>}</div>
        </>
      )}
    </div>
  )
  return (
    <div className="card">
      <b>{mode === 'login' ? 'Log in' : 'Sign up'}</b>
      {mode === 'signup' && <input aria-label="Name" autoComplete="name" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      <input type="email" aria-label="Email" autoComplete="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input type="password" aria-label="Password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="Password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && go()} />
      <button type="button" className="btn" onClick={go}>{mode === 'login' ? 'Log in' : 'Create account'}</button>
      <button type="button" className="btn" style={{ background: '#2a3440' }} onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        {mode === 'login' ? 'New here? Sign up' : 'Have an account? Log in'}
      </button>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  )
}

export default function App() {
  const m = useMatch()
  const [tab, setTab] = useState('Live')
  const [user, setUserState] = useState(userStore.get())
  const [title, setTitle] = useState('')
  const setUser = (u) => { userStore.set(u); setUserState(u) }
  const tabs = ['Live', 'Chart', 'Predict', 'Chat', 'Ask', 'Account']

  useEffect(() => {
    fetch('/api/matches')
      .then((r) => r.json())
      .then((d) => {
        const mm = (d.matches || []).find((x) => x._id === MATCH)
        if (mm) setTitle(`${mm.teamA} vs ${mm.teamB}`)
      })
      .catch(() => {})
  }, [])

  return (
    <>
      <header>
        <h1><span aria-hidden="true">🏏</span> Krikbuzz Live</h1>
        {title && <div className="muted" style={{ marginTop: -6, marginBottom: 10 }}>{title} · {MAX_OVERS}-over match</div>}
      </header>
      <main>
        {tab === 'Live' && <Live m={m} />}
        {tab === 'Chart' && <Chart m={m} />}
        {tab === 'Predict' && <Predict m={m} loggedIn={!!tok.get()} />}
        {tab === 'Chat' && <Chat m={m} loggedIn={!!tok.get()} />}
        {tab === 'Ask' && <Ask loggedIn={!!tok.get()} />}
        {tab === 'Account' && <Account user={user} setUser={setUser} />}
      </main>
      <nav className="tabs" aria-label="Sections">
        {tabs.map((t) => (
          <button key={t} type="button" className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>
    </>
  )
}