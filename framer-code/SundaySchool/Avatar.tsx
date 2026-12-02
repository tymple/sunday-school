// My Profile puppet: a layered Baby Junebug avatar (field-trip/avatar/, see tools/prepare_avatar.py) and the
// avatar builder that follows my_profile_v2.html. The saved avatar is just asset IDs; the puppet is rebuilt from layers.
import * as React from "react"
import { useEffect, useMemo, useState } from "react"

export type AvatarSel = { base: "boy" | "girl"; skin: string; outfit: string; hair: string; hairColor: string; glasses: string; v: 1 }
type Layer = { id: string; label: string; src: string | null; swatch?: string; temp?: boolean; colors?: Record<string, string> }
type Swatch = { id: string; label: string; swatch: string }
export type AvatarManifest = { canvas: [number, number]; eyes: [number, number][]; skin: Layer[]; outfits: Layer[]; hair: Layer[]; hairColors: Swatch[] }

export const DEFAULTS: Record<"boy" | "girl", Omit<AvatarSel, "skin" | "v">> = {
    boy: { base: "boy", outfit: "junebug", hair: "short", hairColor: "black", glasses: "none" },
    girl: { base: "girl", outfit: "lavender", hair: "puffs", hairColor: "black", glasses: "none" },
}
export const NEW_AVATAR: AvatarSel = { ...DEFAULTS.boy, skin: "warm", v: 1 }
export const GLASSES = [
    { id: "none", label: "No glasses" },
    { id: "round", label: "Round" },
    { id: "rectangle", label: "Rectangle" },
    { id: "blue", label: "Blue frames" },
    { id: "pink", label: "Pink frames" },
    { id: "sun", label: "Sunglasses" },
]

let manifestP: Promise<AvatarManifest> | null = null
export function useAvatarManifest(base: string) {
    const [m, setM] = useState<AvatarManifest | null>(null)
    useEffect(() => {
        if (!manifestP) manifestP = fetch(`${base}avatar/avatar.json`).then((r) => r.json())
        manifestP.then(setM).catch(() => {})
    }, [base])
    return m
}

/** Keep a saved avatar valid if the catalogue changes (unknown IDs fall back to defaults). */
export function sanitize(a: any, m: AvatarManifest | null): AvatarSel {
    const base = a?.base === "girl" ? "girl" : "boy"
    const d = { ...DEFAULTS[base], skin: "warm" }
    const ok = (list: Layer[] | undefined, id: string, fb: string) => (list && list.some((x) => x.id === id) ? id : fb)
    return {
        base,
        skin: m ? ok(m.skin, a?.skin, d.skin) : a?.skin || d.skin,
        outfit: m ? ok(m.outfits, a?.outfit, d.outfit) : a?.outfit || d.outfit,
        hair: m ? ok(m.hair, a?.hair, d.hair) : a?.hair || d.hair,
        hairColor: m ? ok(m.hairColors as any, a?.hairColor, "black") : a?.hairColor || "black", // older saves had a hat field: ignored now
        glasses: GLASSES.some((g) => g.id === a?.glasses) ? a.glasses : "none",
        v: 1,
    }
}

function Glasses({ id, eyes, W, H }: { id: string; eyes: [number, number][]; W: number; H: number }) {
    if (id === "none" || eyes.length < 2) return null
    const [[x1, y1], [x2, y2]] = eyes
    const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2
    const d = Math.hypot(x2 - x1, y2 - y1)
    const r = d * 0.42
    const col = { round: "#30343a", rectangle: "#6e442e", blue: "#2784bc", pink: "#e76c93", sun: "#242933" }[id] || "#30343a"
    const lens = id === "sun" ? "rgba(30,36,48,.86)" : "rgba(255,255,255,.12)"
    const sw = d * 0.07
    const shape = (x: number) =>
        id === "rectangle" ? <rect x={x - r * 1.05} y={-r * 0.78} width={r * 2.1} height={r * 1.56} rx={r * 0.3} fill={lens} stroke={col} strokeWidth={sw} /> : <ellipse cx={x} cy={0} rx={r} ry={id === "round" ? r : r * 0.86} fill={lens} stroke={col} strokeWidth={sw} />
    return (
        <svg className="av-glasses" viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} aria-hidden="true">
            <g transform={`translate(${cx} ${cy}) rotate(${ang})`} filter="drop-shadow(0 2px 2px rgba(0,0,0,.25))">
                {shape(-d / 2)}
                {shape(d / 2)}
                <path d={`M${-d / 2 + r * 0.9} ${-r * 0.15} Q0 ${-r * 0.55} ${d / 2 - r * 0.9} ${-r * 0.15}`} fill="none" stroke={col} strokeWidth={sw} strokeLinecap="round" />
                <path d={`M${-d / 2 - r} 0 l${-r * 0.7} ${-r * 0.25} M${d / 2 + r} 0 l${r * 0.7} ${-r * 0.25}`} stroke={col} strokeWidth={sw} strokeLinecap="round" />
            </g>
        </svg>
    )
}

