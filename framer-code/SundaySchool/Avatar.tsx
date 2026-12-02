// My Profile puppet: a layered Baby Junebug avatar (field-trip/avatar/, see tools/prepare_avatar.py) and the
// avatar builder that follows my_profile_v2.html. The saved avatar is just asset IDs; the puppet is rebuilt from layers.
import * as React from "react"
import { useEffect, useMemo, useState } from "react"

export type AvatarSel = { base: "boy" | "girl"; skin: string; outfit: string; hair: string; hairColor: string; glasses: string; v: 1 }
type Layer = { id: string; label: string; src: string | null; swatch?: string; colors?: Record<string, string>; skin?: Record<string, string> }
type Swatch = { id: string; label: string; swatch: string }
// layers cut from the Baby Junebug hair, glasses and outfit boards (tools/prepare_avatar_boards.py)
type Joints = { shoulder: [number, number]; elbow: [number, number]; hand: [number, number] }
// arm rig per outfit (tools/prepare_avatar_rig.py): "long" sleeves move with the arm; "short" = only the felt arm moves, under the clothes
type Rig = { kind: "long" | "short"; l: Joints; r: Joints }
export type AvatarManifest = { canvas: [number, number]; eyes: [number, number][]; skin: Layer[]; outfits: Layer[]; hair: Layer[]; hairColors: Swatch[]; glasses: Layer[]; rig?: Record<string, Rig> }

export const DEFAULTS: Record<"boy" | "girl", Omit<AvatarSel, "skin" | "v">> = {
    boy: { base: "boy", outfit: "varsity-s", hair: "short-afro", hairColor: "black", glasses: "none" },
    girl: { base: "girl", outfit: "utility-skirt", hair: "afro-puffs", hairColor: "black", glasses: "none" },
}
export const NEW_AVATAR: AvatarSel = { ...DEFAULTS.boy, skin: "warm", v: 1 }

let manifestP: Promise<AvatarManifest> | null = null
export function useAvatarManifest(base: string) {
    const [m, setM] = useState<AvatarManifest | null>(null)
    useEffect(() => {
        if (!manifestP) manifestP = fetch(`${base}avatar/avatar.json`).then((r) => r.json())
        manifestP.then(setM).catch(() => {})
    }, [base])
    return m
}

/** Keep a saved avatar valid if the catalogue changes (unknown IDs fall back to the defaults). */
export function sanitize(a: any, m: AvatarManifest | null): AvatarSel {
    const base = a?.base === "girl" ? "girl" : "boy"
    const d = { ...DEFAULTS[base], skin: "warm" }
    const ok = (list: { id: string }[] | undefined, id: string, fb: string) => (list ? (list.some((x) => x.id === id) ? id : fb) : id || fb)
    return {
        base,
        skin: ok(m?.skin, a?.skin, d.skin),
        outfit: ok(m?.outfits, a?.outfit, d.outfit),
        hair: ok(m?.hair, a?.hair, d.hair),
        hairColor: ok(m?.hairColors, a?.hairColor, "black"),
        glasses: ok(m?.glasses, a?.glasses, "none"),
        v: 1,
    }
}

/** The puppet's image layers, bottom to top: felt arms/legs, clothes, head, hair, glasses. */
export function puppetLayers(m: AvatarManifest, a: AvatarSel) {
    const s = sanitize(a, m)
    const o = m.outfits.find((x) => x.id === s.outfit)
    const h = m.hair.find((x) => x.id === s.hair)
    return {
        s,
        skin: o?.skin?.[s.skin] || null,
        cloth: o?.src || null,
        head: m.skin.find((x) => x.id === s.skin)?.src || null,
        hair: h?.src ? h.colors?.[s.hairColor] || h.src : null,
        glasses: m.glasses.find((x) => x.id === s.glasses)?.src || null,
    }
}

