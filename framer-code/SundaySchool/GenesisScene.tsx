// GENESIS landing scene for tymple.com/sunday (signed-in view).
// Phase 1: composition based on the approved mockup (1510 x 1041), plus a tall stacked version for phones. Phase 2: the GENESIS TV works;
// on screens where the TV's glass is too small for YouTube's 200px player minimum, playing zooms the scene in on the TV.
// Every position below is a percentage of that stage, so the scene scales as one piece.
// The sky is the page's own cloud video behind this component.
// Assets: genesis/ in github.com/tymple/sunday-school (built by tools/prepare_genesis_assets.py).
import * as React from "react"
import { flushSync } from "react-dom"

// ---------------------------------------------------------------- catalog
export type Tape = { id: string; title: string; youtubeId: string }
// Ten Commandments plays the Good Neighbor video until the real one is on YouTube.
export const TAPES: Tape[] = [
    { id: "shout-day", title: "Shout Day", youtubeId: "K_gXAp4LovQ" },
    { id: "books-of-the-bible", title: "Books of the Bible", youtubeId: "LrtTx0xbIIc" },
    { id: "jesus-loves-me", title: "Jesus Loves Me", youtubeId: "fJ5Vmat13fI" },
    { id: "his-eye-is-on-the-sparrow", title: "His Eye Is On the Sparrow", youtubeId: "GOVnHdawP5g" },
    { id: "be-a-good-neighbor", title: "Be A Good Neighbor", youtubeId: "MheHPCtmi7g" },
    { id: "ten-commandments", title: "Ten Commandments", youtubeId: "MheHPCtmi7g" },
]
export const FEATURED = "ten-commandments"

// ---------------------------------------------------------------- layouts (percent of the stage)
// Two compositions of the same objects: the wide one (the approved 1510 x 1041 mockup) and a tall one for phones
// and portrait tablets (1000 x 2830), where the sections stack: logo, TV, tapes, lesson book, Tenny.
type Box = { left: number; top: number; width: number; height?: number }
const pct = (b: Box): React.CSSProperties => ({ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, ...(b.height ? { height: `${b.height}%` } : {}) })
// Two clouds, one look: the same cotton texture with no tinting.
// Each is drawn twice: once behind the objects, and once in front with only its lower part showing
// (a soft scalloped mask), so the TV feet, Tenny's shoes and the notebook's base sink into the same cloud.
// cut = where the front copy starts, in % of the cloud's own height; bump = size of the bigger scallops, in % of its box.
type Cloud = Box & { src: "cloudLong" | "cloudBig"; cut: number; bumpW: number; bumpH: number; shadow?: boolean; front?: boolean }
type Pin = { x: number; y: number }
type Layout = {
    name: "wide" | "tall"
    w: number
    h: number
    fit: number // the stage may be this many window heights tall (1 = always fits)
    tv: Box
    tvH: number // TV height in % of the stage
    player: Box & { height: number }
    logo: Box
    tenny: Box & { height: number }
    notebook: Box
    // the tape stack is built up from its base (y = base), so a sixth tape lands on top instead of sinking into the cloud
    stack: { left: number; width: number; base: number }
    // the "Pick a tape!" callout: where it sits (its centre), which way its arrow points, and its text size (% of stage width)
    pick: { x: number; y: number; arrow: "right" | "left"; size: number }
    starW: number // % of the stage width
    stars: { x: number; y: number; s: number }[]
    clouds: Cloud[]
    pinW: number // % of the stage width
    pins: { hop: Pin; lesson: Pin }
}
// TV master is 1330 x 1182: housing x 29-1280, y 27-1143; controls end at y 1038, feet from y ~1095.
// The YouTube player gets the largest rectangle that fits entirely inside the glass (x 225-1076, y 181-674),
// so no part of the TV ever sits in front of the player or its controls (YouTube embed rules).
const withTV = (l: Omit<Layout, "tvH" | "player">): Layout => {
    const tvH = l.tv.width * (l.w / l.h) * (1182 / 1330)
    const player = {
        left: l.tv.left + l.tv.width * (225 / 1330),
        top: l.tv.top + tvH * (181 / 1182),
        width: l.tv.width * (851 / 1330),
        height: tvH * (493 / 1182),
    }
    return { ...l, tvH, player }
}

const WIDE = withTV({
    name: "wide",
    w: 1510,
    h: 1041,
    fit: 1,
    tv: { left: 28, top: 19.7, width: 44 },
    // a little smaller, with more room above it; its bottom sits just above the TV housing (y 21%)
    logo: { left: 50, top: 4, width: 19.5 },
    // Tenny-with-controller clip is 420 x 520; Tenny fills x 40-317, y 229-491 of it.
    // This box is that Tenny area; his feet land at y 72%, resting on the cloud with only the sole edges in it.
    tenny: { left: 0, top: 35, width: 26.97, height: 37 },
    notebook: { left: 77, top: 25, width: 17.5 },
    stack: { left: 71.3, width: 19.5, base: 84.5 },
    pick: { x: 58.5, y: 83, arrow: "right", size: 2.2 },
    starW: 4.6,
    stars: [
        { x: 22.5, y: 15, s: 1 },
        { x: 26.2, y: 9.5, s: 0.9 },
        { x: 70.5, y: 17.5, s: 0.95 },
        { x: 73.2, y: 8.5, s: 0.85 },
        { x: 77.2, y: 13, s: 1 },
    ],
    clouds: [
        // the featured cloud: Tenny, TV and tape stack. A touch flatter than the art (42% tall instead of 45.7%)
        // so its soft bottom edge ends at ~98% of the stage instead of being cut off; front copy starts at stage y 73.5%
        { src: "cloudLong", left: -3, top: 57, width: 106, height: 42, cut: 39.3, bumpW: 6.5, bumpH: 9 },
        // the notebook's cloud wraps up its sides; front copy starts at stage y 53%
        { src: "cloudBig", left: 67, top: 40, width: 36, cut: 50.4, bumpW: 10, bumpH: 12, shadow: true },
    ],
    pinW: 8.2,
    // Hop sits just over Tenny's right foot
    pins: { hop: { x: 12.4, y: 71.9 }, lesson: { x: 91.5, y: 55 } },
})

// The tall layout is drawn in units of a 1000 x 2830 stage, then turned into percentages.
const TW = 1000
const TH = 2830
const tb = (left: number, top: number, width: number, height?: number) => ({
    left: (left / TW) * 100,
    top: (top / TH) * 100,
    width: (width / TW) * 100,
    ...(height ? { height: (height / TH) * 100 } : {}),
})
const tp = (x: number, y: number): Pin => ({ x: (x / TW) * 100, y: (y / TH) * 100 })
const TALL = withTV({
    name: "tall",
    w: TW,
    h: TH,
    fit: 1.6, // taller than a phone screen: the page scrolls down to the book and Tenny
    logo: tb(500, 90, 520),
    tv: tb(70, 400, 860), // 764 tall: feet from y 1107, housing ends 1139
    // the tapes, a little left of centre like the sketch, with the callout to their right
    stack: { left: 25, width: 33, base: (1555 / TH) * 100 },
    pick: { ...tp(800, 1410), arrow: "left", size: 5.4 },
    // the lesson book, then Tenny (box = the Tenny area, 277 x 262 in the clip), each with its pin to the right
    notebook: tb(330, 1690, 290),
    tenny: tb(265, 2195, 440, 416) as Box & { height: number },
    starW: 7,
    stars: [
        { x: 8, y: 9.2, s: 1 },
        { x: 14.5, y: 6.4, s: 0.85 },
        { x: 85.5, y: 6.4, s: 0.85 },
        { x: 92, y: 9.2, s: 1 },
    ],
    clouds: [
        // under the TV: front copy starts at y 1110, just under where the feet begin
        { src: "cloudLong", ...tb(-90, 992, 1180, 300), cut: 39.3, bumpW: 6.5, bumpH: 9 },
        // under the tapes. The stack sits on top of it, so it has no front copy (which would also cover the book below)
        { src: "cloudLong", ...tb(105, 1478, 620, 200), cut: 40, bumpW: 9, bumpH: 11, shadow: true, front: false },
        // under the lesson book; it wraps up the book's sides
        { src: "cloudBig", ...tb(170, 1880, 640), cut: 50.4, bumpW: 10, bumpH: 12, shadow: true },
        // under Tenny: his soles sink just into the front copy (y 2606)
        { src: "cloudLong", ...tb(40, 2488, 920, 300), cut: 39.3, bumpW: 8, bumpH: 10 },
    ],
    pinW: 19,
    pins: { lesson: tp(735, 1935), hop: tp(790, 2470) },
})

