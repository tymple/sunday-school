// Sunday School analytics for tymple.com/admin (Macro Edits > Growth > Sunday School).
// Reads public.sunday_school_stats(p_days) (Super Admins only). Events come from tymple.com/sunday.
import * as React from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
// same database client Admin.tsx uses
import { supabase } from "https://framer.com/m/Supabase-XF1OWS.js@Fd4y9TpKlvtR3IsmcSvR"

type Totals = {
    visits: number // unique visitors (one per account or device)
    page_views?: number
    visitors?: number // before the unique-visits update
    signed_in_kids: number
    login_requests: number
    video_plays: number
    game_starts: number
    games_finished: number
    answers_right: number
    answers_wrong: number
    notebook_opens: number
    lesson_downloads: number
    music_offs: number
    avg_seconds?: number | null // average time on the page per visit (a browser tab's session)
    timed_visits?: number
}
type Kid = { id: string; nickname: string; age: number | null; joined: string; last_active: string; points: number; stickers: number }
type Grownup = { id: string; email: string; name?: string | null; points?: number; stickers?: number; joined: string; last_sign_in: string | null; consent: "verified" | "pending" | "revoked" | "none"; children: Kid[] }
type Day = { day: string; visits: number; video: number; games: number; downloads: number }
type Stats = {
    from: string
    totals: Totals
    funnel: { step: string; n: number }[]
    daily: Day[]
    commandments: { n: number; right: number; wrong: number }[]
    games?: { game: string; players: number; starts: number; finishes: number }[]
    devices: Record<string, number>
    time_by_device?: Record<string, { avg_seconds: number; visits: number }>
    recent: { created_at: string; event: string; detail: any; device: string | null; signed_in: boolean }[]
}

const COMMANDMENTS = [
    "Put God first",
    "Worship God, not idols",
    "Use God's name with respect",
    "Remember the Sabbath",
    "Honor your father and mother",
    "Value and protect life",
    "Keep marriage promises",
    "Do not steal",
    "Tell the truth about others",
    "Practice gratitude",
]
// series colors (validated on the dark admin surface: lightness, chroma, CVD, contrast all pass)
const SERIES = "#3987e5"
const DEVICE_COLORS: Record<string, string> = { phone: "#3987e5", tablet: "#d95926", desktop: "#199e70", unknown: "#6b7690" }
const METRICS: { key: keyof Day; label: string }[] = [
    { key: "visits", label: "Unique visits" },
    { key: "video", label: "Video plays" },
    { key: "games", label: "Game plays" },
    { key: "downloads", label: "Lesson downloads" },
]
// every game kids can play, in the order the dashboard lists them
const GAMES: { key: string; label: string; where: string }[] = [
    { key: "tenny", label: "Hop to It, Tenny!", where: "Landing page · Ten Commandments" },
    { key: "chicago", label: "Chicago", where: "Field trip · Hop with Tenny" },
    { key: "baa", label: "Baa, England", where: "Field trip · Jesus Loves Me" },
    { key: "bird-island", label: "Bird Island, China", where: "Field trip · His Eye Is on the Sparrow" },
    { key: "salt", label: "Salt, Jordan", where: "Field trip · Feed the Village" },
    { key: "timbuktu", label: "Timbuktu, Mali", where: "Field trip · Books of the Bible" },
    { key: "palmas", label: "Palmas, Brazil", where: "Field trip · Shout Day" },
    { key: "happy-valley", label: "Happy Valley, Australia", where: "Field trip · Be a Good Neighbor" },
]
const EVENT_WORDS: Record<string, string> = {
    page_view: "Visited the page",
    login_request: "Asked for a login link",
    video_play: "Played the video",
    game_start: "Started the game",
    answer: "Answered",
    game_complete: "Finished a round",
    notebook_open: "Opened the notebook",
    lesson_download: "Downloaded the lesson",
    music_toggle: "Music",
    field_trip_open: "Opened the field trip",
    ft_game_start: "Started Chicago",
    ft_game_complete: "Finished a Chicago round",
    ft_answer: "Answered in Chicago",
    ft_place_start: "Started",
    ft_place_complete: "Finished",
    ft_school_chalk: "Picked up the chalk",
    ft_boombox_play: "Played the boombox",
}
const gameName = (k?: string) => GAMES.find((g) => g.key === k)?.label || k || ""

