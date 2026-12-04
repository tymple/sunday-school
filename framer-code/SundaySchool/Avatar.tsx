// My Profile puppet: a layered Baby Junebug avatar (field-trip/avatar/, see tools/prepare_avatar.py) and the
// avatar builder that follows my_profile_v2.html. The saved avatar is just asset IDs; the puppet is rebuilt from layers.
import * as React from "react"
import { useEffect, useMemo, useState } from "react"

export type AvatarSel = { base: "boy" | "girl"; skin: string; outfit: string; hair: string; hairColor: string; glasses: string; v: 1 }
type Layer = { id: string; label: string; src: string | null; swatch?: string; colors?: Record<string, string>; skin?: Record<string, string>; neck?: string }
type Swatch = { id: string; label: string; swatch: string }
// layers cut from the Baby Junebug hair, glasses and outfit boards (tools/prepare_avatar_boards.py)
// Pose B per outfit (tools/prepare_avatar_pose.py), on a wider canvas shifted `offset` px left of the head canvas
type PoseOutfit = { src: string; skin: Record<string, string>; still: string; ctl: string; wave: string; pivot: [number, number]; play: [number, number, number]; drop?: number }
type Pose = { canvas: [number, number]; offset: number; headDx?: number; outfits: Record<string, PoseOutfit> }
// the clothes and skin layers sit on a wider canvas than the head (so the hands are never cut off): offset px each side
export type AvatarManifest = { canvas: [number, number]; eyes: [number, number][]; skin: Layer[]; outfits: Layer[]; hair: Layer[]; hairColors: Swatch[]; glasses: Layer[]; pose?: Pose; body?: { canvas: [number, number]; offset: number } }

export const DEFAULTS: Record<"boy" | "girl", Omit<AvatarSel, "skin" | "v">> = {
    boy: { base: "boy", outfit: "varsity-s", hair: "short-afro", hairColor: "black", glasses: "none" },
    girl: { base: "girl", outfit: "utility-skirt", hair: "afro-puffs", hairColor: "black", glasses: "none" },
}
export const NEW_AVATAR: AvatarSel = { ...DEFAULTS.boy, skin: "warm", v: 1 }