// the tall layout for portrait screens (phones, tablets held upright)
const TALL_QUERY = "(max-aspect-ratio: 4/5)"
function useLayout(): Layout {
    const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(TALL_QUERY) : null
    const [tall, setTall] = React.useState(() => !!mq?.matches)
    React.useEffect(() => {
        if (!mq) return
        const on = () => setTall(mq.matches)
        on()
        mq.addEventListener?.("change", on)
        return () => mq.removeEventListener?.("change", on)
    }, [])
    return tall ? TALL : WIDE
}

// The glass hole is a bowed CRT shape (x 167-1134, y 140-715). The CRT picture fills it.
const TV_SCREEN = { left: 12.56, top: 11.84, width: 72.71, height: 48.65 }
// Hit areas for the physical controls, in TV master pixels [left, top, right, bottom]
const CONTROLS = {
    power: [163, 938, 263, 1038],
    volDown: [342, 957, 418, 1033],
    volUp: [442, 957, 518, 1033],
    play: [570, 958, 688, 1032],
    pause: [715, 958, 826, 1032],
    eject: [853, 958, 968, 1032],
    fullscreen: [1002, 958, 1108, 1032],
} as const
const LED = [286, 982, 314, 1010]
// the VHS slot (the recessed "VIDEO RECORDER" panel), in TV master pixels
const SLOT = [316, 822, 992, 900]
const MIN_PLAYER_PX = 200 // YouTube: the player viewport must be at least 200 x 200
// Hand-stacked look: each tape (top to bottom) sits a little off from the one below, in % of a tape's width, plus a hair of tilt
const STAGGER = [
    { x: 3.5, r: 0.5 },
    { x: -3.5, r: -0.4 },
    { x: -0.5, r: 0.2 },
    { x: 3, r: 0.6 },
    { x: -1.5, r: -0.2 },
    { x: 2, r: 0.4 },
]

const cloudMask = (c: Cloud): React.CSSProperties => {
    // two rows of soft scallops (big, and smaller ones offset between them) sitting on the cut line, plus solid cloud below it
    const big = { w: c.bumpW, h: c.bumpH }
    const small = { w: c.bumpW * 0.62, h: c.bumpH * 0.7 }
    // each tile is 2h tall and centred on the cut line, so the top half of its circle is the bump
    const posY = (h: number) => ((c.cut - h) / (100 - 2 * h)) * 100
    const bump = "radial-gradient(closest-side circle at 50% 50%, #000 70%, transparent 100%)"
    const v = {
        maskImage: `${bump}, ${bump}, linear-gradient(to bottom, transparent ${c.cut}%, #000 ${c.cut + 0.5}%)`,
        maskSize: `${big.w}% ${big.h * 2}%, ${small.w}% ${small.h * 2}%, 100% 100%`,
        maskPosition: `0 ${posY(big.h)}%, ${small.w * 0.5}% ${posY(small.h)}%, 0 0`,
        maskRepeat: "repeat-x, repeat-x, no-repeat",
    }
    return { ...v, WebkitMaskImage: v.maskImage, WebkitMaskSize: v.maskSize, WebkitMaskPosition: v.maskPosition, WebkitMaskRepeat: v.maskRepeat } as React.CSSProperties
}

type Props = {
    base: string // where genesis/ is served from, ending in "/"
    tennyClips: string // folder of the existing Tenny clips (no trailing slash)
    notebookSrc: string // existing notebook cover art
    skyImg: string // still of the page's sky video, reflected in the pins
    logo: React.ReactNode
    onHop: () => void
    onLesson: (from: DOMRect | null) => void
    onTrack?: (event: string, detail?: Record<string, any>, once?: boolean) => void
}
type Zoom = { w: number; l: number; t: number; fill: boolean }
type R = { x: number; y: number; w: number; h: number }