const CSS = `
.sa{max-width:1240px;margin:0 auto;padding:96px 28px 60px;color:#E8EEF8;font-family:Outfit,Inter,system-ui,sans-serif}
.sa *{box-sizing:border-box}
.sa-head{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.sa-head h1{margin:0;font:600 34px/1.05 Outfit,Inter,sans-serif;letter-spacing:-.01em}
.sa-sub{color:#A9B4C8;font-size:14px;margin-top:6px}
.sa-sub a{color:#8FD8FF;text-decoration:none}
.sa-tools{margin-left:auto;display:flex;gap:8px;align-items:center}
.sa-pill{border:1px solid rgba(255,255,255,.18);background:rgba(21,32,62,.55);color:#C9D3E4;border-radius:999px;padding:8px 14px;font:500 13px/1 Outfit,Inter,sans-serif;cursor:pointer}
.sa-pill[aria-pressed="true"]{background:#8FD8FF;color:#06223a;border-color:#8FD8FF}
.sa-card{background:rgba(21,32,62,.72);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:18px 20px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.sa-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:14px}
.sa-tdev{margin-top:6px!important;font-size:13px!important}.sa-tdev b{font:600 20px/1.1 Outfit,Inter,sans-serif;color:#fff;margin-right:4px;font-variant-numeric:tabular-nums}
.sa-kpi .l{color:#A9B4C8;font-size:13px}
.sa-kpi .v{font:600 32px/1.1 Outfit,Inter,sans-serif;margin-top:6px;font-variant-numeric:tabular-nums}
.sa-kpi .s{color:#7F8BA3;font-size:12px;margin-top:4px}
.sa-grid{display:grid;grid-template-columns:1.6fr 1fr;gap:14px;margin-bottom:14px}
.sa-title{font:600 15px/1.2 Outfit,Inter,sans-serif;margin:0 0 4px}
.sa-note{color:#7F8BA3;font-size:12px;margin:0 0 12px}
.sa-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
.sa-chart{position:relative}
.sa-chart svg{display:block;width:100%;height:auto;overflow:visible}
.sa-tip{position:absolute;pointer-events:none;background:#0b1426;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:8px 10px;font-size:12px;white-space:nowrap;transform:translate(-50%,-110%);box-shadow:0 8px 20px rgba(0,0,0,.35)}
.sa-tip b{font-size:15px;display:block;color:#fff}
.sa-row{display:grid;grid-template-columns:140px 1fr 100px;gap:10px;align-items:center;margin:9px 0;font-size:13px}
.sa-row .n{white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;color:#E8EEF8}
.sa-bar{height:12px;border-radius:0 4px 4px 0;background:${SERIES};min-width:2px}
.sa-track{background:rgba(255,255,255,.06);border-radius:0 4px 4px 0;height:12px}
.sa-cmd{display:grid;grid-template-columns:28px 1fr 120px 64px;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:13px}
.sa-cmd:last-child{border-bottom:0}
.sa-cmd .num{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;background:rgba(255,255,255,.08);font-weight:600}
.sa-cmd .pct{text-align:right;font-variant-numeric:tabular-nums}
.sa-split{display:flex;gap:2px;height:14px;border-radius:4px;overflow:hidden;margin:10px 0 12px}
.sa-legend{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:#C9D3E4}
.sa-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.sa-recent{max-height:340px;overflow:auto;font-size:13px}
.sa-recent div{display:grid;grid-template-columns:92px 1fr 70px;gap:10px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06)}
.sa-recent time{color:#7F8BA3;font-variant-numeric:tabular-nums}
.sa-recent span:last-child{color:#7F8BA3;text-align:right}
.sa-empty{padding:40px;text-align:center;color:#A9B4C8}
.sa-err{padding:18px 20px;border-radius:14px;background:rgba(217,89,38,.14);border:1px solid rgba(217,89,38,.4);color:#FFD9C7;margin-bottom:14px;font-size:14px}
.sa-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
.sa-table th,.sa-table td{padding:4px 6px;text-align:right;border-bottom:1px solid rgba(255,255,255,.06)}
.sa-table th:first-child,.sa-table td:first-child{text-align:left}
.sa-games{margin-bottom:14px}
.sa-games .sa-table{font-size:13px}
.sa-games .sa-table td,.sa-games .sa-table th{padding:8px 6px}
.sa-where{color:#A9B4C8;font-size:12px;margin-left:6px}
.sa-people{margin-top:14px}
.sa-phead{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
.sa-search{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:8px 14px;color:#E8EEF8;font:400 13px/1 Outfit,Inter,sans-serif;width:220px}
.sa-pwrap{max-height:520px;overflow:auto;margin-top:6px}
.sa-ptable{font-size:13px}
.sa-ptable th,.sa-ptable td{text-align:left!important;padding:8px 8px}
.sa-ptable th{position:sticky;top:0;background:#16213f;color:#A9B4C8;font-weight:500}
.sa-pg td{border-top:1px solid rgba(255,255,255,.12)}
.sa-pk.nested td{color:#C9D3E4;background:rgba(255,255,255,.025)}
.sa-of{color:#7F8BA3}
.sa-role{display:inline-block;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:600;white-space:nowrap}
.sa-role.g{background:rgba(57,135,229,.2);color:#9CC7FF}
.sa-role.c{background:rgba(25,158,112,.2);color:#8EE6C3}
.sa-link{background:none;border:0;color:#8FD8FF;cursor:pointer;font:inherit;font-size:12px;padding:0}
@media (max-width:900px){.sa-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-grid{grid-template-columns:1fr}.sa{padding:84px 16px 40px}}
`

