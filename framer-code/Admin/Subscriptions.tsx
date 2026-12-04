// Paid services in the tymple tech stack, for tymple.com/admin (Macro Edits > Growth > Subscriptions).
// Reads and writes public.tymple_subscriptions (Super Admins only; see tymple_subscriptions.sql).
import * as React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
// same database client Admin.tsx uses
import { supabase } from "https://framer.com/m/Supabase-XF1OWS.js@Fd4y9TpKlvtR3IsmcSvR"

type Sub = {
    id: number
    name: string
    monthly_cost: number | null
    next_due: string | null // YYYY-MM-DD
    due_day: number | null
    last_paid_on: string | null
    billing_url: string | null
    notes: string | null
}
type Draft = { name: string; monthly_cost: string; next_due: string; billing_url: string; notes: string }
const BLANK: Draft = { name: "", monthly_cost: "", next_due: "", billing_url: "", notes: "" }

const CSS = `
.ts{max-width:1240px;margin:0 auto;padding:96px 28px 60px;color:#E8EEF8;font-family:Outfit,Inter,system-ui,sans-serif}
.ts *{box-sizing:border-box}
.ts-head{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.ts-head h1{margin:0;font:600 34px/1.05 Outfit,Inter,sans-serif;letter-spacing:-.01em}
.ts-sub{color:#A9B4C8;font-size:14px;margin-top:6px}
.ts-tools{margin-left:auto;display:flex;gap:8px;align-items:center}
.ts-pill{border:1px solid rgba(255,255,255,.18);background:rgba(21,32,62,.55);color:#C9D3E4;border-radius:999px;padding:8px 14px;font:500 13px/1 Outfit,Inter,sans-serif;cursor:pointer;white-space:nowrap}
.ts-pill:disabled{opacity:.5;cursor:default}
.ts-pill.primary{background:#8FD8FF;color:#06223a;border-color:#8FD8FF}
.ts-pill.danger{border-color:rgba(217,89,38,.5);color:#FFB89A}
.ts-card{background:rgba(21,32,62,.72);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:18px 20px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.ts-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
.ts-kpi .l{color:#A9B4C8;font-size:13px}
.ts-kpi .v{font:600 32px/1.1 Outfit,Inter,sans-serif;margin-top:6px;font-variant-numeric:tabular-nums}
.ts-kpi .s{color:#7F8BA3;font-size:12px;margin-top:4px}
.ts-title{font:600 15px/1.2 Outfit,Inter,sans-serif;margin:0 0 4px}
.ts-note{color:#7F8BA3;font-size:12px;margin:0 0 12px}
.ts-table{width:100%;border-collapse:collapse;font-size:14px}
.ts-table th{color:#7F8BA3;font-weight:500;font-size:12px;text-align:left;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.1)}
.ts-table td{padding:12px 10px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:middle}
.ts-table tr:last-child td{border-bottom:0}
.ts-table .num{text-align:right;font-variant-numeric:tabular-nums}
.ts-table .acts{text-align:right;white-space:nowrap}
.ts-table .acts button{margin-left:6px}
.ts-name{font-weight:600}
.ts-name a{color:#8FD8FF;text-decoration:none;font-weight:400;font-size:12px;margin-left:8px}
.ts-notes{color:#7F8BA3;font-size:12px;margin-top:3px}
.ts-muted{color:#7F8BA3}
.ts-tag{display:inline-block;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:500;white-space:nowrap}
.ts-tag.over{background:rgba(217,89,38,.18);color:#FFB89A;border:1px solid rgba(217,89,38,.45)}
.ts-tag.soon{background:rgba(230,180,60,.15);color:#F4D58A;border:1px solid rgba(230,180,60,.4)}
.ts-tag.ok{background:rgba(25,158,112,.15);color:#8FE3C2;border:1px solid rgba(25,158,112,.4)}
.ts-tag.unset{background:rgba(255,255,255,.06);color:#A9B4C8;border:1px solid rgba(255,255,255,.14)}
.ts-in{width:100%;background:rgba(6,14,30,.6);border:1px solid rgba(255,255,255,.18);border-radius:10px;color:#E8EEF8;padding:8px 10px;font:400 14px/1.2 Outfit,Inter,sans-serif;color-scheme:dark}
.ts-in:focus{outline:2px solid #8FD8FF;outline-offset:-1px}
.ts-form{display:grid;grid-template-columns:1.2fr .7fr .8fr 1.3fr 1.3fr auto;gap:8px;align-items:end;margin-top:8px}
.ts-form label{display:block;color:#A9B4C8;font-size:12px;margin-bottom:5px}
.ts-err{padding:18px 20px;border-radius:14px;background:rgba(217,89,38,.14);border:1px solid rgba(217,89,38,.4);color:#FFD9C7;margin-bottom:14px;font-size:14px}
.ts-empty{padding:40px;text-align:center;color:#A9B4C8}
.ts-gap{margin-top:14px}
@media (max-width:900px){.ts-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ts-form{grid-template-columns:1fr 1fr}.ts{padding:84px 16px 40px}.ts-wrap{overflow-x:auto}}
`

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" })
const pad = (n: number) => String(n).padStart(2, "0")
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number)
    return new Date(y, m - 1, d)
}
const today = () => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
const daysUntil = (s: string) => Math.round((parse(s).getTime() - today().getTime()) / 86400000)
const nice = (s: string) => parse(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })
// same day of the month, one month later (the 31st becomes the last day of a short month, then goes back to the 31st)
function nextMonth(s: string, dueDay: number | null) {
    const d = parse(s)
    const day = dueDay || d.getDate()
    const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()
    const m = (d.getMonth() + 1) % 12
    const last = new Date(y, m + 1, 0).getDate()
    return iso(new Date(y, m, Math.min(day, last)))
}