export default function GenesisScene({ base, tennyClips, notebookSrc, skyImg, logo, onHop, onLesson, onTrack }: Props) {
    const g = (p: string) => `${base}genesis/${p}`
    const L = useLayout()
    sfx.base = g("sfx/")
    React.useEffect(() => {
        // fetch + decode the sounds once the scene is up and the browser is idle (no audio plays until a click)
        const w = window as any
        const id = w.requestIdleCallback ? w.requestIdleCallback(() => sfx.preload(), { timeout: 4000 }) : setTimeout(() => sfx.preload(), 1500)
        return () => (w.cancelIdleCallback ? w.cancelIdleCallback(id) : clearTimeout(id))
    }, [])
    const [loadedId, setLoadedId] = React.useState<string | null>(FEATURED)
    // a tape on its way into the TV (already out of the stack) and one on its way back (in the stack, but not shown yet)
    const [incoming, setIncoming] = React.useState<string | null>(null)
    const [returning, setReturning] = React.useState<string | null>(null)
    const loaded = TAPES.find((t) => t.id === loadedId) || null
    const stack = TAPES.filter((t) => t.id !== loadedId && t.id !== incoming)
    const tvBusy = React.useRef(false)
    const moving = React.useRef(0) // tapes in the air
    const tvApi = React.useRef<{ leaveZoom: () => void } | null>(null)
    const rootRef = React.useRef<HTMLDivElement>(null)
    const stageRef = React.useRef<HTMLDivElement>(null)
    const [zoom, setZoomState] = React.useState<null | Zoom>(null)
    const zoomRef = React.useRef<null | Zoom>(null)
    zoomRef.current = zoom
    // where the stage must sit for a zoom.
    // TV: the TV fills ~90% of the visible window. On a phone that leaves the player under YouTube's 200px minimum,
    //     so it zooms further, until the glass spans the screen (the TV's sides go off the edges).
    // fill: the player alone fills the window (full screen where the browser won't do real full screen, like iPhone),
    //     leaving a strip at the top and bottom for the Back button so nothing ever sits on the player.
    const zoomBox = (fill: boolean): Zoom => {
        const root = rootRef.current!
        const rr = root.getBoundingClientRect()
        const vw = root.clientWidth
        const vh = window.innerHeight
        const ar = L.h / L.w
        const pw = L.player.width / 100
        const ph = (L.player.height / 100) * ar
        if (fill) {
            const w = Math.min(vw / pw, (vh - 2 * 60) / ph)
            const h = w * ar
            const cx = (w * (L.player.left + L.player.width / 2)) / 100
            const cy = (h * (L.player.top + L.player.height / 2)) / 100
            return { w, l: vw / 2 - cx, t: vh / 2 - rr.top - cy, fill }
        }
        const housingH = (L.tvH / 100) * (1116 / 1182) // housing height as a share of the stage height
        const housingW = (L.tv.width / 100) * (1251 / 1330)
        let w = Math.min((0.9 * vh) / (housingH * ar), (0.94 * vw) / housingW)
        if (w * ph < MIN_PLAYER_PX) w = Math.max(w, Math.min(MIN_PLAYER_PX / ph, (0.98 * vw) / pw, (0.9 * vh) / ph))
        const h = w * ar
        const cx = (w * (L.tv.left + L.tv.width * (654.5 / 1330))) / 100
        // keep the whole TV in view when it fits, else centre the picture and the buttons under it
        const cy = (h * (L.tv.top + L.tvH * ((h * housingH <= 0.94 * vh ? 585 : 600) / 1182))) / 100
        return { w, l: vw / 2 - cx, t: vh / 2 - rr.top - cy, fill }
    }
    // FLIP: lay the stage out at its new size at once (so the player is full size immediately), then animate the look
    const setZoom = (mode: false | "tv" | "fill") => {
        const el = stageRef.current
        const root = rootRef.current
        // while zoomed the stage is taken out of the flow; keep the landing as tall as it was so the page doesn't jump
        if (root) root.style.minHeight = mode ? `${root.getBoundingClientRect().height}px` : ""
        const apply = () => flushSync(() => setZoomState(mode ? zoomBox(mode === "fill") : null))
        if (!el || prefersReducedMotion()) return apply()
        const a = el.getBoundingClientRect()
        apply()
        const b = el.getBoundingClientRect()
        el.style.transition = "none"
        el.style.transformOrigin = "0 0"
        el.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`
        el.getBoundingClientRect()
        el.style.transition = "transform .65s cubic-bezier(.2,.8,.2,1)"
        el.style.transform = ""
    }
    React.useEffect(() => {
        if (!zoom) return
        const onResize = () => zoomRef.current && setZoomState(zoomBox(zoomRef.current.fill))
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && tvApi.current?.leaveZoom()
        window.addEventListener("resize", onResize)
        window.addEventListener("keydown", onKey)
        return () => {
            window.removeEventListener("resize", onResize)
            window.removeEventListener("keydown", onKey)
        }
    }, [!!zoom])
    // switching layouts (turning a phone or tablet) while zoomed: re-place the zoom for the new layout
    React.useEffect(() => {
        if (zoom) setZoomState(zoomBox(zoom.fill))
    }, [L])

    // ---- tapes in the air (phase 3): the picked tape flies to the TV and pushes into the slot; an ejected one pops out
    // and flies back onto the stack. Drawn as a loose copy of the spine art on top of everything, then removed.
    const rel = (r: DOMRect): R => {
        const s = stageRef.current!.getBoundingClientRect()
        return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }
    }
    const slotRect = (): R | null => {
        const tv = stageRef.current?.querySelector(".gs-tv")
        if (!tv) return null
        const t = rel(tv.getBoundingClientRect())
        const [l, tp, r, b] = SLOT
        const sw = (t.w * (r - l)) / 1330
        const sh = (t.h * (b - tp)) / 1182
        const w = sw * 0.92 // the tape is a little narrower than the slot
        const h = (w * 84) / 640
        return { x: t.x + (t.w * l) / 1330 + (sw - w) / 2, y: t.y + (t.h * tp) / 1182 + (sh - h) / 2, w, h }
    }
    const flapPush = () =>
        stageRef.current?.querySelector(".gs-slot")?.animate(
            [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }],
            { duration: 700, easing: "ease-out" }
        )
    const flying = (id: string, at: R) => {
        const img = document.createElement("img")
        img.src = g(`tapes/${id}-spine.webp`)
        img.alt = ""
        img.className = "gs-flight"
        Object.assign(img.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` })
        stageRef.current!.appendChild(img)
        return img
    }
    // transform that puts an element drawn at `to` over `from`
    const over = (from: R, to: R, extra = "") => `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w}) ${extra}`
    // the top of the flight: halfway across, lifted, a little tilted
    const arc = (a: R, b: R, drawnAt: R, tilt: number) =>
        over({ x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - drawnAt.h * 2.2, w: (a.w + b.w) / 2, h: 0 }, drawnAt, `rotate(${tilt}deg)`)
    const flyIn = async (id: string, from: R) => {
        const to = slotRect()
        if (!to) return
        const img = flying(id, to)
        img.style.transformOrigin = "0 0"
        await img.animate([{ transform: over(from, to) }, { transform: arc(from, to, to, -5), offset: 0.5 }, { transform: "translateY(-30%)" }], {
            duration: 620,
            easing: "cubic-bezier(.35,.05,.25,1)",
        }).finished
        sfx.play("insert")
        flapPush()
        img.style.transformOrigin = "50% 50%"
        await img.animate(
            [
                { transform: "translateY(-30%)", filter: "brightness(1)", opacity: 1 },
                { transform: "translateY(0) scale(.9, .82)", filter: "brightness(.55)", opacity: 1, offset: 0.45 },
                { transform: "translateY(4%) scale(.78, .55)", filter: "brightness(.2)", opacity: 0 },
            ],
            { duration: 380, easing: "ease-in", fill: "forwards" }
        ).finished
        img.remove()
    }
    const flyOut = async (id: string, to: R) => {
        const from = slotRect()
        if (!from) return
        const img = flying(id, from)
        img.style.transformOrigin = "50% 50%"
        flapPush()
        await img.animate(
            [
                { transform: "translateY(4%) scale(.78, .55)", filter: "brightness(.2)", opacity: 0 },
                { transform: "translateY(-30%) scale(1)", filter: "brightness(1)", opacity: 1 },
            ],
            { duration: 300, easing: "cubic-bezier(.2,1.4,.4,1)", delay: 120, fill: "backwards" }
        ).finished
        img.style.transformOrigin = "0 0"
        const start = { ...from, y: from.y - from.h * 0.3 }
        await img.animate([{ transform: over(start, from) }, { transform: arc(start, to, from, 5), offset: 0.5 }, { transform: over(to, from) }], {
            duration: 600,
            easing: "cubic-bezier(.35,.05,.25,1)",
            fill: "forwards",
        }).finished
        img.remove()
    }
    // the returning tape is in the stack but hidden; once laid out, fly it there from the slot
    React.useLayoutEffect(() => {
        if (!returning) return
        const el = stageRef.current?.querySelector(`[data-tape="${returning}"] .gs-spine-btn img`)
        if (!el) return setReturning(null)
        moving.current++
        flyOut(returning, rel(el.getBoundingClientRect()))
            .catch(() => {})
            .then(() => {
                moving.current--
                setReturning(null)
            })
    }, [returning])

    const eject = () => {
        // the TV already paused and played the eject sound
        const id = loadedId
        if (!id) return
        // measure the flight on the normal-size scene: leave a zoom at once, without the zoom-out animation
        if (zoomRef.current) {
            if (rootRef.current) rootRef.current.style.minHeight = ""
            flushSync(() => setZoomState(null))
        }
        if (prefersReducedMotion()) return setLoadedId(null)
        setReturning(id)
        setLoadedId(null)
    }
    const pickTape = async (id: string, imgEl: Element | null) => {
        if (tvBusy.current || moving.current > 0 || id === loadedId) return
        onTrack?.("tape_select", { tape: id })
        if (prefersReducedMotion() || !imgEl || !stageRef.current) {
            sfx.play("insert")
            sfx.play("static", 0.25) // as the picture flips to the new tape
            return setLoadedId(id)
        }
        const from = rel(imgEl.getBoundingClientRect())
        moving.current++
        // a tape already in the TV comes out first
        if (loadedId) {
            sfx.play("eject")
            setReturning(loadedId)
            setLoadedId(null)
        }
        setIncoming(id)
        await wait(loadedId ? 260 : 0)
        await flyIn(id, from).catch(() => {})
        sfx.play("static", 0.05)
        setIncoming(null)
        setLoadedId(id)
        moving.current--
    }
    // pressing Play with no tape: the callout and the stack give a little shake
    const [nudge, setNudge] = React.useState(0)

    const nbTilt = usePointerTilt<HTMLButtonElement>()
    const nbRef = nbTilt.ref
    const openLesson = () => {
        sfx.play("pin")
        onLesson(nbRef.current?.getBoundingClientRect() || null)
    }
    const showPick = !loadedId && !incoming && !zoom

    return (
        <div ref={rootRef} className={`gs-root gs-${L.name}${zoom ? " gs-zoomed" : ""}`}>
            <style>{CSS}</style>
            {zoom && (
                <button className="gs-zoom-back" onClick={() => tvApi.current?.leaveZoom()}>
                    {zoom.fill ? "✕ Close" : "← Back"}
                </button>
            )}
            <div
                ref={stageRef}
                className={`gs-stage${zoom?.fill ? " gs-filled" : ""}`}
                style={{
                    aspectRatio: `${L.w} / ${L.h}`,
                    ["--ar" as any]: (L.w / L.h) * L.fit,
                    ["--starW" as any]: `${L.starW}%`,
                    ["--pinW" as any]: `${L.pinW}%`,
                    ...(zoom ? { position: "absolute", width: zoom.w, left: zoom.l, top: zoom.t } : {}),
                }}
            >
                {/* hanging stars (the sky and its distant clouds are the page video) */}
                {L.stars.map((s, i) => (
                    <span key={i} className="gs-star" style={{ left: `${s.x}%`, top: `${s.y}%`, ["--s" as any]: s.s }}>
                        <img src={g("env/star.webp")} alt="" />
                    </span>
                ))}

                <div className="gs-logo" style={pct(L.logo)}>
                    {logo}
                </div>

                {/* clouds, behind the objects */}
                {L.clouds.map((c, i) => (
                    <img key={`${L.name}${i}`} className={`gs-cloud${c.shadow ? " gs-cloud-shadow" : ""}`} src={g(`env/${c.src}.webp`)} alt="" style={pct(c)} />
                ))}

                {/* GENESIS television */}
                <GenesisTV
                    g={g}
                    tape={loaded}
                    onEject={eject}
                    onNeedTape={() => setNudge((n) => n + 1)}
                    onBusy={(b) => (tvBusy.current = b)}
                    onTrack={onTrack}
                    zoom={zoom ? (zoom.fill ? "fill" : "tv") : false}
                    onZoom={setZoom}
                    apiRef={tvApi}
                    L={L}
                />

                {/* Tenny with controller stands in front of the TV and starts the game */}
                <button className="gs-tenny" style={pct(L.tenny)} onClick={onHop} aria-label="Play Hop to It, Tenny!">
                    <video autoPlay muted loop playsInline poster={`${tennyClips}/controller-first.webp`} aria-hidden="true">
                        <source src={`${tennyClips}/controller.mov`} type='video/quicktime; codecs="hvc1"' />
                        <source src={`${tennyClips}/controller.webm`} type="video/webm" />
                    </video>
                    {/* glowing pulse on the controller's orange play button (clip x 106, y 305) */}
                    <i className="gs-tenny-pulse" aria-hidden="true" />
                </button>

                {/* notebook: opens the lesson */}
                <button {...nbTilt} className="gs-notebook" style={pct(L.notebook)} onClick={openLesson} aria-label="Open the lesson notebook">
                    <span className="gs-notebook-body">
                        <img src={notebookSrc} alt="" />
                        <i className="gs-notebook-glare" style={{ WebkitMaskImage: `url(${notebookSrc})`, maskImage: `url(${notebookSrc})` }} aria-hidden="true" />
                    </span>
                </button>

                {/* the same clouds again in front, lower part only */}
                {L.clouds.map((c, i) =>
                    c.front === false ? null : <img key={`${L.name}${i}`} className="gs-cloud gs-cloud-front" src={g(`env/${c.src}.webp`)} alt="" style={{ ...pct(c), ...cloudMask(c) }} />
                )}

                {/* the tapes not in the TV, top to bottom, built up from the base; pick one to load it */}
                <ul
                    key={`stack${nudge}`}
                    className={`gs-stack${nudge ? " gs-nudge" : ""}`}
                    style={{ left: `${L.stack.left}%`, width: `${L.stack.width}%`, bottom: `${100 - L.stack.base}%` }}
                    aria-label="Tapes"
                >
                    {stack.map((t, i) => (
                        <li
                            key={t.id}
                            data-tape={t.id}
                            className="gs-spine"
                            style={{ transform: `translateX(${STAGGER[i]?.x ?? 0}%) rotate(${STAGGER[i]?.r ?? 0}deg)`, visibility: t.id === returning ? "hidden" : undefined }}
                        >
                            {i === 0 && <img className="gs-stack-top" src={g("tapes/stack-top.webp")} alt="" />}
                            <button className="gs-spine-btn" onClick={(e) => pickTape(t.id, e.currentTarget.querySelector("img"))} aria-label={`Play ${t.title}`}>
                                <img src={g(`tapes/${t.id}-spine.webp`)} alt="" />
                            </button>
                        </li>
                    ))}
                </ul>

                {/* no tape in the TV: point at the stack */}
                {showPick && (
                    <div
                        key={`pick${nudge}`}
                        className={`gs-pick gs-pick-${L.pick.arrow}${nudge ? " gs-nudge" : ""}`}
                        style={{ left: `${L.pick.x}%`, top: `${L.pick.y}%`, ["--fs" as any]: L.pick.size }}
                        role="status"
                    >
                        <span className="gs-pick-bubble">Pick a tape!</span>
                        <svg className="gs-pick-arrow" viewBox="0 0 64 44" aria-hidden="true">
                            <path d="M5 12 C 20 2, 40 4, 52 26" />
                            <path d="M38 25 L 53 28 L 56 13" />
                        </svg>
                    </div>
                )}

                {/* navigation pins */}
                <ReflectivePin {...L.pins.hop} src={g("pins/hop.webp")} sky={skyImg} label="Hop with Tenny!" onClick={() => (sfx.play("pin"), onHop())} />
                <ReflectivePin {...L.pins.lesson} src={g("pins/lesson.webp")} sky={skyImg} label="Lesson Plan" onClick={openLesson} />
            </div>
        </div>
    )
}