let manifestP: Promise<AvatarManifest> | null = null
export function useAvatarManifest(base: string) {
    const [m, setM] = useState<AvatarManifest | null>(null)
    useEffect(() => {
        if (!manifestP) manifestP = cdnFetch(`${base}avatar/avatar.json`).then((r) => r.json())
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

/** The puppet's image layers, bottom to top: felt arms/legs, the felt neck, clothes, head, hair, glasses. */
export function puppetLayers(m: AvatarManifest, a: AvatarSel) {
    const s = sanitize(a, m)
    const o = m.outfits.find((x) => x.id === s.outfit)
    const h = m.hair.find((x) => x.id === s.hair)
    return {
        s,
        skin: o?.skin?.[s.skin] || null,
        cloth: o?.src || null,
        // the neck shows between the chin and the collar, so the head is always joined to the body
        neck: m.skin.find((x) => x.id === s.skin)?.neck || null,
        head: m.skin.find((x) => x.id === s.skin)?.src || null,
        hair: h?.src ? h.colors?.[s.hairColor] || h.src : null,
        glasses: m.glasses.find((x) => x.id === s.glasses)?.src || null,
    }
}

// ---------------------------------------------------------------- CDN rescue (shared by every Sunday School file)
// The CDN (jsDelivr) refuses files of this repo at random ("package size exceeded") wherever its cache is cold, so
// anything loaded from it gets a second try and then the same file straight from GitHub at the same commit:
//  · <img>, SVG <image>, <video>/<source> and <audio> in the page are repaired by one document-wide error listener;
//  · CSS backgrounds go through cssUrl(), JSON and sound data through cdnFetch(), Big Mama's lines through cdnPlay(),
//    and detached Audio objects through rescueMedia();
//  · once a fallback works, cdnUrl() hands it out everywhere and useCdn() re-renders whoever asked for it.
const CDN_GH = /^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^@/]+)@([^/]+)\/(.+)$/
const cdnWorks = new Map<string, string>() // original CDN URL → the address that loaded
const cdnOrig = new Map<string, string>() // fallback address → original CDN URL
export function cdnFallbacks(url: string): string[] {
    const g = CDN_GH.exec(url)
    if (!g) return [url]
    const list = [url, `${url}${url.includes("?") ? "&" : "?"}retry=1`, `https://raw.githubusercontent.com/${g[1]}/${g[2]}/${g[3]}/${g[4].split("?")[0]}`]
    list.slice(1).forEach((u) => cdnOrig.set(u, url))
    return list
}
/** The address to use for a CDN file: the original, or the fallback that worked for it. */
export function cdnUrl(url: string) {
    return cdnWorks.get(url) || url
}
let cdnVer = 0
let cdnBumpT: any = 0
function cdnFound(orig: string, u: string) {
    if (cdnWorks.get(orig) === u) return
    cdnWorks.set(orig, u)
    if (u === orig || typeof window === "undefined") return
    clearTimeout(cdnBumpT)
    cdnBumpT = setTimeout(() => (cdnVer++, window.dispatchEvent(new Event("ss-cdn"))), 30)
}
function cdnNext(cur: string): string | null {
    const orig = cdnOrig.get(cur) || cur
    const list = cdnFallbacks(orig)
    const i = list.indexOf(cur)
    return i >= 0 && i < list.length - 1 ? list[i + 1] : null
}
/** Re-render when a CDN file turns out to need its fallback (for CSS backgrounds that cannot repair themselves). */
export function useCdn() {
    const [, set] = useState(cdnVer)
    useEffect(() => {
        const f = () => set(cdnVer)
        window.addEventListener("ss-cdn", f)
        return () => window.removeEventListener("ss-cdn", f)
    }, [])
}
/** `url("…")` for a CSS background or mask; a failing CDN image is checked and swapped for its fallback. */
export function cssUrl(url: string) {
    if (CDN_GH.test(url) && !cdnWorks.has(url)) preload(url)
    return `url("${cdnUrl(url)}")`
}
/** fetch() through the fallbacks; resolves with the first good response (or the last one). */
export async function cdnFetch(url: string, init?: RequestInit): Promise<Response> {
    const tries = cdnFallbacks(cdnUrl(url) === url ? url : cdnUrl(url))
    let last: any = null
    for (let i = 0; i < tries.length; i++) {
        if (i) await new Promise((r) => setTimeout(r, 300 * i))
        try {
            const r = await fetch(tries[i], init)
            if (r.ok) return cdnFound(url, tries[i]), r
            last = r
        } catch (e) {
            last = e
        }
    }
    if (last instanceof Response) return last
    throw last || new Error("fetch failed")
}
/** Point a media element at a CDN file and play it, stepping through the fallbacks if it will not load. */
export async function cdnPlay(el: HTMLMediaElement, url: string): Promise<boolean> {
    const first = cdnUrl(url)
    const tries = first === url ? cdnFallbacks(url) : [first]
    for (let i = 0; i < tries.length; i++) {
        el.src = tries[i]
        el.currentTime = 0
        try {
            await el.play()
            cdnFound(url, tries[i])
            return true
        } catch (e: any) {
            if (e?.name === "NotAllowedError" || e?.name === "AbortError") return false // blocked or interrupted, not a load failure
        }
    }
    return false
}
function cdnRepair(el: Element) {
    const media = el instanceof HTMLMediaElement
    const cur = el instanceof HTMLImageElement ? el.currentSrc || el.src : el instanceof SVGImageElement ? el.href.baseVal : el instanceof HTMLSourceElement || media ? (el as any).src : ""
    if (!cur || (!CDN_GH.test(cur) && !cdnOrig.has(cur))) return
    const next = cdnNext(cur)
    if (!next) return
    setTimeout(() => {
        if (el instanceof HTMLImageElement) el.src = next
        else if (el instanceof SVGImageElement) el.setAttribute("href", next)
        else if (el instanceof HTMLSourceElement) {
            el.src = next
            ;(el.parentElement as HTMLMediaElement | null)?.load?.()
        } else if (media) (el as HTMLMediaElement).src = next
    }, cdnOrig.has(cur) ? 300 : 120)
}
function cdnLoaded(el: Element) {
    const cur = el instanceof HTMLImageElement ? el.currentSrc || el.src : el instanceof SVGImageElement ? el.href.baseVal : (el as any).currentSrc || (el as any).src || ""
    const orig = cur && cdnOrig.get(cur)
    if (orig) cdnFound(orig, cur)
}
/** A detached Audio/Video element repairs its own source the same way (it plays from the fallback next time). */
export function rescueMedia<T extends HTMLMediaElement>(el: T): T {
    el.addEventListener("error", () => cdnRepair(el))
    el.addEventListener("loadeddata", () => cdnLoaded(el))
    return el
}
if (typeof document !== "undefined" && !(window as any).__ssCdnRescue) {
    ;(window as any).__ssCdnRescue = true
    document.addEventListener("error", (e) => e.target instanceof Element && cdnRepair(e.target), true)
    document.addEventListener("load", (e) => e.target instanceof Element && cdnLoaded(e.target), true)
    document.addEventListener("loadeddata", (e) => e.target instanceof Element && cdnLoaded(e.target), true)
}

// Every layer is decoded before it is shown, and the last complete puppet stays up meanwhile: no frame with a
// missing head or bare arms while a new skin tone loads.
const pending = new Map<string, Promise<boolean>>()
const loadOne = (src: string) =>
    new Promise<boolean>((res) => {
        const im = new Image()
        im.decoding = "async"
        im.onload = () => (im.decode ? im.decode().then(() => res(true), () => res(true)) : res(true))
        im.onerror = () => res(false)
        im.src = src
    })
export function layerSrc(url: string) {
    return cdnUrl(url)
}
export function preload(url: string): Promise<boolean> {
    if (cdnWorks.has(url)) return Promise.resolve(true)
    let p = pending.get(url)
    if (!p) {
        p = (async () => {
            const tries = cdnFallbacks(url)
            for (let i = 0; i < tries.length; i++) {
                if (i) await new Promise((r) => setTimeout(r, 350 * i))
                if (await loadOne(tries[i])) {
                    cdnFound(url, tries[i])
                    pending.delete(url)
                    return true
                }
            }
            pending.delete(url)
            return false
        })()
        pending.set(url, p)
    }
    return p
}
function useReadyLayers(urls: string[]) {
    const key = urls.join("|")
    const [shown, setShown] = useState<{ key: string; urls: string[] }>(() => ({ key: urls.every((u) => cdnWorks.has(u)) ? key : "", urls: urls.every((u) => cdnWorks.has(u)) ? urls : [] }))
    const [slow, setSlow] = useState(false)
    useEffect(() => {
        if (shown.key === key) return
        if (urls.every((u) => cdnWorks.has(u))) return setShown({ key, urls })
        let live = true
        const t = setTimeout(() => live && setSlow(true), 160)
        Promise.all(urls.map(preload)).then((ok) => {
            if (!live) return
            // a layer that could not be loaded at all: keep the last whole puppet (only the very first one shows anyway)
            if (!ok.every(Boolean) && shown.urls.length) return setSlow(false)
            setShown({ key, urls: urls.filter((_, i) => ok[i]) })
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
    // canvas px [x, y, w, h]; the whole puppet's frame reaches past the head canvas when the hands do
    const box = view === "head" ? [59, 74, 440, 440] : view === "outfit" ? [20, 452, 560, 630] : m?.body ? [-72, 60, 744, 1030] : [0, 60, 600, 1030]
    const frame = { position: "relative" as const, overflow: "hidden", width: "100%", aspectRatio: `${box[2]} / ${box[3]}` }
    const L = m ? puppetLayers(m, a) : null
    const want = L ? ([L.skin, L.neck, L.cloth, L.head, L.hair, L.glasses].filter(Boolean) as string[]).map((x) => `${base}${x}`) : []
    const { urls, slow } = useReadyLayers(want)
    if (!m) return <div className={`av-puppet av-${view} ${className}`} style={frame} aria-hidden="true" />
    const [W, H] = m.canvas
    const sc = 100 / box[2]
    const bodyUrls = new Set(L && m.body ? ([L.skin, L.cloth].filter(Boolean) as string[]).map((x) => `${base}${x}`) : [])
    const wide = m.body ? { left: `${(-m.body.offset / W) * 100}%`, width: `${(m.body.canvas[0] / W) * 100}%` } : null
    return (
        <div className={`av-puppet av-${view} ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} aria-busy={slow || undefined} style={frame}>
            <div className="av-canvas" style={{ position: "absolute", width: `${W * sc}%`, left: `${-box[0] * sc}%`, top: `${(-box[1] / box[3]) * 100}%`, aspectRatio: `${W} / ${H}` }}>
                {urls.map((src) => (
                    <img key={src} src={layerSrc(src)} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", pointerEvents: "none", userSelect: "none", ...(wide && bodyUrls.has(src) ? { right: "auto", ...wide } : null) }} />
                ))}
            </div>
            {spinner && slow && <span className="av-spin" aria-hidden="true" />}
        </div>
    )
}

// ---------------------------------------------------------------- the waving puppet (landing page, field-trip entrance)
/** The child's puppet in "Pose B" from the Outfit Pose Board: controller in its right hand, waving with its left.
 *  The pose art (tools/prepare_avatar_pose.py) replaces the arms; the child's own head, hair and glasses sit on top,
 *  and the two raised hands are drawn again above the hair so big hairstyles never cover them. With wave on, the
 *  waving forearm turns as one piece about the pivot at the cuff; the still body lets go of it just above there. */
export function WavingPuppet({ base, m, a, className = "", label, wave = true }: { base: string; m: AvatarManifest | null; a: AvatarSel; className?: string; label?: string; wave?: boolean }) {
    const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "")
    const armRef = React.useRef<SVGGElement | null>(null)
    const L = m ? puppetLayers(m, a) : null
    const P = m && L ? m.pose?.outfits[L.s.outfit] : undefined
    const skin = P && L ? P.skin[L.s.skin] || Object.values(P.skin)[0] : null
    const want = P && L ? ([skin, P.src, L.neck, L.head, L.hair, L.glasses, P.still, P.ctl, P.wave].filter(Boolean) as string[]).map((x) => `${base}${x}`) : []
    const { loading } = useReadyLayers(want)
    useEffect(() => {
        if (!P || loading || !wave) return
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
        const t0 = performance.now()
        let raf = 0
        const frame = (now: number) => {
            const t = (now - t0) / 1000
            const cyc = t % 4.2
            const on = cyc < 2.4 ? Math.min(1, cyc / 0.35, (2.4 - cyc) / 0.35) : 0 // wave in bursts
            const deg = on * 8.5 * Math.sin(t * Math.PI * 2 * 1.5)
            armRef.current?.setAttribute("transform", `rotate(${deg.toFixed(2)} ${P.pivot[0]} ${P.pivot[1]})`)
            raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)
        return () => cancelAnimationFrame(raf)
    }, [P, loading, wave])

    const vb = "-170 40 940 1050"
    if (!m || !L || !P || loading) return <svg className={`wv-puppet ${className}`} viewBox={vb} aria-hidden="true" />
    const [W, H] = m.canvas
    const [PW, PH] = m.pose!.canvas
    const ox = -m.pose!.offset
    const img = (src: string | null) => (src ? <image href={layerSrc(`${base}${src}`)} x={0} y={0} width={W} height={H} preserveAspectRatio="none" /> : null)
    const pimg = (src: string | null) => (src ? <image href={layerSrc(`${base}${src}`)} x={0} y={0} width={PW} height={PH} preserveAspectRatio="none" /> : null)
    const body = (
        <>
            {pimg(skin)}
            {pimg(P.src)}
        </>
    )
    const mask = (k: string, src: string) => (
        <mask id={uid + k} maskUnits="userSpaceOnUse" x={0} y={0} width={PW} height={PH}>
            {pimg(src)}
        </mask>
    )
    return (
        <svg className={`wv-puppet ${className}`} viewBox={vb} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} overflow="visible">
            <style>{WV_CSS}</style>
            {/* the felt neck, under the clothes: it shows between the chin and the collar */}
            <g transform={`translate(${m.pose!.headDx || 0} ${P.drop || 0})`}>{img(L.neck)}</g>
            <g transform={`translate(${ox} 0)`}>
                <defs>
                    {mask("s", P.still)}
                    {mask("c", P.ctl)}
                    {mask("w", P.wave)}
                </defs>
                <g mask={`url(#${uid}s)`}>{body}</g>
            </g>
            {/* the head sits `drop` lower in this pose, just above the collar (and headDx right, over the renders' neck) */}
            <g transform={`translate(${m.pose!.headDx || 0} ${P.drop || 0})`}>
                {/* long hair was cut along the builder pose's shoulders, which sit elsewhere here: it tucks behind the
                    clothes instead of ending in a slanted line across them */}
                <defs>
                    <filter id={uid + "k"}>
                        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" />
                    </filter>
                    <mask id={uid + "h"} maskUnits="userSpaceOnUse" x={-400} y={-200} width={PW + 800} height={PH + 400}>
                        <rect x={-400} y={-200} width={PW + 800} height={PH + 400} fill="#fff" />
                        <g transform={`translate(${ox - (m.pose!.headDx || 0)} ${-(P.drop || 0)})`} mask={`url(#${uid}s2)`} filter={`url(#${uid}k)`}>
                            {pimg(P.src)}
                        </g>
                    </mask>
                    <mask id={uid + "s2"} maskUnits="userSpaceOnUse" x={0} y={0} width={PW} height={PH}>
                        {pimg(P.still)}
                    </mask>
                </defs>
                {img(L.head)}
                <g mask={`url(#${uid}h)`}>{img(L.hair)}</g>
                {img(L.glasses)}
            </g>
            <g transform={`translate(${ox} 0)`}>
                <g mask={`url(#${uid}c)`}>{body}</g>
                <g ref={armRef}>
                    <g mask={`url(#${uid}w)`}>{body}</g>
                </g>
                <circle className="wv-pulse" cx={P.play[0]} cy={P.play[1]} r={P.play[2]} fill="none" stroke="#ffb347" strokeWidth="6" />
            </g>
        </svg>
    )
}

const WV_CSS = `.wv-pulse{transform-box:fill-box;transform-origin:center;animation:wvPulse 1.6s ease-out infinite;pointer-events:none}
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

// phones (under 768px wide) get their own stacked layout of the same builder
const PHONE_QUERY = "(max-width: 767px)"
function usePhone() {
    const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null
    const [on, setOn] = useState(() => !!mq?.matches)
    useEffect(() => {
        if (!mq) return
        const f = () => setOn(mq.matches)
        f()
        mq.addEventListener?.("change", f)
        return () => mq.removeEventListener?.("change", f)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return on
}

export function AvatarBuilder({ base, initial, name, onSave, onCancel, saving }: { base: string; initial: AvatarSel; /** shown as the page heading, where it can be changed */ name?: string; onSave: (a: AvatarSel, name?: string) => void; onCancel?: () => void; saving?: boolean }) {
    const m = useAvatarManifest(base)
    const [a, setA] = useState<AvatarSel>(initial)
    const [myName, setMyName] = useState(name || "")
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

    const phone = usePhone()
    const last = cat === CATS.length - 1
    const next = () => (cat < CATS.length - 1 ? setCat(cat + 1) : onSave(a, myName.trim() || name || undefined))
    // the heading is the player's name, typed right there (it replaces "MY PROFILE" and the old name box)
    const nameField = (cls: string) => (
        <label className={cls}>
            {/* the hidden copy sizes the field to the name exactly */}
            <span className="av-fit">
                <span aria-hidden="true">{myName || "Your name"}</span>
                <input value={myName} size={1} maxLength={24} placeholder="Your name" aria-label="Your name" autoComplete="given-name" onChange={(e) => setMyName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
            </span>
            <span className="av-pen" aria-hidden="true">✎</span>
        </label>
    )
    const tile = (ch: (typeof choices)[number]) => (
        <button key={ch.id} type="button" role="radio" aria-checked={ch.on} aria-label={ch.label} className={`av-choice ${ch.on ? "av-on" : ""}`} onClick={ch.pick}>
            {ch.id === "none" && c.key === "glasses" ? <span className="av-none">∅</span> : <Puppet base={base} m={m} a={ch.preview} view={ch.view} />}
            <span>{ch.label}</span>
        </button>
    )
    if (phone)
        // one tall notebook page: heading, the big puppet, Start over, the four tabs, then the options (which scroll on
        // their own when the screen is tall enough), and a big Next / Save at the bottom
        return (
            <div className="av-root av-phone">
                <style>{CSS}</style>
                <div className="avm">
                    <header className="avm-head">
                        {onCancel ? (
                            <button type="button" className="avm-icon" aria-label="Back" onClick={() => (cat > 0 ? setCat(cat - 1) : onCancel())}>
                                ←
                            </button>
                        ) : (
                            <span className="avm-icon avm-gap" />
                        )}
                        <h1>{nameField("av-title avm-title")}</h1>
                        {onCancel ? (
                            <button type="button" className="avm-icon" aria-label="Close" onClick={onCancel}>
                                ✕
                            </button>
                        ) : (
                            <span className="avm-icon avm-gap" />
                        )}
                    </header>
                    <section className="avm-page">
                        <div className="avm-stage">
                            <Puppet base={base} m={m} a={a} label={name ? `${name}'s puppet` : "Your puppet"} spinner />
                        </div>
                        <div className="avm-row">
                            <button type="button" className="avm-over" onClick={() => setA(initial)}>
                                ↺ Start over
                            </button>
                        </div>
                        <nav className="avm-tabs" aria-label="Customization categories">
                            {CATS.map((k, i) => (
                                <button key={k.key} type="button" className={`avm-tab ${i === cat ? "av-on" : ""}`} aria-pressed={i === cat} onClick={() => setCat(i)}>
                                    <span className="av-ico" aria-hidden="true">
                                        {k.icon}
                                    </span>
                                    {k.label}
                                </button>
                            ))}
                        </nav>
                        <div className="avm-opts">
                            <div className="avm-step" aria-label={`Step ${cat + 1} of ${CATS.length}`}>
                                <span>
                                    Step {cat + 1} of {CATS.length}
                                </span>
                                <i aria-hidden="true">
                                    {CATS.map((_, i) => (
                                        <b key={i} className={i < cat ? "avm-was" : i === cat ? "avm-now" : ""} />
                                    ))}
                                </i>
                            </div>
                            <h2>{c.title}</h2>
                            <div className={`avm-grid avm-${c.key}`} role="radiogroup" aria-label={c.title}>
                                {choices.map(tile)}
                            </div>
                            {c.key === "about" && m && (
                                <>
                                    <h3>Skin color</h3>
                                    <div className="avm-grid avm-swatches" role="radiogroup" aria-label="Skin color">
                                        {m.skin.map((t) => (
                                            <button key={t.id} type="button" role="radio" aria-checked={a.skin === t.id} aria-label={t.label} className={`av-choice av-skin ${a.skin === t.id ? "av-on" : ""}`} onClick={() => set({ skin: t.id })}>
                                                <span className="av-swatch" style={{ background: t.swatch }} />
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                            {c.key === "hair" && m && a.hair !== "none" && (
                                <>
                                    <h3>Hair color</h3>
                                    <div className="avm-grid avm-swatches" role="radiogroup" aria-label="Hair color">
                                        {m.hairColors.map((t) => (
                                            <button key={t.id} type="button" role="radio" aria-checked={a.hairColor === t.id} aria-label={`${t.label} hair`} className={`av-choice av-skin ${a.hairColor === t.id ? "av-on" : ""}`} onClick={() => set({ hairColor: t.id })}>
                                                <span className="av-swatch" style={{ background: t.swatch }} />
                                                <span>{t.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                        <footer className="avm-foot">
                            {onCancel && (
                                <button type="button" className="avm-cancel" onClick={onCancel}>
                                    Cancel
                                </button>
                            )}
                            <button type="button" className={`avm-next ${last ? "av-done" : ""}`} disabled={saving} onClick={next}>
                                {saving ? "Saving…" : last ? "Save — that’s me! ✓" : "Next →"}
                            </button>
                        </footer>
                    </section>
                </div>
            </div>
        )

    return (
        <div className="av-root">
            <style>{CSS}</style>
            <div className="av-shell">
                <h1>{nameField("av-title")}</h1>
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
                            <button type="button" className={`av-next ${cat === CATS.length - 1 ? "av-done" : ""}`} disabled={saving} onClick={next}>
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
.av-title{display:inline-flex;align-items:center;gap:10px;max-width:100%;cursor:text}
.av-fit{display:inline-grid;min-width:0;max-width:min(70vw,760px)}
.av-fit > *{grid-area:1/1;min-width:0}
.av-fit > span{visibility:hidden;white-space:pre;padding:0 6px;border-bottom:3px solid transparent;overflow:hidden}
.av-title input{width:100%;margin:0;padding:0 4px;border:0;border-bottom:3px dashed transparent;border-radius:0;background:transparent;font:inherit;letter-spacing:inherit;text-transform:uppercase;color:inherit;text-shadow:inherit;-webkit-text-stroke:inherit;outline:none}
.av-title input::placeholder{color:rgba(255,230,0,.6)}
.av-title:hover input,.av-title input:focus{border-bottom-color:#FFE600}
.av-pen{flex:none;display:grid;place-items:center;width:1.7em;height:1.7em;border-radius:50%;background:#FFE600;color:#242222;font:900 .42em/1 Nunito,sans-serif;border:2px solid #242222;-webkit-text-stroke:0;text-shadow:none;box-shadow:0 3px 0 #242222}
.avm-title{justify-content:center}
.avm-title .av-fit{max-width:calc(100vw - 150px)}
.avm-title input{text-align:center}
.av-shell h1{margin:0 0 14px 8px;font:400 clamp(34px,4.6vw,56px)/1 Anton,Impact,sans-serif;letter-spacing:.02em;text-transform:uppercase;color:#FFE600;text-shadow:0 3px 0 #242222,0 8px 18px rgba(0,30,70,.35);-webkit-text-stroke:1.5px #242222}
.av-book{border:3px solid #222;display:grid;grid-template-columns:1fr 1fr;min-height:535px;background:#fff;box-shadow:8px 9px 0 #2224;border-radius:16px;overflow:hidden}
.av-stage{position:relative;background:#fff;padding:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-right:12px solid #29292c}
.av-stage>.av-puppet{max-width:min(290px,calc((100vh - 260px) * .58));filter:drop-shadow(0 10px 8px rgba(74,53,43,.22))}
.av-actions{display:flex;gap:10px;margin-top:8px}
.av-name{display:flex;align-items:center;gap:10px;margin-top:10px;font:900 15px Nunito,sans-serif;color:#242222}
.av-name input{width:180px;border:2px solid #29323c;border-radius:10px;padding:9px 12px;font:800 17px Nunito,sans-serif;color:#242222;background:#fff;box-shadow:2px 3px #29323c;min-height:44px}
.av-name input:focus{outline:3px solid #FFE600;outline-offset:1px}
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
/* ---- phones: one tall notebook page ---- */
.av-phone{overflow:hidden;display:flex;justify-content:center;padding:max(8px,env(safe-area-inset-top)) 0 max(8px,env(safe-area-inset-bottom))}
.avm{width:95vw;height:100%;display:flex;flex-direction:column;min-height:0}
.avm-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px}
.avm-head h1{margin:0;flex:1;text-align:center;font:400 clamp(32px,9.5vw,44px)/1 Anton,Impact,sans-serif;letter-spacing:.03em;color:#FFE600;text-shadow:0 3px 0 #242222,0 8px 18px rgba(0,30,70,.35);-webkit-text-stroke:1.5px #242222}
.avm-icon{flex:none;width:46px;height:46px;border-radius:50%;border:2px solid #242222;background:#fff;color:#242222;font:900 22px/1 Nunito,sans-serif;display:grid;place-items:center;box-shadow:2px 3px #242222;cursor:pointer;padding:0}
.avm-gap{visibility:hidden}
.avm-page{flex:1;min-height:0;display:flex;flex-direction:column;border:3px solid #222;border-top:12px solid #29292c;border-radius:16px;background:#fff;box-shadow:6px 7px 0 #2224;overflow:hidden}
.avm-stage{flex:none;display:flex;justify-content:center;padding:10px 0 0;background:#fff}
.avm-stage>.av-puppet{width:min(50vw,calc(29dvh * .62))!important;filter:drop-shadow(0 10px 8px rgba(74,53,43,.22))}
.avm-row{flex:none;display:flex;justify-content:center;align-items:center;gap:8px;padding:6px 12px 8px}
.avm-name{flex:1;min-width:0;max-width:220px;display:flex}
.avm-name input{width:100%;min-height:46px;border:2px solid #29323c;border-radius:12px;padding:0 12px;font:800 17px Nunito,sans-serif;color:#242222;background:#fff;box-shadow:2px 3px #29323c}
.avm-name input:focus{outline:3px solid #FFE600;outline-offset:1px}
.avm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.avm-over{flex:none;min-height:46px;padding:0 16px;border:2px solid #29323c;border-radius:999px;background:#fff;font:900 15px/1 Nunito,sans-serif;color:#242222;box-shadow:2px 3px #29323c;cursor:pointer}
.avm-tabs{flex:none;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:8px 8px;border-top:2px solid #e3e8ec;border-bottom:2px solid #e3e8ec;background:#fafbfc}
.avm-tab{min-height:58px;border:2px solid #26303c;background:#fff;border-radius:12px;padding:6px 2px;font:900 13px/1.05 Nunito,sans-serif;color:#242222;box-shadow:2px 3px #273240;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer}
.avm-tab .av-ico{font-size:21px;line-height:1}
.avm-tab.av-on{background:#FFE600;transform:translateY(2px);box-shadow:0 1px #273240}
.avm-opts{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:10px 12px 12px}
.avm-step{display:flex;align-items:center;justify-content:space-between;font:900 12px/1 Nunito,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#6b7782}
.avm-step i{display:flex;gap:5px}
.avm-step b{width:9px;height:9px;border-radius:50%;background:#d4dde2}
.avm-step b.avm-was{background:#008D45}
.avm-step b.avm-now{background:#242222;width:22px;border-radius:5px}
.avm-opts h2{margin:6px 0 10px;font:400 26px/1.1 Anton,Impact,sans-serif;color:#242222;letter-spacing:.01em}
.avm-opts h3{margin:14px 0 8px;font:900 18px Nunito,sans-serif;color:#242222}
.avm-grid{display:grid;gap:10px}
.avm-about,.avm-clothes{grid-template-columns:repeat(2,1fr)}
.avm-hair,.avm-glasses{grid-template-columns:repeat(3,1fr)}
.avm-swatches{grid-template-columns:repeat(4,1fr)}
.av-phone .av-choice{min-height:96px;font-size:14px;border-radius:14px}
.av-phone .av-choice .av-puppet{width:min(100%,80px)!important}
.av-phone .avm-about .av-choice,.av-phone .avm-clothes .av-choice{min-height:116px}
.av-phone .avm-about .av-choice .av-puppet{width:min(100%,84px)!important}
.av-phone .avm-clothes .av-choice .av-puppet{width:min(100%,96px)!important}
.av-phone .av-skin{min-height:64px}
.av-phone .av-swatch{width:46px;height:46px}
.av-phone .av-choice.av-on::after{width:24px;height:24px;font-size:14px}
.avm-foot{flex:none;display:flex;gap:10px;padding:10px 12px;border-top:2px solid #e3e8ec;background:#fff}
.avm-cancel{flex:none;min-height:56px;padding:0 16px;border:2px solid #29323c;border-radius:14px;background:#fff;font:900 16px/1 Nunito,sans-serif;color:#242222;box-shadow:2px 3px #29323c;cursor:pointer}
.avm-next{flex:1;min-height:56px;border:2px solid #25282b;border-radius:14px;background:#008D45;color:#fff;box-shadow:3px 4px #26303c;font:900 19px/1 Nunito,sans-serif;cursor:pointer}
.avm-next.av-done{background:#FFE600;color:#242222}
.avm-next:disabled{opacity:.6}
.avm-cancel:active,.avm-next:active,.avm-tab:active,.avm-over:active,.avm-icon:active{transform:translateY(2px);box-shadow:none}
/* short screens: the whole page scrolls instead (the options box would be too small on its own) */
@media (max-width:767px) and (max-height:640px){
  .av-phone{overflow:auto;display:block}
  .avm{height:auto;margin:0 auto}
  .avm-page,.avm-opts{overflow:visible}
  .avm-stage>.av-puppet{width:min(48vw,170px)!important}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`
