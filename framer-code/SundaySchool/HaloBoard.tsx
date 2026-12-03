// Halo Score + My Stickers (Field Trip phase 4). A child's own score, separate from the adult tymple Halo Score:
// it only counts Field Trip rewards (first completion only), capped at 100. Earned stickers peel off a backing
// sheet once, then live on the corkboard where they can be moved around (positions kept with the progress).
// Guests: progress lives on this device (ss-ft-progress). Signed-in children: a per-child copy, loaded from and
// mirrored to the server (Family.tsx); the server decides what was earned.
import * as React from "react"
import { useEffect, useRef, useState } from "react"
import StickerPeel from "./StickerPeel.tsx"
import { loadProgress } from "./ChicagoGame.tsx"
import { playerKey, syncPlacements, usePlayer, mamaSay } from "./Family.tsx"
import { Puppet, useAvatarManifest, cssUrl } from "./Avatar.tsx"

export type StickerDef = { id: string; label: string; src: string; w: number } // w = width as a share of the cork
const PROGRESS_KEY = "ss-ft-progress"
type Placement = { x: number; y: number; r: number }
type Prog = ReturnType<typeof loadProgress> & { placed?: Record<string, Placement> }

function save(p: Prog) {
    try {
        localStorage.setItem(playerKey(PROGRESS_KEY), JSON.stringify(p))
    } catch {}
    syncPlacements(p.placed)
}

// stickers peel (WebGL); without it they stay flat pictures that still drag
const canPeel = (() => {
    if (typeof document === "undefined") return false
    try {
        const c = document.createElement("canvas").getContext("webgl2")
        c?.getExtension("WEBGL_lose_context")?.loseContext()
        return !!c
    } catch {
        return false
    }
})()

function HaloRing({ score }: { score: number }) {
    const s = String(Math.max(0, Math.min(100, Math.round(score))))
    const frac = Math.max(0, Math.min(1, score / 100))
    const R = 104
    const C = 2 * Math.PI * R
    const size = s.length > 2 ? 78 : 96
    return (
        <svg className="hb-ring" viewBox="0 0 240 240" role="img" aria-label={`Halo Score ${s} out of 100`}>
            <defs>
                <linearGradient id="hb-gold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#FFF4A8" />
                    <stop offset=".45" stopColor="#FFE600" />
                    <stop offset="1" stopColor="#E6B23C" />
                </linearGradient>
                {/* foil balloon: bright band, Sunday School yellow body, warm shade at the bottom */}
                <linearGradient id="hb-foil" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#FFFBD1" />
                    <stop offset=".28" stopColor="#FFE600" />
                    <stop offset=".62" stopColor="#FFE600" />
                    <stop offset=".8" stopColor="#F2C200" />
                    <stop offset="1" stopColor="#FFF07A" />
                </linearGradient>
                <filter id="hb-glow" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="6" result="b" />
                    <feMerge>
                        <feMergeNode in="b" />
                        <feMergeNode in="SourceGraphic" />
                    </feMerge>
                </filter>
            </defs>
            <circle cx="120" cy="120" r="112" fill="none" stroke="#FFE600" strokeOpacity=".35" strokeWidth="14" filter="url(#hb-glow)" />
            <circle cx="120" cy="120" r={R} fill="none" stroke="url(#hb-gold)" strokeWidth="11" />
            <circle cx="120" cy="120" r={R} fill="none" stroke="#fffbe0" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 120 120)" opacity={frac ? 0.95 : 0} />
            <text x="120" y="74" textAnchor="middle" className="hb-ring-title">
                HALO SCORE
            </text>
            {/* the score as a foil balloon: dark outline under, foil fill, a white shine on top */}
            <g className="hb-num" style={{ fontSize: size }}>
                <text x="120" y="166" textAnchor="middle" stroke="#242222" strokeWidth="9" strokeLinejoin="round" fill="#242222">
                    {s}
                </text>
                <text x="120" y="166" textAnchor="middle" fill="url(#hb-foil)" stroke="#C99A00" strokeWidth="1.5">
                    {s}
                </text>
                <text x="116" y="160" textAnchor="middle" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2.2" strokeDasharray="10 60" strokeLinecap="round">
                    {s}
                </text>
            </g>
        </svg>
    )
}