// ---------------------------------------------------------------- sound effects
// CC0 VHS/CRT sounds (genesis/sfx/SOUNDS.md). Files are fetched and decoded quietly after the page loads
// (decoding doesn't need a gesture); the AudioContext itself is only created by a click or key press, so nothing
// ever plays on its own. On iPhone/iPad, Web Audio follows the silent switch.
const SFX_LEVEL: Record<string, number> = {
    "button-1": 0.32,
    "button-2": 0.32,
    "button-3": 0.32,
    power: 0.42,
    "crt-off": 0.26,
    static: 0.12,
    insert: 0.5,
    eject: 0.45,
    pin: 0.28,
}
const SFX_LONG = new Set(["insert", "eject"]) // these use AAC; short clicks use WAV (no encoder delay)
class Sfx {
    base = ""
    ctx: AudioContext | null = null
    out: GainNode | null = null
    bufs = new Map<string, AudioBuffer>()
    loading: Promise<void> | null = null
    turn = 0
    preload() {
        if (this.loading || !this.base || typeof window === "undefined") return
        const Offline = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext
        if (!Offline) return
        const dec = new Offline(1, 1, 32000)
        this.loading = Promise.all(
            Object.keys(SFX_LEVEL).map(async (n) => {
                for (const ext of SFX_LONG.has(n) ? ["m4a", "wav"] : ["wav"]) {
                    try {
                        const r = await fetch(`${this.base}${n}.${ext}`)
                        if (!r.ok) continue
                        const ab = await r.arrayBuffer()
                        const buf: AudioBuffer = await new Promise((res, rej) => dec.decodeAudioData(ab, res, rej))
                        this.bufs.set(n, buf)
                        return
                    } catch {}
                }
            })
        ).then(() => {})
    }
    // call from inside a click/key handler: creates or resumes the audio context
    private ready() {
        if (!this.ctx) {
            const AC = (window as any).AudioContext || (window as any).webkitAudioContext
            if (!AC) return null
            try {
                const session = (navigator as any).audioSession
                if (session) session.type = "ambient" // mix with other audio, respect the silent switch
            } catch {}
            this.ctx = new AC()
            this.out = this.ctx!.createGain()
            this.out.gain.value = 0.9
            this.out.connect(this.ctx!.destination)
        }
        if (this.ctx!.state === "suspended") this.ctx!.resume().catch(() => {})
        this.preload()
        return this.ctx
    }
    // name "button" rotates through the three real button takes; delay is in seconds
    play(name: string, delay = 0) {
        if (name === "button") name = `button-${(this.turn++ % 3) + 1}`
        const ctx = this.ready()
        const buf = this.bufs.get(name)
        if (!ctx || !buf || !this.out) return // not loaded yet: skip rather than play late and out of sync
        const src = ctx.createBufferSource()
        src.buffer = buf
        const g = ctx.createGain()
        g.gain.value = SFX_LEVEL[name] ?? 0.3
        src.connect(g)
        g.connect(this.out)
        src.start(ctx.currentTime + Math.max(0, delay))
    }
}
const sfx = new Sfx()

// ---------------------------------------------------------------- GENESIS TV
// One YouTube player for the whole page, behind the TV's glass. Power, the loaded tape, playback and
// transitions are tracked separately. The player is created on load but stays hidden behind our own
// thumbnail until someone presses play; nothing autoplays.
type TVScreen = "off" | "static" | "idle" | "cued" | "video" | "error"
type Osd = { kind: "vol"; value: number; key: number } | { kind: "msg"; value: string; key: number }

let ytPromise: Promise<any> | null = null
function loadYouTubeApi(): Promise<any> {
    const w = window as any
    if (w.YT?.Player) return Promise.resolve(w.YT)
    if (ytPromise) return ytPromise
    ytPromise = new Promise((resolve, reject) => {
        const prev = w.onYouTubeIframeAPIReady
        w.onYouTubeIframeAPIReady = () => {
            prev?.()
            resolve(w.YT)
        }
        const sc = document.createElement("script")
        sc.src = "https://www.youtube.com/iframe_api"
        sc.async = true
        sc.onerror = () => {
            ytPromise = null
            reject(new Error("YouTube API failed to load"))
        }
        document.head.appendChild(sc)
        setTimeout(() => !w.YT?.Player && reject(new Error("YouTube API timed out")), 15000)
    })
    return ytPromise
}
const isIOS = () =>
    typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))