const when = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "–")
const CONSENT: Record<string, string> = { verified: "Consent given", pending: "Consent pending", revoked: "Consent revoked", none: "No consent yet" }

// Everyone with a Sunday School account: grown-ups (Role: Grown-up) and the child profiles they set up (Role: Child).
// "Group by family" puts each child under their grown-up; otherwise it is one flat list, newest first.
function People() {
    const [people, setPeople] = useState<Grownup[] | null>(null)
    const [err, setErr] = useState("")
    const [grouped, setGrouped] = useState(true)
    const [role, setRole] = useState<"all" | "grownup" | "child">("all")
    const [q, setQ] = useState("")
    useEffect(() => {
        const sb: any = supabase || (window as any).supabase
        if (!sb?.rpc) return
        sb.rpc("sunday_school_people").then(({ data, error }: any) => {
            if (error) setErr(/does not exist|Could not find/i.test(error.message) ? "Run 005_grownup_rewards.sql in Supabase (SQL Editor) to see the people list, then refresh." : error.message)
            else setPeople((data || []) as Grownup[])
        })
    }, [])
    const needle = q.trim().toLowerCase()
    const hitG = (g: Grownup) => !needle || (g.email || "").toLowerCase().includes(needle) || (g.name || "").toLowerCase().includes(needle)
    const hitK = (k: Kid) => !needle || k.nickname.toLowerCase().includes(needle)
    const kids = (people || []).reduce((n, g) => n + g.children.length, 0)
    const flat = useMemo(() => {
        const rows: ({ role: "grownup"; g: Grownup } | { role: "child"; k: Kid; g: Grownup })[] = []
        for (const g of people || []) {
            rows.push({ role: "grownup", g })
            for (const k of g.children) rows.push({ role: "child", k, g })
        }
        const at = (r: (typeof rows)[number]) => +new Date(r.role === "child" ? r.k.joined : r.g.joined)
        return rows.sort((a, b) => at(b) - at(a))
    }, [people])
    const halo = (n?: number) => (n == null ? "–" : `${n} Halo ${n === 1 ? "Point" : "Points"}`)
    const stick = (n?: number) => (n == null ? "–" : `${n} ${n === 1 ? "sticker" : "stickers"}`)
    const grownRow = (g: Grownup) => (
        <tr key={g.id} className="sa-pg">
            <td><span className="sa-role g">Grown-up</span></td>
            <td>{g.name || <span className="sa-of">No name yet</span>}</td>
            <td>{g.email}</td>
            <td>{halo(g.points)}</td>
            <td>{stick(g.stickers)}</td>
            <td>{CONSENT[g.consent]} · {g.children.length ? `${g.children.length} ${g.children.length === 1 ? "child" : "children"}` : "no children"}</td>
            <td>{when(g.joined)}</td>
            <td>{when(g.last_sign_in)}</td>
        </tr>
    )
    const kidRow = (k: Kid, g: Grownup, nested: boolean) => (
        <tr key={k.id} className={nested ? "sa-pk nested" : "sa-pk"}>
            <td><span className="sa-role c">Child</span></td>
            <td>{nested ? "↳ " : ""}{k.nickname}{k.age ? `, ${k.age}` : ""}</td>
            <td>{nested ? "" : <span className="sa-of">{g.name ? `${g.name} · ` : ""}{g.email}</span>}</td>
            <td>{halo(k.points)}</td>
            <td>{stick(k.stickers)}</td>
            <td></td>
            <td>{when(k.joined)}</td>
            <td>{when(k.last_active)}</td>
        </tr>
    )
    return (
        <div className="sa-card sa-people">
            <div className="sa-phead">
                <div>
                    <p className="sa-title">People</p>
                    <p className="sa-note">{people ? `${fmt(people.length)} grown-ups · ${fmt(kids)} children` : err ? "" : "Loading…"}</p>
                </div>
                <div className="sa-tools">
                    <input className="sa-search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
                    {!grouped && (["all", "grownup", "child"] as const).map((r) => (
                        <button key={r} className="sa-pill" aria-pressed={role === r} onClick={() => setRole(r)}>
                            {r === "all" ? "Everyone" : r === "grownup" ? "Grown-ups" : "Children"}
                        </button>
                    ))}
                    <button className="sa-pill" aria-pressed={grouped} onClick={() => setGrouped((v) => !v)}>Group by family</button>
                </div>
            </div>
            {err && <div className="sa-err">{err}</div>}
            {people && !people.length && <div className="sa-empty">No accounts yet. Grown-ups appear here once they sign in and set up a child profile.</div>}
            {people && !!people.length && (
                <div className="sa-pwrap">
                    <table className="sa-table sa-ptable">
                        <thead><tr><th>Role</th><th>Name</th><th>Email</th><th>Halo</th><th>Stickers</th><th>Status</th><th>Joined</th><th>Last active</th></tr></thead>
                        <tbody>
                            {grouped
                                ? people.filter((g) => hitG(g) || g.children.some(hitK)).flatMap((g) => [grownRow(g), ...g.children.filter((k) => hitG(g) || hitK(k)).map((k) => kidRow(k, g, true))])
                                : flat.filter((r) => (role === "all" || r.role === role) && (r.role === "child" ? hitK(r.k) || hitG(r.g) : hitG(r.g))).map((r) => (r.role === "child" ? kidRow(r.k, r.g, false) : grownRow(r.g)))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}

const fmt = (n: number) => (n || 0).toLocaleString()
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
// seconds as "4m 12s" (or "1h 5m", "38s")
const dur = (s: number) => {
    s = Math.max(0, Math.round(s || 0))
    if (s < 60) return `${s}s`
    if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}
const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })

function DailyChart({ days, metric }: { days: Day[]; metric: keyof Day }) {
    const W = 640, H = 220, padL = 34, padR = 10, padT = 12, padB = 26
    const [hover, setHover] = useState<number | null>(null)
    const wrap = useRef<HTMLDivElement>(null)
    const vals = days.map((d) => Number(d[metric]) || 0)
    const max = Math.max(1, ...vals)
    const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4
    const x = (i: number) => padL + (days.length <= 1 ? 0 : (i * (W - padL - padR)) / (days.length - 1))
    const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice)
    const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")
    const area = vals.length ? `${line}L${x(vals.length - 1)},${y(0)}L${x(0)},${y(0)}Z` : ""
    const ticks = [0, nice / 2, nice]
    const step = Math.max(1, Math.ceil(days.length / 6))
    const onMove = (e: React.PointerEvent) => {
        const r = wrap.current?.getBoundingClientRect()
        if (!r || !days.length) return
        const px = ((e.clientX - r.left) / r.width) * W
        const i = Math.round(((px - padL) / (W - padL - padR)) * (days.length - 1))
        setHover(Math.max(0, Math.min(days.length - 1, i)))
    }
    return (
        <div className="sa-chart" ref={wrap} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily chart">
                {ticks.map((t) => (
                    <g key={t}>
                        <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.08)" />
                        <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#7F8BA3">{fmt(t)}</text>
                    </g>
                ))}
                {days.map((d, i) =>
                    i % step === 0 ? (
                        <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#7F8BA3">{dayLabel(d.day)}</text>
                    ) : null
                )}
                <path d={area} fill={SERIES} opacity=".16" />
                <path d={line} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                {hover !== null && (
                    <g>
                        <line x1={x(hover)} x2={x(hover)} y1={padT} y2={y(0)} stroke="rgba(255,255,255,.35)" strokeDasharray="3 3" />
                        <circle cx={x(hover)} cy={y(vals[hover])} r="5" fill={SERIES} stroke="#0F1B33" strokeWidth="2" />
                    </g>
                )}
            </svg>
            {hover !== null && (
                <div className="sa-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(vals[hover]) / H) * 100}%` }}>
                    {dayLabel(days[hover].day)}
                    <b>{fmt(vals[hover])}</b>
                </div>
            )}
        </div>
    )
}