// onHop + hopSrc: an empty board offers the landing page's white "Hop with Tenny!" button, which goes to Chicago
export default function HaloBoard({ base, stickers, onClose, onHop, hopSrc }: { base: string; stickers: StickerDef[]; onClose: () => void; onHop?: () => void; hopSrc?: string }) {
    const [prog, setProg] = useState<Prog>(() => loadProgress() as Prog)
    const who = usePlayer()
    const avatarBase = base // field-trip/ holds the avatar art too
    const m = useAvatarManifest(avatarBase)
    // a child's saved copy arrives from the server (or another device's award) → show it
    useEffect(() => {
        const f = () => setProg(loadProgress() as Prog)
        window.addEventListener("ss-progress-loaded", f)
        return () => window.removeEventListener("ss-progress-loaded", f)
    }, [])
    const placed = prog.placed || {}
    const earned = stickers.filter((d) => prog.stickers.includes(d.id))
    const fresh = earned.find((d) => !placed[d.id]) // earned but not yet peeled onto the board
    const cork = useRef<HTMLDivElement>(null)
    const [corkW, setCorkW] = useState(0)
    useEffect(() => {
        const el = cork.current
        if (!el) return
        const ro = new ResizeObserver(() => setCorkW(el.clientWidth))
        ro.observe(el)
        setCorkW(el.clientWidth)
        return () => ro.disconnect()
    }, [])
    // Big Mama on a new sticker
    const freshId = fresh?.id
    useEffect(() => {
        if (freshId) mamaSay(base, "school-sticker")
    }, [freshId])
    const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)

    const place = (id: string, p: Placement) => {
        setProg((o) => {
            const n = { ...o, placed: { ...(o.placed || {}), [id]: p } }
            save(n)
            return n
        })
    }
    const stickOn = (d: StickerDef) => {
        const i = Object.keys(placed).length
        place(d.id, { x: 0.2 + ((i * 0.27) % 0.6), y: 0.3 + Math.floor(i / 3) * 0.35, r: [-4, 3, -2, 5][i % 4] })
    }

    useEffect(() => {
        const k = (e: KeyboardEvent) => e.key === "Escape" && onClose()
        window.addEventListener("keydown", k)
        return () => window.removeEventListener("keydown", k)
    }, [onClose])

    // the board follows the drag on the window: the peeling sticker holds the pointer itself while it curls
    const onDown = (e: React.PointerEvent, id: string) => {
        if (e.button !== 0) return
        const r = cork.current!.getBoundingClientRect()
        const p = placed[id]
        drag.current = { id, dx: e.clientX - (r.left + p.x * r.width), dy: e.clientY - (r.top + p.y * r.height) }
        if (!canPeel) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        const move = (ev: PointerEvent) => onMove(ev)
        const up = () => {
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", up)
            window.removeEventListener("pointercancel", up)
            onUp()
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", up)
        window.addEventListener("pointercancel", up)
    }
    const onMove = (e: { clientX: number; clientY: number }) => {
        const d = drag.current
        if (!d) return
        const r = cork.current!.getBoundingClientRect()
        const x = Math.max(0.08, Math.min(0.92, (e.clientX - d.dx - r.left) / r.width))
        const y = Math.max(0.12, Math.min(0.88, (e.clientY - d.dy - r.top) / r.height))
        setProg((o) => ({ ...o, placed: { ...(o.placed || {}), [d.id]: { ...(o.placed || {})[d.id], x, y } } }))
    }
    const onUp = () => {
        if (!drag.current) return
        drag.current = null
        setProg((o) => (save(o), o))
    }
    const nudge = (e: React.KeyboardEvent, id: string) => {
        const m: Record<string, [number, number]> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }
        const v = m[e.key]
        if (!v) return
        e.preventDefault()
        const p = placed[id]
        place(id, { ...p, x: Math.max(0.08, Math.min(0.92, p.x + v[0])), y: Math.max(0.12, Math.min(0.88, p.y + v[1])) })
    }

    return (
        <div className="hb-root" role="dialog" aria-label="Halo Score and my stickers">
            <style>{CSS}</style>
            <button type="button" className="hb-close" onClick={onClose} aria-label="Close">
                ✕
            </button>
            <div className="hb-col">
                {who.kind === "child" && (
                    <div className="hb-me">
                        <span className="hb-me-pic">
                            <Puppet base={avatarBase} m={m} a={who.child.avatar} view="head" />
                        </span>
                        <div className="hb-me-txt">
                            <b>{who.child.nickname}</b>
                            <button type="button" className="hb-me-edit" onClick={() => window.dispatchEvent(new Event("ss-edit-avatar"))}>
                                Edit Profile
                            </button>
                        </div>
                    </div>
                )}
                {who.kind === "adult" && (
                    <div className="hb-me">
                        {who.avatar ? (
                            <span className="hb-me-pic">
                                <Puppet base={avatarBase} m={m} a={who.avatar} view="head" />
                            </span>
                        ) : (
                            <span className="hb-me-pic hb-me-adult" aria-hidden="true">
                                ☺
                            </span>
                        )}
                        <div className="hb-me-txt">
                            <b>{who.name || "Grown-up"}</b>
                            <button type="button" className="hb-me-edit" onClick={() => window.dispatchEvent(new Event("ss-edit-avatar"))}>
                                Edit Profile
                            </button>
                        </div>
                    </div>
                )}
                <HaloRing score={prog.halo} />
                <div className="hb-board" style={{ backgroundImage: cssUrl(`${base}halo/corkboard.webp`) }}>
                    <h2 className="hb-sr">My stickers</h2>
                    <div className="hb-cork" ref={cork}>
                        {earned
                            .filter((d) => placed[d.id])
                            .map((d) => {
                                const p = placed[d.id]
                                return (
                                    <button
                                        key={d.id}
                                        type="button"
                                        className="hb-sticker"
                                        aria-label={`${d.label} sticker. Drag, or use the arrow keys, to move it.`}
                                        style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${d.w * 100}%`, transform: `translate(-50%, -50%)${canPeel && corkW ? "" : ` rotate(${p.r}deg)`}` }}
                                        onPointerDown={(e) => onDown(e, d.id)}
                                        onKeyDown={(e) => nudge(e, d.id)}
                                    >
                                        {/* the image keeps the button's size; the peel draws the sticker (its corner lifts on hover, more while you drag) */}
                                        <img src={d.src} alt="" draggable={false} style={canPeel && corkW ? { visibility: "hidden" } : undefined} />
                                        {canPeel && corkW > 0 && <StickerPeel imageSrc={d.src} width={corkW * d.w} rotate={p.r} peelDirection={200} peelBackHoverPct={22} peelBackActivePct={38} finish="gloss" intro={false} draggable={false} />}
                                    </button>
                                )
                            })}
                        {earned.length === 0 &&
                            (onHop && hopSrc ? (
                                <div className="hb-empty">
                                    <p className="hb-first">Earn your first sticker</p>
                                    <button type="button" className="hb-hop" onClick={onHop} aria-label="Hop with Tenny! Play in Chicago to earn your first sticker">
                                        <img src={hopSrc} alt="" draggable={false} />
                                    </button>
                                </div>
                            ) : (
                                <p className="hb-empty">Play Hop with Tenny in Chicago to earn your first sticker!</p>
                            ))}
                    </div>
                </div>
            </div>

            {fresh && (
                <div className="hb-new" role="dialog" aria-label="New sticker">
                    <div className="hb-new-card">
                        <h2>You earned a new sticker!</h2>
                        <p>Peel it off, then stick it on your board.</p>
                        <div className="hb-peel">
                            <StickerPeel imageSrc={fresh.src} width={150} rotate={-3} peelDirection={200} finish="gloss" intro draggable={false} />
                        </div>
                        <button type="button" className="hb-btn" onClick={() => stickOn(fresh)}>
                            Stick it on my board
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

const CSS = `
@import url("https://fonts.googleapis.com/css2?family=Modak&family=Anton&display=swap");
.hb-root{position:absolute;inset:0;z-index:35;background:rgba(18,60,110,.12);-webkit-backdrop-filter:blur(14px) saturate(1.1);backdrop-filter:blur(14px) saturate(1.1);display:flex;align-items:flex-start;justify-content:center;overflow:auto;animation:hb-in .35s ease both}
@keyframes hb-in{from{opacity:0}}
.hb-col{margin:auto 0;display:flex;flex-direction:column;align-items:center;gap:clamp(18px,3.5vh,40px);padding:24px 16px;width:min(760px,100%)}
.hb-ring{width:clamp(170px,26vh,250px);height:auto;overflow:visible}
.hb-ring-title{font:900 17px Nunito,sans-serif;fill:#fff;stroke:#242222;stroke-width:4px;stroke-linejoin:round;paint-order:stroke;letter-spacing:.06em}
.hb-num text{font-family:Modak,'Arial Rounded MT Bold',Nunito,sans-serif;font-weight:400}
.hb-board{position:relative;width:min(440px,82vw);aspect-ratio:1042/747;background:center/100% 100% no-repeat;filter:drop-shadow(0 16px 24px rgba(0,0,0,.35))}
.hb-cork{position:absolute;left:5.8%;top:20%;width:88.9%;height:71.3%;touch-action:none}
.hb-sticker{position:absolute;padding:0;border:0;background:none;cursor:grab;filter:drop-shadow(0 4px 4px rgba(0,0,0,.35));touch-action:none}
.hb-sticker:has(.sticker-peel){filter:none}
.hb-sticker:active{cursor:grabbing;filter:drop-shadow(0 10px 10px rgba(0,0,0,.35))}
.hb-sticker:has(.sticker-peel):active{filter:none}
.hb-sticker img{width:100%;display:block;pointer-events:none}
.hb-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;margin:0;padding:0 12%;text-align:center;font:800 clamp(15px,2vw,20px)/1.3 Nunito,sans-serif;color:#fff;text-shadow:0 2px 3px rgba(0,0,0,.45)}
.hb-first{margin:0;padding:5px 14px;border-radius:999px;background:#fff;color:#242222;font:900 clamp(14px,1.9vw,18px)/1.2 Nunito,sans-serif;text-shadow:none;box-shadow:0 3px 8px rgba(0,0,0,.25)}
.hb-hop{position:relative;width:min(130px,30%);aspect-ratio:1;padding:0;border:0;background:none;cursor:pointer;transition:transform .15s;filter:drop-shadow(0 6px 10px rgba(0,0,0,.3))}
.hb-hop img{width:100%;height:100%;object-fit:contain;display:block}
.hb-hop:hover{transform:scale(1.05) rotate(-2deg)}
.hb-hop:active{transform:scale(.96)}
.hb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.hb-close{position:absolute;top:max(16px,env(safe-area-inset-top));right:max(16px,env(safe-area-inset-right));width:52px;height:52px;border-radius:50%;border:3px solid #fff;background:radial-gradient(circle at 35% 30%,#fff38a,#FFE600 55%,#e6b23c);color:#242222;font:900 20px/1 Nunito,sans-serif;cursor:pointer;z-index:2}
.hb-new{position:absolute;inset:0;display:grid;place-items:center;background:rgba(7,25,44,.55);z-index:3;padding:16px}
.hb-new-card{width:min(420px,100%);background:#FAF5ED;border-radius:30px;padding:24px 22px 20px;text-align:center;box-shadow:0 20px 40px rgba(0,0,0,.35)}
.hb-new-card h2{margin:0;font:400 30px/1.05 Anton,Impact,sans-serif;text-transform:uppercase;color:#242222}
.hb-new-card p{margin:6px 0 0;font:700 16px/1.3 Nunito,sans-serif;color:#242222}
.hb-peel{position:relative;height:250px;margin:10px auto 8px;width:240px;overflow:visible}
.hb-btn{min-height:52px;padding:0 24px;border-radius:999px;border:3px solid #fff;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,30,70,.28)}
@media (prefers-reduced-motion: reduce){.hb-root{animation:none}}
.hb-me{display:flex;align-items:center;gap:14px;background:rgba(250,245,237,.95);border-radius:24px;padding:8px 18px 8px 8px;box-shadow:0 6px 16px rgba(0,30,70,.2)}
.hb-me-pic{display:block;width:84px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 40%,#fff,#d9ecf9)}
.hb-me-txt{display:flex;flex-direction:column;align-items:flex-start;gap:2px;font-family:Nunito,system-ui,sans-serif}
.hb-me-txt b{font:900 22px/1.1 Nunito,sans-serif;color:#242222}
.hb-me-edit{margin-top:4px;border:3px solid #fff;border-radius:999px;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 14px Nunito,sans-serif;padding:8px 14px;min-height:36px;cursor:pointer}
.hb-me-adult{display:grid!important;place-items:center;aspect-ratio:1;font-size:46px;color:#242222}
`