const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// percent box for a control, inside the TV
const ctl = ([l, t, r, b]: readonly number[]): React.CSSProperties => ({
    left: `${(l / 1330) * 100}%`,
    top: `${(t / 1182) * 100}%`,
    width: `${((r - l) / 1330) * 100}%`,
    height: `${((b - t) / 1182) * 100}%`,
})
// the same pixels of the TV art, so a pressed button can move without redrawing it
const ctlArt = (src: string, [l, t, r, b]: readonly number[]): React.CSSProperties => ({
    backgroundImage: `url(${src})`,
    backgroundSize: `${(1330 / (r - l)) * 100}% ${(1182 / (b - t)) * 100}%`,
    backgroundPosition: `${(l / (1330 - (r - l))) * 100}% ${(t / (1182 - (b - t))) * 100}%`,
})

type TVProps = {
    g: (p: string) => string
    tape: Tape | null
    onEject: () => void
    onBusy: (b: boolean) => void
    onTrack?: Props["onTrack"]
    onNeedTape: () => void
    zoom: false | "tv" | "fill"
    onZoom: (mode: false | "tv" | "fill") => void
    L: Layout
    apiRef: React.MutableRefObject<{ leaveZoom: () => void } | null>
}
function GenesisTV({ g, tape, onEject, onNeedTape, onBusy, onTrack, zoom, onZoom, apiRef, L }: TVProps) {
    const [power, setPowerState] = React.useState(true)
    const [screen, setScreenState] = React.useState<TVScreen>(tape ? "cued" : "idle")
    const [playing, setPlaying] = React.useState(false)
    const [osd, setOsd] = React.useState<Osd | null>(null)
    const [apiFailed, setApiFailed] = React.useState(false)
    const zoomedRef = React.useRef(zoom)
    zoomedRef.current = zoom
    const unzoom = () => zoomedRef.current && onZoom(false)
    const apiFailedRef = React.useRef(false)

    const powerRef = React.useRef(power)
    const screenRef = React.useRef(screen)
    const playingRef = React.useRef(false)
    const tapeRef = React.useRef(tape)
    tapeRef.current = tape
    const busyRef = React.useRef(false)
    const playerRef = React.useRef<any>(null)
    const readyRef = React.useRef(false)
    const pendingPlay = React.useRef(false)
    const resumeOnPower = React.useRef(false)
    const volRef = React.useRef(100)
    const hostRef = React.useRef<HTMLDivElement>(null)
    const playerBoxRef = React.useRef<HTMLDivElement>(null)
    const tooSmall = React.useRef(false)
    const osdTimer = React.useRef<any>(0)

    const setPower = (p: boolean) => ((powerRef.current = p), setPowerState(p))
    const show = (sc: TVScreen) => ((screenRef.current = sc), setScreenState(sc))
    const setBusy = (b: boolean) => ((busyRef.current = b), onBusy(b))
    const flash = async (ms: number) => {
        show("static")
        await wait(prefersReducedMotion() ? 120 : ms)
    }
    const say = (o: Omit<Osd, "key">) => {
        clearTimeout(osdTimer.current)
        setOsd({ ...(o as any), key: Date.now() })
        osdTimer.current = setTimeout(() => setOsd(null), 1600)
    }
    // the player must be visible before it plays (YouTube rule), so commit the reveal synchronously
    const reveal = () => {
        screenRef.current = "video"
        flushSync(() => setScreenState("video"))
    }

    // create the one player once the scene is up and the browser is idle (pressing play earlier just waits for it)
    React.useEffect(() => {
        let dead = false
        const w = window as any
        const whenIdle = new Promise<void>((res) => (w.requestIdleCallback ? w.requestIdleCallback(() => res(), { timeout: 2500 }) : setTimeout(res, 800)))
        whenIdle
            .then(() => (dead ? Promise.reject(new Error("unmounted")) : loadYouTubeApi()))
            .then((YT) => {
                if (dead || !hostRef.current) return
                const el = document.createElement("div")
                hostRef.current.appendChild(el)
                playerRef.current = new YT.Player(el, {
                    width: "100%",
                    height: "100%",
                    videoId: tapeRef.current?.youtubeId,
                    playerVars: { rel: 0, playsinline: 1, controls: 1, origin: window.location.origin },
                    events: {
                        onReady: (e: any) => {
                            readyRef.current = true
                            volRef.current = e.target.getVolume?.() ?? 100
                            if (pendingPlay.current) {
                                pendingPlay.current = false
                                e.target.playVideo()
                            }
                        },
                        onStateChange: (e: any) => {
                            if (e.data === 1) {
                                playingRef.current = true
                                setPlaying(true)
                                if (screenRef.current !== "video") reveal()
                                onTrack?.("video_play", { tape: tapeRef.current?.id }, true)
                            } else if (e.data === 2) {
                                playingRef.current = false
                                setPlaying(false)
                            } else if (e.data === 0) {
                                playingRef.current = false
                                setPlaying(false)
                                unzoom()
                                show("cued")
                            }
                        },
                        onError: () => {
                            playingRef.current = false
                            setPlaying(false)
                            unzoom()
                            show("error")
                        },
                    },
                })
            })
            .catch(() => {
                if (dead) return
                apiFailedRef.current = true
                setApiFailed(true)
            })
        return () => {
            dead = true
            try {
                playerRef.current?.destroy?.()
            } catch {}
            playerRef.current = null
            readyRef.current = false
        }
    }, [])

    // is the in-TV player big enough for YouTube's 200px minimum? if not, playing zooms in on the TV
    React.useEffect(() => {
        const el = playerBoxRef.current?.parentElement?.querySelector(".gs-screen") as HTMLElement | null
        if (!el || typeof ResizeObserver === "undefined") return
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect()
            tooSmall.current = r.height * (493 / 575) < MIN_PLAYER_PX || r.width * (851 / 967) < MIN_PLAYER_PX
        })
        ro.observe(el)
        return () => ro.disconnect()
    }, [])

    // a different tape went in (or the tape came out)
    const firstTape = React.useRef(true)
    React.useEffect(() => {
        if (firstTape.current) {
            firstTape.current = false
            return
        }
        let cancelled = false
        ;(async () => {
            setBusy(true)
            const p = playerRef.current
            playingRef.current = false
            setPlaying(false)
            // zoom out just after this update (the zoom re-lays out the stage synchronously, which React can't do mid-update)
            if (zoomedRef.current) queueMicrotask(() => onZoom(false))
            try {
                if (!tape) p?.stopVideo?.()
                else p?.cueVideoById?.(tape.youtubeId)
            } catch {}
            // putting a tape in turns the TV on (like a real combo set); taking one out while it's off leaves it off
            if (tape && !powerRef.current) {
                resumeOnPower.current = false
                setPower(true)
                onTrack?.("tv_power", { on: true, by: "tape" })
            }
            if (powerRef.current) {
                await flash(tape ? 320 : 220)
                if (!cancelled) show(tape ? "cued" : "idle")
            }
            setBusy(false)
        })()
        return () => {
            cancelled = true
        }
    }, [tape?.id])

    // ---- the seven controls
    const press = {
        power: async () => {
            if (busyRef.current) return
            const p = playerRef.current
            setBusy(true)
            if (powerRef.current) {
                sfx.play("crt-off", 0.2) // as the picture collapses, right after the static
                resumeOnPower.current = playingRef.current
                try {
                    p?.pauseVideo?.()
                } catch {}
                unzoom()
                await flash(220)
                setPower(false)
                show("off")
                onTrack?.("tv_power", { on: false })
            } else {
                sfx.play("static", 0.04)
                setPower(true)
                await flash(380)
                const wasPlaying = resumeOnPower.current
                resumeOnPower.current = false
                const t = (() => {
                    try {
                        return p?.getCurrentTime?.() || 0
                    } catch {
                        return 0
                    }
                })()
                if (!tapeRef.current) show("idle")
                else if (wasPlaying) {
                    if (tooSmall.current && !zoomedRef.current) onZoom("tv")
                    reveal()
                    p?.playVideo?.()
                } else show(t > 0.5 ? "video" : "cued")
                onTrack?.("tv_power", { on: true })
            }
            setBusy(false)
        },
        play: () => {
            if (busyRef.current) return
            if (!powerRef.current) return say({ kind: "msg", value: "Turn me on first!" })
            if (!tapeRef.current) return onNeedTape(), say({ kind: "msg", value: "Pick a tape!" })
            if (screenRef.current === "error") return say({ kind: "msg", value: "Try another tape" })
            if (apiFailedRef.current) return show("error")
            if (tooSmall.current && !zoomedRef.current) onZoom("tv")
            reveal()
            if (!readyRef.current) {
                pendingPlay.current = true
                return
            }
            playerRef.current?.playVideo?.()
        },
        pause: () => {
            if (!powerRef.current || busyRef.current) return
            try {
                playerRef.current?.pauseVideo?.()
            } catch {}
        },
        volDown: () => press.vol(-10),
        volUp: () => press.vol(10),
        vol: (d: number) => {
            if (!powerRef.current) return
            const p = playerRef.current
            if (!p || !readyRef.current) return
            // iPhone/iPad don't let a web page set the volume (only the side buttons can), but muting works:
            // down mutes, up brings the sound back
            if (isIOS()) {
                try {
                    if (d < 0) p.mute()
                    else p.unMute()
                } catch {}
                return say(d < 0 ? { kind: "msg", value: "MUTE" } : { kind: "vol", value: 100 })
            }
            const v = Math.max(0, Math.min(100, volRef.current + d))
            volRef.current = v
            try {
                p.setVolume(v)
                if (v > 0 && p.isMuted?.()) p.unMute()
            } catch {}
            say({ kind: "vol", value: v })
        },
        eject: () => {
            if (busyRef.current || !tapeRef.current) return
            sfx.play("eject", 0.05)
            try {
                playerRef.current?.pauseVideo?.()
            } catch {}
            onTrack?.("tape_eject", { tape: tapeRef.current.id })
            onEject()
        },
        fullscreen: () => {
            if (!powerRef.current) return say({ kind: "msg", value: "Turn me on first!" })
            if (!tapeRef.current) return onNeedTape(), say({ kind: "msg", value: "Pick a tape!" })
            if (screenRef.current === "error" || apiFailedRef.current) return
            const f: any = playerRef.current?.getIframe?.()
            const d: any = document
            // real full screen where the browser allows it on an iframe (computers, Android, iPad);
            // iPhone doesn't, so there the player fills the window instead (the page turns black around it)
            const fill = () => {
                if (zoomedRef.current !== "fill") onZoom("fill")
                reveal()
                if (!readyRef.current) pendingPlay.current = true
                else playerRef.current?.playVideo?.()
            }
            if (f && d.fullscreenEnabled && f.requestFullscreen) {
                if (screenRef.current !== "video") press.play()
                f.requestFullscreen().catch(fill)
            } else if (f && d.webkitFullscreenEnabled && f.webkitRequestFullscreen) {
                if (screenRef.current !== "video") press.play()
                f.webkitRequestFullscreen()
            } else fill()
        },
    }

    // leaving the zoom: pause and show the tape's thumbnail again (the player keeps its place)
    apiRef.current = {
        leaveZoom: () => {
            // leaving the filled window: keep playing, back in the TV (zoomed on the TV if it's too small there)
            if (zoomedRef.current === "fill") return onZoom(tooSmall.current && screenRef.current === "video" ? "tv" : false)
            try {
                playerRef.current?.pauseVideo?.()
            } catch {}
            if (screenRef.current === "video") show("cued")
            unzoom()
        },
    }

    const tvSrc = g("tv/genesis-tv.webp")
    const latched = { play: power && playing, pause: power && !playing && screen === "video" }
    const btn = (key: keyof typeof CONTROLS, label: string) => (
        <button
            key={key}
            className={`gs-ctl gs-ctl-${key}${(latched as any)[key] ? " is-latched" : ""}`}
            style={{ ...ctl(CONTROLS[key]), ...ctlArt(tvSrc, CONTROLS[key]) }}
            onClick={() => {
                sfx.play(key === "power" ? "power" : "button")
                ;(press as any)[key]()
            }}
            aria-label={label}
            aria-pressed={key === "play" || key === "pause" ? !!(latched as any)[key] : undefined}
        />
    )
    const tapeTitle = tape?.title

    return (
        <>
            <div className="gs-tv" style={pct(L.tv)}>
                <div className={`gs-screen ss-video gs-screen-${screen}`} style={{ left: `${TV_SCREEN.left}%`, top: `${TV_SCREEN.top}%`, width: `${TV_SCREEN.width}%`, height: `${TV_SCREEN.height}%` }}>
                    {screen === "cued" && tape && (
                        <button className="gs-facade" onClick={press.play} aria-label={`Play ${tape.title}`}>
                            <img className="gs-thumb" src={g(`thumbs/${tape.id}.webp`)} alt="" />
                            <span className="gs-play-glyph" aria-hidden="true" />
                        </button>
                    )}
                    {screen === "error" && tape && (
                        <div className="gs-idle gs-err">
                            <b>TAPE STUCK!</b>
                            <span>
                                try another tape, or{" "}
                                <a href={`https://www.youtube.com/watch?v=${tape.youtubeId}`} target="_blank" rel="noopener">
                                    watch on YouTube
                                </a>
                            </span>
                        </div>
                    )}
                    <StaticNoise active={screen === "static"} />
                    {screen !== "video" && <i className="gs-glass" aria-hidden="true" />}
                </div>
                <img className="gs-tv-body" src={tvSrc} alt={tapeTitle ? `GENESIS television with ${tapeTitle} loaded` : "GENESIS television, no tape loaded"} />
                {!power && <i className="gs-led-off" style={ctl(LED)} aria-hidden="true" />}
                {/* the slot's flap pushing in as a tape goes in or comes out */}
                <i className="gs-slot" style={ctl(SLOT)} aria-hidden="true" />
                {btn("power", power ? "Turn the TV off" : "Turn the TV on")}
                {btn("volDown", "Volume down")}
                {btn("volUp", "Volume up")}
                {btn("play", "Play")}
                {btn("pause", "Pause")}
                {btn("eject", "Eject tape")}
                {btn("fullscreen", "Full screen")}
                {osd && (
                    <div className="gs-osd" key={osd.key} role="status">
                        {osd.kind === "vol" ? (
                            <>
                                <span>VOL</span>
                                <span className="gs-osd-bars" aria-label={`Volume ${osd.value}`}>
                                    {Array.from({ length: 10 }, (_, i) => (
                                        <i key={i} className={i < Math.round(osd.value / 10) ? "on" : ""} />
                                    ))}
                                </span>
                            </>
                        ) : (
                            <span>{osd.value}</span>
                        )}
                    </div>
                )}
            </div>

            {/* the player itself: never covered by anything, and only shown while a tape is actually on screen */}
            <div
                ref={playerBoxRef}
                className="gs-player"
                style={{ ...pct(L.player), visibility: power && screen === "video" && !apiFailed ? "visible" : "hidden" }}
            >
                <div ref={hostRef} className="gs-player-host" />
            </div>
        </>
    )
}