/** The layered puppet. view="head" crops to the head and shoulders (thumbnails, profile chips). */
export function Puppet({ base, m, a, view = "full", className = "", label }: { base: string; m: AvatarManifest | null; a: AvatarSel; view?: "full" | "head" | "outfit"; className?: string; label?: string }) {
    if (!m) return <div className={`av-puppet av-${view} ${className}`} aria-hidden="true" />
    const [W, H] = m.canvas
    const find = (list: Layer[], id: string) => list.find((x) => x.id === id)?.src || null
    const h = m.hair.find((x) => x.id === a.hair)
    const hairSrc = h ? h.colors?.[a.hairColor] || h.src : null
    const layers = [find(m.skin, a.skin), "avatar/face.webp", find(m.outfits, a.outfit), hairSrc].filter(Boolean) as string[]
    // crop boxes in canvas px: [x, y, w, h]
    const box = view === "head" ? [130, 20, 520, 520] : view === "outfit" ? [40, 420, 800, 720] : [0, 0, W, H]
    const sc = 100 / box[2]
    return (
        <div className={`av-puppet av-${view} ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ position: "relative", overflow: "hidden", width: "100%", aspectRatio: `${box[2]} / ${box[3]}` }}>
            <div className="av-canvas" style={{ position: "absolute", width: `${W * sc}%`, left: `${-box[0] * sc}%`, top: `${(-box[1] / box[3]) * 100}%`, aspectRatio: `${W} / ${H}` }}>
                {layers.map((src) => (
                    <img key={src} src={`${base}${src}`} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", pointerEvents: "none", userSelect: "none" }} />
                ))}
                <Glasses id={a.glasses} eyes={m.eyes} W={W} H={H} />
            </div>
        </div>
    )
}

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
        return GLASSES.map((g) => ({ id: g.id, label: g.label, on: a.glasses === g.id, pick: () => set({ glasses: g.id }), preview: { ...a, glasses: g.id }, view: "head" as const }))
    }, [m, c.key, a])

    const surprise = () => {
        if (!m) return
        const r = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)]
        const b = r(["boy", "girl"] as const)
        setA({ base: b, skin: r(m.skin).id, outfit: r(m.outfits).id, hair: r(m.hair).id, hairColor: r(m.hairColors).id, glasses: r(GLASSES).id, v: 1 })
    }

    return (
        <div className="av-root" style={{ ["--cloud" as any]: `url(${base}ui/cotton-cloud.webp)` }}>
            <style>{CSS}</style>
            <i className="av-c av-c1" aria-hidden="true" />
            <i className="av-c av-c2" aria-hidden="true" />
            <i className="av-c av-c3" aria-hidden="true" />
            <div className="av-shell">
                <h1>My Profile</h1>
                <section className="av-book">
                    <div className="av-stage">
                        <Puppet base={base} m={m} a={a} label={name ? `${name}'s puppet` : "Your puppet"} />
                        <div className="av-actions">
                            <button type="button" className="av-small" onClick={surprise}>
                                ✦ Surprise me
                            </button>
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
                                    {ch.id === "none" && c.key !== "about" ? <span className="av-none">∅</span> : <Puppet base={base} m={m} a={ch.preview} view={ch.view} />}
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
.av-root{position:fixed;inset:0;z-index:2147483100;overflow:auto;background:linear-gradient(145deg,#c9e7f9,#eff9ff);font-family:Nunito,system-ui,sans-serif;color:#24262b}
.av-c{position:fixed;background:var(--cloud) center/contain no-repeat;pointer-events:none;filter:drop-shadow(0 10px 14px rgba(0,40,90,.12))}
.av-c1{width:420px;height:210px;left:-150px;top:6%}
.av-c2{width:520px;height:260px;right:-220px;bottom:4%}
.av-c3{width:260px;height:130px;right:6%;top:-40px;opacity:.85}
.av-shell{position:relative;max-width:1120px;margin:24px auto 26px;padding:0 18px}
.av-shell h1{margin:0 0 14px 8px;font:900 clamp(28px,4vw,46px)/1 Nunito,sans-serif;letter-spacing:-.5px;color:#1a4d82;text-shadow:2px 2px #fff}
.av-book{border:3px solid #222;display:grid;grid-template-columns:1fr 1fr;min-height:535px;background:#fff;box-shadow:8px 9px 0 #2224;border-radius:16px;overflow:hidden}
.av-stage{position:relative;background:repeating-linear-gradient(0deg,#fff 0,#fff 29px,#e6edf1 30px,#fff 31px);padding:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-right:12px solid #29292c}
.av-stage>.av-puppet{max-width:360px;filter:drop-shadow(0 10px 8px rgba(74,53,43,.22))}
.av-actions{display:flex;gap:10px;margin-top:8px}
.av-small{border:2px solid #29323c;background:#fff;border-radius:10px;padding:10px 14px;font:900 14px/1 Nunito,sans-serif;cursor:pointer;box-shadow:2px 3px #29323c;min-height:44px}
.av-small:active,.av-next:active,.av-choice:active{transform:translateY(2px);box-shadow:none}
.av-panel{padding:24px 26px;display:flex;flex-direction:column;min-width:0}
.av-panel h2{font:900 28px/1.1 Nunito,sans-serif;color:#214e82;margin:4px 0 14px}
.av-choices{display:grid;grid-template-columns:repeat(3,1fr);gap:11px;align-content:start;max-height:410px;overflow:auto;padding:3px 5px 7px 2px}
.av-choice{border:2px solid #d4dde2;border-radius:14px;min-height:96px;background:#f9fbfc;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:6px 4px;font:800 13px/1.15 Nunito,sans-serif;color:#344454;position:relative;text-align:center}
.av-choice .av-puppet{width:84%}
.av-choice.av-on{border:3px solid #2865a2;background:#e9f4ff;padding:5px 3px}
.av-choice.av-on::after{content:"✓";position:absolute;right:5px;top:5px;background:#2865a2;color:#fff;border-radius:50%;width:20px;height:20px;display:grid;place-items:center;font-size:12px}
.av-none{font-size:40px;color:#9aa7b2;line-height:1.6}
.av-skin-h{grid-column:1/-1;margin:8px 0 0;color:#214e82;font:900 17px Nunito,sans-serif}
.av-skin{min-height:68px}
.av-swatch{flex:none;width:54px;height:54px;border-radius:50%;border:2px solid #0002;box-shadow:inset 3px 4px 5px #fff4,inset -4px -4px 6px #0002}
.av-foot{display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:16px}
.av-next{border:2px solid #25282b;border-radius:12px;background:#a9d46c;color:#23351d;box-shadow:3px 4px #26303c;padding:12px 22px;font:900 16px/1 Nunito,sans-serif;cursor:pointer;min-height:48px}
.av-next.av-done{background:#ffd66a}
.av-tabs{display:flex;gap:8px;margin:16px 0 8px}
.av-tab{flex:1;min-width:0;cursor:pointer;border:2px solid #26303c;background:#fff;border-radius:12px;padding:10px 4px;font:900 13px/1.1 Nunito,sans-serif;box-shadow:3px 4px #273240;display:flex;flex-direction:column;align-items:center;gap:4px}
.av-tab .av-ico{font-size:22px}
.av-tab.av-on{background:#f9db74;transform:translateY(2px);box-shadow:1px 2px #273240}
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
  .av-stage>.av-puppet{max-width:170px}
  .av-tabs{position:sticky;bottom:0;z-index:2;margin:10px -10px 0;padding:8px 10px max(8px,env(safe-area-inset-bottom));background:linear-gradient(transparent,#e4f3fc 30%)}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`