function Bars({ rows, base }: { rows: { label: string; n: number }[]; base: number }) {
    const max = Math.max(1, ...rows.map((r) => r.n))
    return (
        <div>
            {rows.map((r) => (
                <div className="sa-row" key={r.label} title={`${r.label}: ${fmt(r.n)}${base ? ` (${pct(r.n, base)}% of visitors)` : ""}`}>
                    <span>{r.label}</span>
                    <div className="sa-track">
                        <div className="sa-bar" style={{ width: `${(r.n / max) * 100}%` }} />
                    </div>
                    <span className="n">
                        {fmt(r.n)}
                        {base ? <span style={{ color: "#7F8BA3" }}> · {pct(r.n, base)}%</span> : null}
                    </span>
                </div>
            ))}
        </div>
    )
}

export default function SundayAdmin() {
    const [days, setDays] = useState(30)
    const [stats, setStats] = useState<Stats | null>(null)
    const [err, setErr] = useState("")
    const [loading, setLoading] = useState(false)
    const [metric, setMetric] = useState<keyof Day>("visits")
    const [showTable, setShowTable] = useState(false)

    const load = useCallback(async () => {
        const sb: any = supabase || (window as any).supabase
        if (!sb?.rpc) {
            setErr("Couldn't reach the database. Refresh the page.")
            return
        }
        setLoading(true)
        const { data, error } = await sb.rpc("sunday_school_stats", { p_days: days })
        setLoading(false)
        if (error) {
            setErr(/does not exist|Could not find/i.test(error.message) ? "The Sunday School tables aren't set up yet. Run tymple_sunday_school_analytics.sql in Supabase (SQL Editor), then refresh." : error.message)
            return
        }
        setErr("")
        setStats(data as Stats)
    }, [days])
    useEffect(() => {
        load()
        const t = setInterval(load, 60000)
        return () => clearInterval(t)
    }, [load])

    const T = stats?.totals
    const answers = (T?.answers_right || 0) + (T?.answers_wrong || 0)
    const timeByDevice = useMemo(
        () => Object.entries(stats?.time_by_device || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.visits - a.visits),
        [stats]
    )
    const devices = useMemo(() => {
        const d = stats?.devices || {}
        const total = Object.values(d).reduce((a, b) => a + b, 0)
        return { list: ["phone", "tablet", "desktop", "unknown"].filter((k) => d[k]).map((k) => ({ k, n: d[k] })), total }
    }, [stats])
    const empty = stats && !T?.visits && !stats.recent?.length

    return (
        <div className="sa">
            <style>{CSS}</style>
            <div className="sa-head">
                <div>
                    <h1>Sunday School</h1>
                    <div className="sa-sub">
                        <a href="https://tymple.com/sunday" target="_blank" rel="noopener">tymple.com/sunday ↗</a> · last {days} days · updates every minute
                    </div>
                </div>
                <div className="sa-tools">
                    {[7, 30, 90].map((d) => (
                        <button key={d} className="sa-pill" aria-pressed={days === d} onClick={() => setDays(d)}>
                            {d} days
                        </button>
                    ))}
                    <button className="sa-pill" onClick={load} disabled={loading}>
                        {loading ? "Loading…" : "Refresh"}
                    </button>
                </div>
            </div>

            {err && <div className="sa-err">{err}</div>}
            {!stats && !err && <div className="sa-card sa-empty">Loading…</div>}

            {stats && T && (
                <>
                    <div className="sa-kpis">
                        <div className="sa-card sa-kpi"><div className="l">Unique visits</div><div className="v">{fmt(T.visits)}</div><div className="s">{T.page_views != null ? `different people · ${fmt(T.page_views)} page views` : "Run the updated analytics SQL"}</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Average time per visit</div><div className="v">{T.avg_seconds != null ? dur(T.avg_seconds) : "–"}</div><div className="s">{T.timed_visits != null ? (T.timed_visits ? `on screen and in use · ${fmt(T.timed_visits)} visits timed` : "timed from Dec 4, 2026") : "Run the updated analytics SQL"}</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Time by device</div>{timeByDevice.length ? (<>{timeByDevice.map((d) => (<div key={d.k} className="s sa-tdev"><b>{dur(d.avg_seconds)}</b> {d.k[0].toUpperCase() + d.k.slice(1)} · {fmt(d.visits)} visits</div>))}</>) : (<><div className="v">–</div><div className="s">average per visit on phones, tablets and computers</div></>)}</div>
                        <div className="sa-card sa-kpi"><div className="l">Signed-in kids</div><div className="v">{fmt(T.signed_in_kids)}</div><div className="s">{fmt(T.login_requests)} login emails sent</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Video plays</div><div className="v">{fmt(T.video_plays)}</div><div className="s">The Ten Commandments</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Game plays</div><div className="v">{fmt(T.game_starts)}</div><div className="s">{fmt(T.games_finished)} finished · all games</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Lesson downloads</div><div className="v">{fmt(T.lesson_downloads)}</div><div className="s">{fmt(T.notebook_opens)} notebook opens</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Answers right</div><div className="v">{answers ? `${pct(T.answers_right, answers)}%` : "–"}</div><div className="s">{fmt(answers)} answers in the game</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Finished rate</div><div className="v">{T.game_starts ? `${pct(T.games_finished, T.game_starts)}%` : "–"}</div><div className="s">of games played to the end</div></div>
                        <div className="sa-card sa-kpi"><div className="l">Music turned off</div><div className="v">{fmt(T.music_offs)}</div><div className="s">times kids muted it</div></div>
                    </div>

                    {empty ? (
                        <div className="sa-card sa-empty">No visits yet in this time range. Numbers appear here as soon as kids visit tymple.com/sunday.</div>
                    ) : (
                        <>
                            <div className="sa-grid">
                                <div className="sa-card">
                                    <p className="sa-title">Per day</p>
                                    <div className="sa-tabs">
                                        {METRICS.map((m) => (
                                            <button key={m.key} className="sa-pill" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>
                                                {m.label}
                                            </button>
                                        ))}
                                    </div>
                                    <DailyChart days={stats.daily} metric={metric} />
                                    <button className="sa-link" onClick={() => setShowTable((s) => !s)}>
                                        {showTable ? "Hide table" : "Show as table"}
                                    </button>
                                    {showTable && (
                                        <table className="sa-table">
                                            <thead><tr><th>Day</th><th>Unique visits</th><th>Video</th><th>Game plays</th><th>Downloads</th></tr></thead>
                                            <tbody>
                                                {[...stats.daily].reverse().map((d) => (
                                                    <tr key={d.day}><td>{dayLabel(d.day)}</td><td>{d.visits}</td><td>{d.video}</td><td>{d.games}</td><td>{d.downloads}</td></tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                                <div className="sa-card">
                                    <p className="sa-title">From visit to lesson</p>
                                    <p className="sa-note">Visitors who reached each step (percent of all visitors)</p>
                                    <Bars rows={stats.funnel.map((f) => ({ label: f.step, n: f.n }))} base={stats.funnel[0]?.n || 0} />
                                </div>
                            </div>
                            <div className="sa-card sa-games">
                                <p className="sa-title">Games</p>
                                <p className="sa-note">Unique players of each game (each child and grown-up counted once), how many times it was played, and how many plays were finished.</p>
                                <table className="sa-table">
                                    <thead><tr><th>Game</th><th>Unique players</th><th>Plays</th><th>Finished</th><th>Finish rate</th></tr></thead>
                                    <tbody>
                                        {GAMES.map((g) => {
                                            const r = stats.games?.find((x) => x.game === g.key)
                                            return (
                                                <tr key={g.key}>
                                                    <td><b>{g.label}</b> <span className="sa-where">{g.where}</span></td>
                                                    <td>{fmt(r?.players || 0)}</td>
                                                    <td>{fmt(r?.starts || 0)}</td>
                                                    <td>{fmt(r?.finishes || 0)}</td>
                                                    <td>{r?.starts ? `${pct(r.finishes, r.starts)}%` : "–"}</td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                                {!stats.games && <p className="sa-note">Run the updated tymple_sunday_school_analytics.sql in Supabase to see every game here.</p>}
                            </div>
                            <div className="sa-grid">
                                <div className="sa-card">
                                    <p className="sa-title">Hop to It, Tenny! by commandment</p>
                                    <p className="sa-note">Share of answers that were right. Low numbers show where kids get stuck.</p>
                                    {COMMANDMENTS.map((name, i) => {
                                        const c = stats.commandments.find((x) => x.n === i + 1)
                                        const tot = (c?.right || 0) + (c?.wrong || 0)
                                        const p = pct(c?.right || 0, tot)
                                        return (
                                            <div className="sa-cmd" key={i} title={`${c?.right || 0} right, ${c?.wrong || 0} wrong`}>
                                                <span className="num">{i + 1}</span>
                                                <span>{name}</span>
                                                <div className="sa-track"><div className="sa-bar" style={{ width: `${tot ? p : 0}%` }} /></div>
                                                <span className="pct">{tot ? `${p}%` : "–"}</span>
                                            </div>
                                        )
                                    })}
                                </div>
                                <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
                                    <div className="sa-card">
                                        <p className="sa-title">Devices</p>
                                        <div className="sa-split" role="img" aria-label="Visitors by device">
                                            {devices.list.map((d) => (
                                                <div key={d.k} title={`${d.k}: ${d.n}`} style={{ flex: d.n, background: DEVICE_COLORS[d.k] }} />
                                            ))}
                                        </div>
                                        <div className="sa-legend">
                                            {devices.list.map((d) => (
                                                <span key={d.k}>
                                                    <i style={{ background: DEVICE_COLORS[d.k] }} />
                                                    {d.k[0].toUpperCase() + d.k.slice(1)} {pct(d.n, devices.total)}%
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="sa-card">
                                        <p className="sa-title">Latest activity</p>
                                        <div className="sa-recent">
                                            {stats.recent.map((r, i) => (
                                                <div key={i}>
                                                    <time>{new Date(r.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
                                                    <span>
                                                        {EVENT_WORDS[r.event] || r.event}
                                                        {r.event === "answer" && r.detail ? ` ${r.detail.n}${r.detail.v ? r.detail.v : ""}: ${r.detail.correct ? "right" : "try again"}` : ""}
                                                        {r.event === "music_toggle" && r.detail ? (r.detail.on ? " on" : " off") : ""}
                                                        {(r.event === "ft_place_start" || r.event === "ft_place_complete") && r.detail?.place ? ` ${gameName(r.detail.place)}` : ""}
                                                        {(r.event === "game_complete" || r.event === "ft_game_complete") && r.detail?.round ? ` (round ${r.detail.round})` : ""}
                                                        {r.signed_in ? "" : " · not signed in"}
                                                    </span>
                                                    <span>{r.device || ""}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </>
            )}
            <People />
        </div>
    )
}