// gentle analog static for a few hundred ms (low contrast, ~30fps)
function StaticNoise({ active }: { active: boolean }) {
    const ref = React.useRef<HTMLCanvasElement>(null)
    React.useEffect(() => {
        const c = ref.current
        if (!active || !c || prefersReducedMotion()) return
        const ctx = c.getContext("2d")
        if (!ctx) return
        c.width = 160
        c.height = 96
        const img = ctx.createImageData(c.width, c.height)
        let raf = 0
        let last = 0
        const tick = (t: number) => {
            if (t - last > 33) {
                last = t
                const d = img.data
                for (let i = 0; i < d.length; i += 4) {
                    const v = (100 + Math.random() * 80) | 0
                    d[i] = d[i + 1] = d[i + 2] = v
                    d[i + 3] = 255
                }
                ctx.putImageData(img, 0, 0)
            }
            raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [active])
    return <canvas ref={ref} className={`gs-static${active ? " on" : ""}`} aria-hidden="true" />
}

// ---------------------------------------------------------------- reflective pins
// Inspired by React Bits' Reflective Card (written fresh, no WebGL, no camera): the enamel pin tilts toward
// the pointer, a faint reflection of the sky slides across it, and a glare spot follows the pointer.
// --px / --py follow the pointer from -1 to 1 across an element (and spring back to 0 when it leaves)
function usePointerTilt<T extends HTMLElement>() {
    const ref = React.useRef<T>(null)
    const raf = React.useRef(0)
    const onPointerMove = (e: React.PointerEvent) => {
        const el = ref.current
        if (!el) return
        const b = el.getBoundingClientRect()
        const px = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width) * 2 - 1))
        const py = Math.max(-1, Math.min(1, ((e.clientY - b.top) / b.height) * 2 - 1))
        cancelAnimationFrame(raf.current)
        raf.current = requestAnimationFrame(() => {
            el.style.setProperty("--px", px.toFixed(3))
            el.style.setProperty("--py", py.toFixed(3))
        })
    }
    const onPointerLeave = () => {
        cancelAnimationFrame(raf.current)
        ref.current?.style.setProperty("--px", "0")
        ref.current?.style.setProperty("--py", "0")
    }
    React.useEffect(() => () => cancelAnimationFrame(raf.current), [])
    return { ref, onPointerMove, onPointerLeave, onPointerCancel: onPointerLeave }
}