// Every layer is decoded before it is shown, and the last complete puppet stays up meanwhile: no frame with a
// missing head or bare arms while a new skin tone loads.
const ready = new Set<string>()
const pending = new Map<string, Promise<void>>()
export function preload(url: string): Promise<void> {
    if (ready.has(url)) return Promise.resolve()
    let p = pending.get(url)
    if (!p) {
        p = new Promise<void>((res) => {
            const im = new Image()
            im.decoding = "async"
            im.onload = () => {
                const done = () => (ready.add(url), pending.delete(url), res())
                im.decode ? im.decode().then(done, done) : done()
            }
            im.onerror = () => (pending.delete(url), res())
            im.src = url
        })
        pending.set(url, p)
    }
    return p
}
function useReadyLayers(urls: string[]) {
    const key = urls.join("|")
    const [shown, setShown] = useState<{ key: string; urls: string[] }>(() => ({ key: urls.every((u) => ready.has(u)) ? key : "", urls: urls.every((u) => ready.has(u)) ? urls : [] }))
    const [slow, setSlow] = useState(false)
    useEffect(() => {
        if (shown.key === key) return
        if (urls.every((u) => ready.has(u))) return setShown({ key, urls })
        let live = true
        const t = setTimeout(() => live && setSlow(true), 160)
        Promise.all(urls.map(preload)).then(() => {
            if (!live) return
            setShown({ key, urls })
            setSlow(false)
        })
        return () => {
            live = false
            clearTimeout(t)
        }
    }, [key])
    return { urls: shown.urls, loading: shown.key !== key, slow: slow && shown.key !== key }
}