function Status({ due }: { due: string | null }) {
    if (!due) return <span className="ts-tag unset">No due date</span>
    const n = daysUntil(due)
    if (n < 0) return <span className="ts-tag over">Overdue {-n} day{n === -1 ? "" : "s"}</span>
    if (n === 0) return <span className="ts-tag over">Due today</span>
    if (n <= 7) return <span className="ts-tag soon">Due in {n} day{n === 1 ? "" : "s"}</span>
    return <span className="ts-tag ok">Due in {n} days</span>
}

function toDraft(s: Sub): Draft {
    return {
        name: s.name,
        monthly_cost: s.monthly_cost == null ? "" : String(s.monthly_cost),
        next_due: s.next_due || "",
        billing_url: s.billing_url || "",
        notes: s.notes || "",
    }
}
// Draft -> row fields; returns an error message instead when something isn't valid
function fromDraft(d: Draft): Partial<Sub> | string {
    const name = d.name.trim()
    if (!name) return "Give the service a name."
    const raw = d.monthly_cost.replace(/[$,\s]/g, "")
    const cost = raw === "" ? null : Number(raw)
    if (cost != null && (!Number.isFinite(cost) || cost < 0)) return "Monthly cost should be a number, like 25 or 19.99."
    const url = d.billing_url.trim()
    if (url && !/^https?:\/\//i.test(url)) return "Billing link should start with https://"
    return {
        name,
        monthly_cost: cost == null ? null : Math.round(cost * 100) / 100,
        next_due: d.next_due || null,
        due_day: d.next_due ? parse(d.next_due).getDate() : null,
        billing_url: url || null,
        notes: d.notes.trim() || null,
    }
}

export default function Subscriptions() {
    const [rows, setRows] = useState<Sub[] | null>(null)
    const [err, setErr] = useState("")
    const [busy, setBusy] = useState<number | "new" | "load" | null>(null)
    const [editing, setEditing] = useState<number | null>(null)
    const [draft, setDraft] = useState<Draft>(BLANK)
    const [adding, setAdding] = useState<Draft>(BLANK)

    const sb: any = supabase || (typeof window !== "undefined" ? (window as any).supabase : null)

    const load = useCallback(async () => {
        if (!sb?.from) {
            setErr("Couldn't reach the database. Refresh the page.")
            return
        }
        setBusy("load")
        const { data, error } = await sb.from("tymple_subscriptions").select("id,name,monthly_cost,next_due,due_day,last_paid_on,billing_url,notes")
        setBusy(null)
        if (error) {
            setErr(/does not exist|Could not find/i.test(error.message) ? "The subscriptions table isn't set up yet. Run tymple_subscriptions.sql in Supabase (SQL Editor), then refresh." : error.message)
            return
        }
        setErr("")
        setRows((data || []).map((r: any) => ({ ...r, monthly_cost: r.monthly_cost == null ? null : Number(r.monthly_cost) })))
    }, [sb])
    useEffect(() => {
        load()
    }, [load])

    const save = async (id: number | "new", fields: Partial<Sub>) => {
        setBusy(id)
        const q = id === "new" ? sb.from("tymple_subscriptions").insert(fields) : sb.from("tymple_subscriptions").update(fields).eq("id", id)
        const { error } = await q
        setBusy(null)
        if (error) {
            setErr(/duplicate|unique/i.test(error.message) ? `There's already a service called "${fields.name}".` : error.message)
            return false
        }
        setErr("")
        await load()
        return true
    }

    const markPaid = (s: Sub) => {
        if (!s.next_due) return
        save(s.id, { last_paid_on: iso(today()), next_due: nextMonth(s.next_due, s.due_day) })
    }
    const remove = (s: Sub) => {
        if (!window.confirm(`Remove ${s.name} from subscriptions? This can't be undone.`)) return
        setBusy(s.id)
        sb.from("tymple_subscriptions")
            .delete()
            .eq("id", s.id)
            .then(({ error }: any) => {
                setBusy(null)
                if (error) setErr(error.message)
                else load()
            })
    }

    const sorted = useMemo(
        () =>
            [...(rows || [])].sort((a, b) => {
                if (a.next_due && b.next_due) return a.next_due < b.next_due ? -1 : a.next_due > b.next_due ? 1 : a.name.localeCompare(b.name)
                if (a.next_due) return -1
                if (b.next_due) return 1
                return a.name.localeCompare(b.name)
            }),
        [rows]
    )
    const monthly = sorted.reduce((t, s) => t + (s.monthly_cost || 0), 0)
    const missingCost = sorted.filter((s) => s.monthly_cost == null).length
    const upcoming = sorted.filter((s) => s.next_due)
    const next = upcoming[0]
    const overdue = upcoming.filter((s) => daysUntil(s.next_due!) < 0)
    const thisWeek = upcoming.filter((s) => {
        const n = daysUntil(s.next_due!)
        return n >= 0 && n <= 7
    })

    const field = (d: Draft, set: (d: Draft) => void, k: keyof Draft, props: any = {}) => (
        <input className="ts-in" value={d[k]} onChange={(e) => set({ ...d, [k]: e.target.value })} {...props} />
    )

    return (
        <div className="ts">
            <style>{CSS}</style>
            <div className="ts-head">
                <div>
                    <h1>Subscriptions</h1>
                    <div className="ts-sub">Paid services in the tymple tech stack · what each costs a month and when it's due</div>
                </div>
                <div className="ts-tools">
                    <button className="ts-pill" onClick={load} disabled={busy === "load"}>
                        {busy === "load" ? "Loading…" : "Refresh"}
                    </button>
                </div>
            </div>

            {err && <div className="ts-err">{err}</div>}
            {!rows && !err && <div className="ts-card ts-empty">Loading…</div>}

            {rows && (
                <>
                    <div className="ts-kpis">
                        <div className="ts-card ts-kpi">
                            <div className="l">Per month</div>
                            <div className="v">{money(monthly)}</div>
                            <div className="s">{missingCost ? `${missingCost} without a cost yet` : `${sorted.length} services`}</div>
                        </div>
                        <div className="ts-card ts-kpi">
                            <div className="l">Per year</div>
                            <div className="v">{money(monthly * 12)}</div>
                            <div className="s">at today's monthly costs</div>
                        </div>
                        <div className="ts-card ts-kpi">
                            <div className="l">Next payment</div>
                            <div className="v">{next ? next.name : "–"}</div>
                            <div className="s">{next ? `${nice(next.next_due!)}${next.monthly_cost != null ? ` · ${money(next.monthly_cost)}` : ""}` : "add due dates below"}</div>
                        </div>
                        <div className="ts-card ts-kpi">
                            <div className="l">{overdue.length ? "Overdue" : "Due this week"}</div>
                            <div className="v" style={overdue.length ? { color: "#FFB89A" } : undefined}>{overdue.length || thisWeek.length}</div>
                            <div className="s">{overdue.length ? overdue.map((s) => s.name).join(", ") : thisWeek.length ? money(thisWeek.reduce((t, s) => t + (s.monthly_cost || 0), 0)) + " due in the next 7 days" : "nothing in the next 7 days"}</div>
                        </div>
                    </div>

                    <div className="ts-card ts-wrap">
                        <p className="ts-title">Services</p>
                        <p className="ts-note">Soonest first. "Mark paid" moves the due date to the same day next month.</p>
                        {sorted.length === 0 ? (
                            <div className="ts-empty">No subscriptions yet. Add one below.</div>
                        ) : (
                            <table className="ts-table">
                                <thead>
                                    <tr>
                                        <th>Service</th>
                                        <th className="num">Monthly cost</th>
                                        <th>Next due</th>
                                        <th>Status</th>
                                        <th>Last paid</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {sorted.map((s) =>
                                        editing === s.id ? (
                                            <tr key={s.id}>
                                                <td>
                                                    {field(draft, setDraft, "name", { "aria-label": "Service" })}
                                                    <div style={{ marginTop: 6 }}>{field(draft, setDraft, "billing_url", { placeholder: "Billing link (https://…)", "aria-label": "Billing link" })}</div>
                                                    <div style={{ marginTop: 6 }}>{field(draft, setDraft, "notes", { placeholder: "Notes (plan, card, who pays)", "aria-label": "Notes", maxLength: 500 })}</div>
                                                </td>
                                                <td className="num">{field(draft, setDraft, "monthly_cost", { inputMode: "decimal", placeholder: "0.00", "aria-label": "Monthly cost", style: { textAlign: "right" } })}</td>
                                                <td>{field(draft, setDraft, "next_due", { type: "date", "aria-label": "Next due date" })}</td>
                                                <td colSpan={2} />
                                                <td className="acts">
                                                    <button className="ts-pill" onClick={() => setEditing(null)}>Cancel</button>
                                                    <button
                                                        className="ts-pill primary"
                                                        disabled={busy === s.id}
                                                        onClick={async () => {
                                                            const f = fromDraft(draft)
                                                            if (typeof f === "string") return setErr(f)
                                                            if (await save(s.id, f)) setEditing(null)
                                                        }}
                                                    >
                                                        {busy === s.id ? "Saving…" : "Save"}
                                                    </button>
                                                </td>
                                            </tr>
                                        ) : (
                                            <tr key={s.id}>
                                                <td>
                                                    <span className="ts-name">{s.name}</span>
                                                    {s.billing_url && (
                                                        <span className="ts-name">
                                                            <a href={s.billing_url} target="_blank" rel="noopener noreferrer">Billing ↗</a>
                                                        </span>
                                                    )}
                                                    {s.notes && <div className="ts-notes">{s.notes}</div>}
                                                </td>
                                                <td className="num">{s.monthly_cost == null ? <span className="ts-muted">not set</span> : money(s.monthly_cost)}</td>
                                                <td>{s.next_due ? nice(s.next_due) : <span className="ts-muted">not set</span>}</td>
                                                <td><Status due={s.next_due} /></td>
                                                <td className="ts-muted">{s.last_paid_on ? nice(s.last_paid_on) : "–"}</td>
                                                <td className="acts">
                                                    {s.next_due && (
                                                        <button className="ts-pill" disabled={busy === s.id} onClick={() => markPaid(s)}>
                                                            Mark paid
                                                        </button>
                                                    )}
                                                    <button
                                                        className="ts-pill"
                                                        onClick={() => {
                                                            setDraft(toDraft(s))
                                                            setEditing(s.id)
                                                        }}
                                                    >
                                                        Edit
                                                    </button>
                                                    <button className="ts-pill danger" disabled={busy === s.id} onClick={() => remove(s)}>
                                                        Remove
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>

                    <div className="ts-card ts-gap">
                        <p className="ts-title">Add a service</p>
                        <form
                            className="ts-form"
                            onSubmit={async (e) => {
                                e.preventDefault()
                                const f = fromDraft(adding)
                                if (typeof f === "string") return setErr(f)
                                if (await save("new", f)) setAdding(BLANK)
                            }}
                        >
                            <div><label>Service</label>{field(adding, setAdding, "name", { placeholder: "e.g. Vercel" })}</div>
                            <div><label>Monthly cost ($)</label>{field(adding, setAdding, "monthly_cost", { inputMode: "decimal", placeholder: "0.00" })}</div>
                            <div><label>Next due</label>{field(adding, setAdding, "next_due", { type: "date" })}</div>
                            <div><label>Billing link</label>{field(adding, setAdding, "billing_url", { placeholder: "https://…" })}</div>
                            <div><label>Notes</label>{field(adding, setAdding, "notes", { placeholder: "Plan, card, who pays", maxLength: 500 })}</div>
                            <button className="ts-pill primary" type="submit" disabled={busy === "new"}>
                                {busy === "new" ? "Adding…" : "Add"}
                            </button>
                        </form>
                    </div>
                </>
            )}
        </div>
    )
}