function ReflectivePin({ x, y, src, sky, label, onClick }: { x: number; y: number; src: string; sky: string; label: string; onClick?: () => void }) {
    const tilt = usePointerTilt<HTMLButtonElement>()
    return (
        <button {...tilt} className="gs-pin" style={{ left: `${x}%`, top: `${y}%` }} onClick={onClick} aria-label={label}>
            <span className="gs-pin-body">
                <img src={src} alt="" />
                <i className="gs-pin-sky" style={{ backgroundImage: `url(${sky})` }} aria-hidden="true" />
                <i className="gs-pin-glare" aria-hidden="true" />
            </span>
        </button>
    )
}

const CSS = `
.gs-root{position:relative;z-index:1;width:100%;min-height:100vh;min-height:100svh;overflow:hidden;display:grid;place-items:center}
.gs-stage{position:relative;container-type:inline-size;width:min(100vw,calc(100vh * var(--ar)));width:min(100vw,calc(100svh * var(--ar)))}
.gs-stage img{display:block;-webkit-user-drag:none;user-select:none}
.gs-stage button{position:absolute;border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;cursor:pointer}
.gs-stage button:focus{outline:none}
.gs-stage button:focus-visible{outline:3px solid #FFE14A;outline-offset:4px;border-radius:14px}

.gs-star{position:absolute;width:calc(var(--starW) * var(--s));transform:translate(-50%,-90.7%);pointer-events:none}
.gs-star img{width:100%}
/* the rope keeps going up past the top of the stage on tall screens */
.gs-star::before{content:"";position:absolute;left:50%;bottom:99%;width:2px;height:100vh;transform:translateX(-50%);background:#ecd3bf}

.gs-logo{position:absolute;transform:translateX(-50%);--logoW:100%;display:flex;justify-content:center}

.gs-cloud{position:absolute;pointer-events:none;object-fit:fill}
/* only clouds away from the bottom edge get a soft shadow: at the bottom edge of the landing a shadow would be cut off in a line */
.gs-cloud.gs-cloud-shadow:not(.gs-cloud-front){filter:drop-shadow(0 18px 26px rgba(30,60,110,.16))}

.gs-tv{position:absolute;aspect-ratio:1330/1182;filter:drop-shadow(0 14px 22px rgba(10,40,90,.25))}
.gs-tv-body{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.gs-screen{position:absolute;overflow:hidden;background:#0b0e13;border-radius:4%/6%;transition:background-color .3s}
.gs-screen-off{background:#040507}
.gs-screen-idle{background:#040507}
.gs-screen-error{background:#1a1f2e}
.gs-stage .gs-facade{position:absolute;inset:0;width:100%;height:100%}
.gs-thumb{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.gs-play-glyph{position:absolute;left:50%;top:50%;width:13%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:rgba(220,30,40,.92);box-shadow:0 4px 14px rgba(0,0,0,.35);transition:transform .2s}
.gs-play-glyph::after{content:"";position:absolute;left:54%;top:50%;width:38%;height:44%;transform:translate(-50%,-50%);background:#fff;clip-path:polygon(0 0,100% 50%,0 100%)}
.gs-facade:hover .gs-play-glyph{transform:translate(-50%,-50%) scale(1.1)}
.gs-glass{position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 90% at 50% 45%,rgba(255,255,255,0) 60%,rgba(0,0,0,.28) 100%),linear-gradient(160deg,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 35%)}
.gs-idle{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6em;text-align:center;padding:0 12%;color:#fff;
 font:700 clamp(10px,1.5vw,22px)/1.2 "Courier New",ui-monospace,monospace;letter-spacing:.08em;text-shadow:0 0 6px rgba(255,255,255,.55)}
.gs-idle b{font-size:1.6em}
.gs-idle span{font-size:.75em;opacity:.85;letter-spacing:.04em}
.gs-idle a{color:#ffe14a}
.gs-static{position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;image-rendering:pixelated;transition:opacity .12s}
.gs-static.on{opacity:.9}
.gs-screen-static{background:#808080}

/* physical controls: the button is the same TV art, so pressing can push it in without redrawing it */
.gs-stage .gs-ctl{position:absolute;border-radius:22%/30%;background-repeat:no-repeat;transition:transform .08s,filter .08s,box-shadow .08s}
.gs-stage .gs-ctl-power,.gs-stage .gs-ctl-volDown,.gs-stage .gs-ctl-volUp{border-radius:50%}
.gs-stage .gs-ctl:hover{filter:brightness(1.05)}
.gs-stage .gs-ctl:active,.gs-stage .gs-ctl.is-latched{transform:translateY(3%) scale(.95);filter:brightness(.9);box-shadow:inset 0 2px 5px rgba(0,0,0,.35)}
.gs-stage .gs-ctl:focus-visible{outline:3px solid #FFE14A;outline-offset:2px}
.gs-led-off{position:absolute;border-radius:50%;background:radial-gradient(circle at 40% 35%,#55604f,#232a22 70%);pointer-events:none}

/* on-screen display: sits on the bezel below the glass, never over the player */
.gs-osd{position:absolute;left:50%;top:61.2%;transform:translateX(-50%);display:flex;align-items:center;gap:.6em;padding:.25em .8em;border-radius:6px;background:rgba(10,16,12,.85);
 color:#7dff8a;font:700 clamp(9px,1vw,15px)/1 "Courier New",ui-monospace,monospace;letter-spacing:.1em;white-space:nowrap;text-shadow:0 0 6px rgba(125,255,138,.7);pointer-events:none;animation:gsOsd 1.6s ease forwards}
.gs-osd-bars{display:flex;gap:2px}
.gs-osd-bars i{width:.45em;height:.9em;background:rgba(125,255,138,.18)}
.gs-osd-bars i.on{background:#7dff8a;box-shadow:0 0 4px #7dff8a}
@keyframes gsOsd{0%{opacity:0}8%,80%{opacity:1}100%{opacity:0}}

/* the YouTube player: above the TV art but only ever inside the clear part of the glass */
.gs-player{position:absolute;z-index:2;background:#000}
.gs-player-host,.gs-player-host iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}
/* zoomed in on the TV (small screens): the stage is laid out bigger; the root clips it to the window */
.gs-zoom-back{position:fixed;left:clamp(12px,2vw,22px);top:clamp(12px,2vw,22px);z-index:20;padding:10px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.4);
 background:rgba(13,20,36,.55);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#fff;font:700 16px/1 Fredoka,system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.2)}
.gs-zoom-back:focus-visible{outline:3px solid #FFE14A;outline-offset:3px}

.gs-stage .gs-spine-btn{position:relative;display:block;width:100%;transition:transform .2s cubic-bezier(.2,.8,.3,1)}
.gs-stage .gs-spine-btn:hover{transform:translateY(-6%)}

.gs-tenny{overflow:visible}
.gs-tenny video{position:absolute;pointer-events:none;width:151.6%;left:-14.4%;top:-87.4%;height:auto;filter:drop-shadow(0 10px 12px rgba(20,40,80,.25))}

/* the lesson book: tilts toward the pointer and lifts a little on hover (same feel as the pins) */
.gs-notebook{--px:0;--py:0;transform:rotate(8deg);transform-origin:50% 60%;perspective:900px}
.gs-notebook-body{position:relative;display:block;transform:translateY(calc(var(--lift,0) * -3%)) rotateX(calc(var(--py) * -12deg)) rotateY(calc(var(--px) * 14deg)) scale(var(--sc,1));
 transition:transform .55s cubic-bezier(.2,.8,.3,1);transform-style:preserve-3d;will-change:transform}
.gs-notebook:hover,.gs-notebook:focus-visible{--lift:1;--sc:1.03}
.gs-notebook:hover .gs-notebook-body{transition:transform .14s ease-out}
.gs-notebook:active{--sc:.98}
.gs-notebook img{width:100%;filter:drop-shadow(calc(var(--px) * -8px) calc(12px + var(--py) * -6px) 16px rgba(10,25,60,.32))}
/* a soft sheen that slides across the cover as it tilts; masked to the book's shape */
.gs-notebook-glare{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .3s;mix-blend-mode:screen;
 background:radial-gradient(60% 45% at calc(40% + var(--px) * 35%) calc(30% + var(--py) * 35%),rgba(255,255,255,.35),rgba(255,255,255,0) 70%);
 -webkit-mask-size:100% 100%;mask-size:100% 100%}
.gs-notebook:hover .gs-notebook-glare{opacity:1}

.gs-stack{position:absolute;margin:0;padding:0;list-style:none;display:flex;flex-direction:column;filter:drop-shadow(0 10px 14px rgba(10,30,70,.3))}
.gs-stack.gs-nudge .gs-spine{animation:gsWiggle .6s ease-in-out both}
.gs-stack.gs-nudge .gs-spine:nth-child(2n){animation-delay:.06s}
.gs-stack.gs-nudge .gs-spine:nth-child(3n){animation-delay:.12s}
@keyframes gsWiggle{0%,100%{translate:0 0;rotate:0deg}25%{translate:-2% -4%;rotate:-1.5deg}50%{translate:2% 0;rotate:1.5deg}75%{translate:-1% -2%;rotate:-.7deg}}

/* a tape in the air between the stack and the TV */
.gs-flight{position:absolute;z-index:4;pointer-events:none;display:block;filter:drop-shadow(0 8px 10px rgba(10,30,70,.35));will-change:transform}
/* the slot flap: a dark gap that opens while a tape goes in or comes out */
.gs-slot{position:absolute;border-radius:12%/40%;opacity:0;pointer-events:none;
 background:linear-gradient(to bottom,rgba(20,14,0,.85),rgba(60,40,0,.55) 55%,rgba(120,90,0,.2));box-shadow:inset 0 3px 6px rgba(0,0,0,.6)}

/* "Pick a tape!" (no tape in the TV): the site's yellow button look, with a hand-drawn arrow toward the stack */
.gs-pick{position:absolute;z-index:3;transform:translate(-50%,-50%);font-size:calc(var(--fs) * 1cqw);pointer-events:none;
 animation:gsPickIn .5s cubic-bezier(.2,1.5,.4,1) both}
.gs-pick-bubble{display:block;padding:.45em .95em .5em;border-radius:999px;background:#FFE14A;color:#3a2a00;border:.12em solid #fff;
 font:700 1em/1 Fredoka,"Patrick Hand",system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap;
 box-shadow:0 .2em 0 #D9A400,0 .55em 1.1em rgba(10,30,70,.28);animation:gsPickBob 1.8s ease-in-out .5s infinite}
.gs-pick-arrow{position:absolute;width:2.3em;height:auto;overflow:visible;fill:none;stroke-linecap:round;stroke-linejoin:round;
 stroke:#fff;stroke-width:5.5;filter:drop-shadow(0 .12em 0 #D9A400) drop-shadow(0 .25em .35em rgba(10,30,70,.3))}
.gs-pick-right .gs-pick-arrow{left:calc(100% - .2em);top:-.15em;animation:gsArrowR 1.2s ease-in-out infinite}
/* on phones the bubble wraps to two lines and the arrow points left from its side */
.gs-pick-left .gs-pick-bubble{white-space:normal;width:3.7em;text-align:center;border-radius:.8em;line-height:1.05;padding:.4em .55em .45em}
.gs-pick-left .gs-pick-arrow{right:calc(100% - .1em);top:20%;width:1.8em;transform:scale(-1,1) rotate(-8deg);animation:gsArrowL 1.2s ease-in-out infinite}
.gs-pick.gs-nudge .gs-pick-bubble{animation:gsPickShake .55s ease-in-out both,gsPickBob 1.8s ease-in-out .6s infinite}
@keyframes gsPickIn{from{opacity:0;scale:.6}to{opacity:1;scale:1}}
@keyframes gsPickBob{0%,100%{translate:0 0}50%{translate:0 -8%}}
@keyframes gsPickShake{0%,100%{rotate:0deg;scale:1}20%{rotate:-5deg;scale:1.12}45%{rotate:4deg;scale:1.12}70%{rotate:-2deg;scale:1.05}}
@keyframes gsArrowR{0%,100%{translate:0 0}50%{translate:12% 6%}}
@keyframes gsArrowL{0%,100%{translate:0 0}50%{translate:-12% 8%}}

/* the player filling the window (iPhone full screen): black all around it, never over it */
.gs-filled .gs-player{z-index:6;box-shadow:0 0 0 400vmax #000}
.gs-spine{position:relative;margin-top:-0.4%;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))}
.gs-spine img{width:100%}
.gs-stack-top{position:absolute;left:0;bottom:96%;width:100%}

.gs-tenny-pulse{position:absolute;left:24%;top:28.8%;width:12%;aspect-ratio:1;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);
 background:radial-gradient(circle,rgba(255,200,60,.55) 0%,rgba(255,150,20,.25) 45%,rgba(255,150,20,0) 70%);
 box-shadow:0 0 0 2px rgba(255,214,60,.85),0 0 16px 5px rgba(255,170,0,.65);animation:gsPulse 1.6s ease-in-out infinite}
@keyframes gsPulse{0%,100%{opacity:.3;transform:translate(-50%,-50%) scale(.85)}50%{opacity:1;transform:translate(-50%,-50%) scale(1.15)}}

/* reflective pins: --px/--py run from -1 to 1 with the pointer */
.gs-pin{--px:0;--py:0;width:var(--pinW);transform:translate(-50%,-50%);perspective:600px}
.gs-pin-body{position:relative;display:block;transform:translateY(calc(var(--lift,0) * -4%)) rotateX(calc(var(--py) * -16deg)) rotateY(calc(var(--px) * 16deg)) scale(var(--sc,1));
 transition:transform .5s cubic-bezier(.2,.8,.3,1);transform-style:preserve-3d;will-change:transform}
.gs-pin:hover,.gs-pin:focus-visible{--lift:1;--sc:1.06}
.gs-pin:hover .gs-pin-body{transition:transform .12s ease-out}
.gs-pin:active{--sc:.95}
.gs-pin-body img{width:100%;filter:drop-shadow(calc(var(--px) * -5px) calc(6px + var(--py) * -5px) 10px rgba(10,30,70,.32))}
.gs-pin-sky,.gs-pin-glare{position:absolute;inset:4%;border-radius:50%;pointer-events:none}
.gs-pin-sky{background-size:420% auto;background-position:calc(50% + var(--px) * 30%) calc(40% + var(--py) * 30%);mix-blend-mode:multiply;opacity:.09;transition:background-position .5s cubic-bezier(.2,.8,.3,1)}
.gs-pin-glare{mix-blend-mode:screen;opacity:.55;transition:opacity .3s;
 background:radial-gradient(circle at calc(35% + var(--px) * 30%) calc(28% + var(--py) * 30%),rgba(255,255,255,.95) 0%,rgba(255,255,255,.35) 18%,rgba(255,255,255,0) 42%),
  linear-gradient(calc(115deg + var(--px) * 25deg),rgba(255,255,255,0) 35%,rgba(255,255,255,.4) 48%,rgba(255,255,255,0) 60%)}
.gs-pin:hover .gs-pin-glare{opacity:1}
@media (prefers-reduced-motion: reduce){
 .gs-tenny-pulse,.gs-pick,.gs-pick-bubble,.gs-pick-arrow,.gs-stack.gs-nudge .gs-spine{animation:none !important;opacity:.95}
 .gs-pin-body,.gs-notebook-body{transform:none !important}
}
`