/** The layered puppet. view="head" crops to the head (thumbnails, profile chips); "outfit" to the clothes. */
export function Puppet({ base, m, a, view = "full", className = "", label, spinner }: { base: string; m: AvatarManifest | null; a: AvatarSel; view?: "full" | "head" | "outfit"; className?: string; label?: string; spinner?: boolean }) {
    const box = view === "head" ? [90, 70, 420, 420] : view === "outfit" ? [20, 452, 560, 630] : [0, 60, 600, 1030] // canvas px [x, y, w, h]
    const frame = { position: "relative" as const, overflow: "hidden", width: "100%", aspectRatio: `${box[2]} / ${box[3]}` }
    const L = m ? puppetLayers(m, a) : null
    const want = L ? ([L.skin, L.cloth, L.head, L.hair, L.glasses].filter(Boolean) as string[]).map((x) => `${base}${x}`) : []
    const { urls, slow } = useReadyLayers(want)
    if (!m) return <div className={`av-puppet av-${view} ${className}`} style={frame} aria-hidden="true" />
    const [W, H] = m.canvas
    const sc = 100 / box[2]
    return (
        <div className={`av-puppet av-${view} ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} aria-busy={slow || undefined} style={frame}>
            <div className="av-canvas" style={{ position: "absolute", width: `${W * sc}%`, left: `${-box[0] * sc}%`, top: `${(-box[1] / box[3]) * 100}%`, aspectRatio: `${W} / ${H}` }}>
                {urls.map((src) => (
                    <img key={src} src={src} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", pointerEvents: "none", userSelect: "none" }} />
                ))}
            </div>
            {spinner && slow && <span className="av-spin" aria-hidden="true" />}
        </div>
    )
}

// ---------------------------------------------------------------- the waving puppet (landing page, field-trip entrance)
/** Grey game controller (the landing page's design: d-pad, two buttons, the orange play button), centred on 0,0, 170 wide. */
function Controller({ pulse }: { pulse?: boolean }) {
    return (
        <g>
            <path d="M-62-22h124c22 0 32 14 34 34l6 38c3 20-10 30-24 22l-30-18c-6-4-12-6-20-6h-56c-8 0-14 2-20 6l-30 18c-14 8-27-2-24-22l6-38c2-20 12-34 34-34z" fill="#d9d4d6" stroke="#a9a2a6" strokeWidth="3" />
            <path d="M-62-22h124c16 0 25 8 30 20h-184c5-12 14-20 30-20z" fill="#efeaec" />
            <rect x="-58" y="-34" width="30" height="14" rx="7" fill="#4a4448" />
            <rect x="28" y="-34" width="30" height="14" rx="7" fill="#4a4448" />
            <path d="M-62-6h12v12h12v12h-12v12h-12v-12h-12v-12h12z" fill="#3b3539" />
            <rect x="-17" y="-12" width="34" height="9" rx="4.5" fill="#3b3539" />
            <rect x="-12" y="6" width="9" height="5" rx="2.5" fill="#6b6468" />
            <rect x="3" y="6" width="9" height="5" rx="2.5" fill="#6b6468" />
            <circle cx="-22" cy="26" r="12" fill="#3b3539" />
            <circle cx="20" cy="26" r="12" fill="#3b3539" />
            <circle cx="52" cy="2" r="22" fill="#f37321" stroke="#c95512" strokeWidth="3" />
            <path d="M45-9l18 11-18 11z" fill="#fff" />
            {pulse && <circle className="wv-pulse" cx="52" cy="2" r="22" fill="none" stroke="#ffb347" strokeWidth="5" />}
        </g>
    )
}

/** The child's puppet holding the controller in its right hand and waving with its left. Head and body stay still;
 *  only the arms turn (shoulder and elbow), so every hairstyle, outfit and skin tone works without new art. */
export function WavingPuppet({ base, m, a, className = "", label, wave = true, hold = true }: { base: string; m: AvatarManifest | null; a: AvatarSel; className?: string; label?: string; wave?: boolean; hold?: boolean }) {
    const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "")
    const refs = React.useRef<Record<string, SVGGElement | null>>({})
    const L = m ? puppetLayers(m, a) : null
    const rig = m && L ? m.rig?.[L.s.outfit] : undefined
    const want = L ? ([L.skin, L.cloth, L.head, L.hair, L.glasses].filter(Boolean) as string[]).map((x) => `${base}${x}`) : []
    const masks = rig && L ? ["body", "lu", "lf", "ru", "rf"].map((k) => `${base}avatar/rig-${L.s.outfit}-${k}.png`) : []
    const { urls, loading } = useReadyLayers([...want, ...masks])
    useEffect(() => {
        if (!rig || loading) return
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        const t0 = performance.now()
        let raf = 0
        const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)
        const set = (k: string, deg: number, p: [number, number]) => {
            const v = `rotate(${deg.toFixed(2)} ${p[0]} ${p[1]})`
            for (const sfx of ["", "c"]) refs.current[k + sfx]?.setAttribute("transform", v)
        }
        const frame = (now: number) => {
            const t = reduce ? 9 : (now - t0) / 1000
            const up = ease(t / 0.9)
            const bob = reduce ? 0 : Math.sin(t * 1.4)
            const lu = hold ? 34 * up + 2 * bob : 3 * bob
            const lf = hold ? 58 * up + 3 * Math.sin(t * 1.4 + 1) : 4 * up
            const cyc = (t - 0.9) % 4.6
            const w = !reduce && wave && t > 0.9 && cyc < 2.8 ? Math.min(1, cyc / 0.3, (2.8 - cyc) / 0.3) : 0 // wave in bursts
            const ru = -108 * up + 3 * bob
            const rf = -34 * up + 22 * w * Math.sin(t * Math.PI * 2 * 1.6)
            set("lu", lu, rig.l.shoulder)
            set("lf", lf, rig.l.elbow)
            set("ru", ru, rig.r.shoulder)
            set("rf", rf, rig.r.elbow)
            // keep the controller level in the hand
            const h = rig.l.hand
            refs.current.ctl?.setAttribute("transform", `translate(${h[0] + 10} ${h[1] - 34}) rotate(${(-(lu + lf)).toFixed(2)}) scale(.82)`)
            if (!reduce) raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)
        return () => cancelAnimationFrame(raf)
    }, [rig, loading, wave, hold])

    const vb = "-170 40 940 1050"
    if (!m || !L || !rig || loading)
        return <svg className={`wv-puppet ${className}`} viewBox={vb} aria-hidden="true" />
    const [W, H] = m.canvas
    const img = (src: string | null) => (src ? <image href={`${base}${src}`} x={0} y={0} width={W} height={H} preserveAspectRatio="none" /> : null)
    const mk = (k: string) => `url(#${uid}${k})`
    const long = rig.kind === "long"
    const arm = (side: "l" | "r", top: boolean) => {
        // top = the copy drawn above the clothes (controller only, for "short" outfits)
        const u = side + "u", f = side + "f"
        return (
            <g ref={(el) => { refs.current[u + (top ? "c" : "")] = el }}>
                {!top && <g mask={mk(u)}>{img(L.skin)}{long && img(L.cloth)}</g>}
                <g ref={(el) => { refs.current[f + (top ? "c" : "")] = el }}>
                    {!top && <g mask={mk(f)}>{img(L.skin)}{long && img(L.cloth)}</g>}
                    {side === "l" && top && (
                        <g ref={(el) => { refs.current.ctl = el }}>
                            <Controller pulse />
                        </g>
                    )}
                </g>
            </g>
        )
    }
    return (
        <svg className={`wv-puppet ${className}`} viewBox={vb} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} overflow="visible">
            <style>{WV_CSS}</style>
            <defs>
                {["body", "lu", "lf", "ru", "rf"].map((k) => (
                    <mask key={k} id={uid + k} maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
                        <image href={`${base}avatar/rig-${L.s.outfit}-${k}.png`} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
                    </mask>
                ))}
            </defs>
            <g mask={mk("body")}>
                {img(L.skin)}
                {long && img(L.cloth)}
            </g>
            {arm("l", false)}
            {arm("r", false)}
            {!long && img(L.cloth)}
            {img(L.head)}
            {img(L.hair)}
            {img(L.glasses)}
            {hold && arm("l", true)}
        </svg>
    )
}

const WV_CSS = `.wv-pulse{transform-box:fill-box;transform-origin:center;animation:wvPulse 1.6s ease-out infinite}
@keyframes wvPulse{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(1.9)}}
@media(prefers-reduced-motion:reduce){.wv-pulse{animation:none;opacity:0}}`

// ---------------------------------------------------------------- the builder (My Profile)
type Cat = "about" | "clothes" | "hair" | "glasses"
const CATS: { key: Cat; label: string; title: string; icon: string }[] = [
    { key: "about", label: "About me", title: "Boy or girl?", icon: "☺" },
    { key: "clothes", label: "Clothes", title: "Choose your clothes", icon: "👕" },
    { key: "hair", label: "Hair", title: "Choose your hair", icon: "✂" },
    { key: "glasses", label: "Glasses", title: "Choose your glasses", icon: "👓" },
]

export function AvatarBuilder({ base, initial, name, onSave, onCancel, saving }: { base: string; initial: AvatarSel; name?: string; onSave: (a: AvatarSel) => void; onCancel?: () => void; saving?: boolean }) {
    const m = useAvatarManifest(base)
    const [a, setA] = useState<AvatarSel>(initial)
    const [cat, setCat] = useState(0)
    useEffect(() => {
        if (m) setA((x) => sanitize(x, m))
    }, [m])
    const c = CATS[cat]
    const set = (patch: Partial<AvatarSel>) =>
        setA((x) => {
            return { ...x, ...patch }
        })
    const choices = useMemo(() => {
        if (!m) return []
        if (c.key === "about")
            return (["boy", "girl"] as const).map((b) => ({ id: b, label: b === "boy" ? "Boy" : "Girl", on: a.base === b, pick: () => setA((x) => ({ ...x, ...DEFAULTS[b] })), preview: { ...a, ...DEFAULTS[b] } as AvatarSel, view: "head" as const }))
        if (c.key === "clothes") return m.outfits.map((o) => ({ id: o.id, label: o.label, on: a.outfit === o.id, pick: () => set({ outfit: o.id }), preview: { ...a, outfit: o.id }, view: "outfit" as const }))
        if (c.key === "hair") return m.hair.map((o) => ({ id: o.id, label: o.label, on: a.hair === o.id, pick: () => set({ hair: o.id }), preview: { ...a, hair: o.id }, view: "head" as const }))
        return m.glasses.map((g) => ({ id: g.id, label: g.label, on: a.glasses === g.id, pick: () => set({ glasses: g.id }), preview: { ...a, glasses: g.id }, view: "head" as const }))
    }, [m, c.key, a])

    // warm every skin tone for the chosen outfit (head + arms), so tapping a swatch swaps at once
    useEffect(() => {
        if (!m || c.key !== "about") return
        const o = m.outfits.find((x) => x.id === a.outfit)
        m.skin.forEach((t) => {
            preload(`${base}${t.src}`)
            if (o?.skin?.[t.id]) preload(`${base}${o.skin[t.id]}`)
        })
    }, [m, c.key, a.outfit])

    return (
        <div className="av-root">
            <style>{CSS}</style>
            <div className="av-shell">
                <h1>MY PROFILE</h1>
                <section className="av-book">
                    <div className="av-stage">
                        <Puppet base={base} m={m} a={a} label={name ? `${name}'s puppet` : "Your puppet"} spinner />
                        <div className="av-actions">
                            <button type="button" className="av-small" onClick={() => setA(initial)}>
                                ↺ Start over
                            </button>
                        </div>
                    </div>
                    <div className="av-panel">
                        <h2>{c.title}</h2>
                        <div className="av-choices" role="radiogroup" aria-label={c.title}>
                            {choices.map((ch) => (
                                <button key={ch.id} type="button" role="radio" aria-checked={ch.on} aria-label={ch.label} className={`av-choice ${ch.on ? "av-on" : ""}`} onClick={ch.pick}>
                                    {ch.id === "none" && c.key === "glasses" ? <span className="av-none">∅</span> : <Puppet base={base} m={m} a={ch.preview} view={ch.view} />}
                                    <span>{ch.label}</span>
                                </button>
                            ))}
                            {c.key === "about" && m && (
                                <>
                                    <h3 className="av-skin-h">Skin color</h3>
                                    {m.skin.map((t) => (
                                        <button key={t.id} type="button" role="radio" aria-checked={a.skin === t.id} aria-label={t.label} className={`av-choice av-skin ${a.skin === t.id ? "av-on" : ""}`} onClick={() => set({ skin: t.id })}>
                                            <span className="av-swatch" style={{ background: t.swatch }} />
                                        </button>
                                    ))}
                                </>
                            )}
                            {c.key === "hair" && m && a.hair !== "none" && (
                                <>
                                    <h3 className="av-skin-h">Hair color</h3>
                                    {m.hairColors.map((t) => (
                                        <button key={t.id} type="button" role="radio" aria-checked={a.hairColor === t.id} aria-label={`${t.label} hair`} className={`av-choice av-skin ${a.hairColor === t.id ? "av-on" : ""}`} onClick={() => set({ hairColor: t.id })}>
                                            <span className="av-swatch" style={{ background: t.swatch }} />
                                            <span>{t.label}</span>
                                        </button>
                                    ))}
                                </>
                            )}
                        </div>
                        <div className="av-foot">
                            {onCancel ? (
                                <button type="button" className="av-small" onClick={onCancel}>
                                    Cancel
                                </button>
                            ) : (
                                <span />
                            )}
                            <button type="button" className={`av-next ${cat === CATS.length - 1 ? "av-done" : ""}`} disabled={saving} onClick={() => (cat < CATS.length - 1 ? setCat(cat + 1) : onSave(a))}>
                                {saving ? "Saving…" : cat < CATS.length - 1 ? "Next →" : "That’s me! ✓"}
                            </button>
                        </div>
                    </div>
                </section>
                <nav className="av-tabs" aria-label="Customization categories">
                    {CATS.map((k, i) => (
                        <button key={k.key} type="button" className={`av-tab ${i === cat ? "av-on" : ""}`} aria-pressed={i === cat} onClick={() => setCat(i)}>
                            <span className="av-ico" aria-hidden="true">
                                {k.icon}
                            </span>
                            {k.label}
                        </button>
                    ))}
                </nav>
            </div>
        </div>
    )
}

const CSS = `
.av-puppet{position:relative;overflow:hidden;width:100%}
.av-canvas{position:absolute}

.av-canvas img{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;user-select:none}
@import url("https://fonts.googleapis.com/css2?family=Anton&family=Nunito:wght@700;800;900&display=swap");
.av-root{position:fixed;inset:0;z-index:2147483100;overflow:auto;background:rgba(18,60,110,.18);-webkit-backdrop-filter:blur(10px) saturate(1.1);backdrop-filter:blur(10px) saturate(1.1);font-family:Nunito,system-ui,sans-serif;color:#242222}
.av-spin{position:absolute;left:50%;top:44%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:5px solid rgba(255,230,0,.35);border-top-color:#FFE600;animation:avSpin .8s linear infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.25))}
@keyframes avSpin{to{transform:rotate(360deg)}}
.av-shell{position:relative;max-width:1120px;margin:24px auto 26px;padding:0 18px}
.av-shell h1{margin:0 0 14px 8px;font:400 clamp(34px,4.6vw,56px)/1 Anton,Impact,sans-serif;letter-spacing:.02em;text-transform:uppercase;color:#FFE600;text-shadow:0 3px 0 #242222,0 8px 18px rgba(0,30,70,.35);-webkit-text-stroke:1.5px #242222}
.av-book{border:3px solid #222;display:grid;grid-template-columns:1fr 1fr;min-height:535px;background:#fff;box-shadow:8px 9px 0 #2224;border-radius:16px;overflow:hidden}
.av-stage{position:relative;background:repeating-linear-gradient(0deg,#fff 0,#fff 29px,#e6edf1 30px,#fff 31px);padding:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-right:12px solid #29292c}
.av-stage>.av-puppet{max-width:min(290px,calc((100vh - 260px) * .58));filter:drop-shadow(0 10px 8px rgba(74,53,43,.22))}
.av-actions{display:flex;gap:10px;margin-top:8px}
.av-small{border:2px solid #29323c;background:#fff;border-radius:10px;padding:10px 14px;font:900 14px/1 Nunito,sans-serif;cursor:pointer;box-shadow:2px 3px #29323c;min-height:44px}
.av-small:active,.av-next:active,.av-choice:active{transform:translateY(2px);box-shadow:none}
.av-panel{padding:24px 26px;display:flex;flex-direction:column;min-width:0}
.av-panel h2{font:400 30px/1.1 Anton,Impact,sans-serif;letter-spacing:.01em;color:#242222;margin:4px 0 14px}
.av-choices{display:grid;grid-template-columns:repeat(3,1fr);gap:11px;align-content:start;max-height:410px;overflow:auto;padding:3px 5px 7px 2px}
.av-choice{border:2px solid #d4dde2;border-radius:14px;min-height:96px;background:#f9fbfc;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:6px 4px;font:800 13px/1.15 Nunito,sans-serif;color:#344454;position:relative;text-align:center}
.av-choice .av-puppet{width:clamp(60px,8.4vw,96px)!important;flex:none}
.av-choice.av-on{border:3px solid #242222;background:#FFF8B0;padding:5px 3px}
.av-choice.av-on::after{content:"✓";position:absolute;right:5px;top:5px;background:#008D45;color:#fff;border-radius:50%;width:20px;height:20px;display:grid;place-items:center;font-size:12px}
.av-none{font-size:40px;color:#9aa7b2;line-height:1.6}
.av-skin-h{grid-column:1/-1;margin:8px 0 0;color:#242222;font:800 17px Nunito,sans-serif}
.av-skin{min-height:68px}
.av-swatch{flex:none;width:54px;height:54px;border-radius:50%;border:2px solid #0002;box-shadow:inset 3px 4px 5px #fff4,inset -4px -4px 6px #0002}
.av-foot{display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:16px}
.av-next{border:2px solid #25282b;border-radius:12px;background:#008D45;color:#fff;box-shadow:3px 4px #26303c;padding:12px 22px;font:900 16px/1 Nunito,sans-serif;cursor:pointer;min-height:48px}
.av-next.av-done{background:#FFE600;color:#242222}
.av-next:disabled{opacity:.6}
.av-tabs{display:flex;gap:8px;margin:16px 0 8px}
.av-tab{flex:1;min-width:0;cursor:pointer;border:2px solid #26303c;background:#fff;border-radius:12px;padding:10px 4px;font:900 13px/1.1 Nunito,sans-serif;box-shadow:3px 4px #273240;display:flex;flex-direction:column;align-items:center;gap:4px}
.av-tab .av-ico{font-size:22px}
.av-tab.av-on{background:#FFE600;transform:translateY(2px);box-shadow:1px 2px #273240}
@media(max-width:700px){
  .av-shell{padding:0 10px;margin-top:12px}
  .av-book{grid-template-columns:1fr;min-height:auto}
  .av-stage{border-right:0;border-bottom:8px solid #29292c;padding:12px}
  .av-stage>.av-puppet{max-width:210px}
  .av-panel{padding:14px}
  .av-panel h2{font-size:22px;margin-bottom:8px}
  .av-choices{grid-template-columns:repeat(4,1fr);gap:6px;max-height:260px}
  .av-choice{min-height:74px;font-size:10.5px}
  .av-swatch{width:38px;height:38px}
  .av-tab{font-size:10.5px;padding:8px 1px}
  .av-stage>.av-puppet{max-width:150px}
  .av-tabs{position:sticky;bottom:0;z-index:2;margin:10px -10px 0;padding:8px 10px max(8px,env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(255,255,255,.85) 30%)}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`
