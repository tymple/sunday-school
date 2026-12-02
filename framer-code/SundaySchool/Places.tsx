// International Field Trip destinations (phase 5): simple drag-and-drop activities.
// Baa (sheep into the pen), Salt (fish + bread to ten baskets), Timbuktu (books onto the Old / New Testament
// shelves), Bird Island (baby birds to their nests), Happy Valley (litter into the bin), and Palmas (a
// rhythm-memory prototype, preview only). No quiz, no timers, no penalties, no Halo Points.
// Plates and sprites: field-trip/places/ (temporary derivatives of the storyboards, see places.json).
import * as React from "react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

export type PlaceId = "baa" | "salt" | "timbuktu" | "bird-island" | "happy-valley" | "palmas"
export const PLACE_IDS: PlaceId[] = ["baa", "salt", "timbuktu", "bird-island", "happy-valley", "palmas"]
type Box = [number, number, number, number]
type PlacesData = Record<string, any>

let dataPromise: Promise<PlacesData> | null = null
function usePlaces(base: string) {
    const [d, setD] = useState<PlacesData | null>(null)
    useEffect(() => {
        if (!dataPromise) dataPromise = fetch(`${base}places/places.json`).then((r) => r.json())
        dataPromise.then(setD).catch(() => {})
    }, [base])
    return d
}

// ---------------------------------------------------------------- Books of the Bible (configurable sample per round)
export const OLD_TESTAMENT = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Songs", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi"]
export const NEW_TESTAMENT = ["Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation"]
const BOOK_COLORS = ["#005BAA", "#ED1C24", "#008D45", "#70257C", "#FF9138", "#356D79", "#B87555"]
const shuffle = <T,>(a: T[]) => {
    const b = a.slice()
    for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[b[i], b[j]] = [b[j], b[i]]
    }
    return b
}

// ---------------------------------------------------------------- items and targets
type Item = {
    id: string
    kind: string // sheep, fish, bread, book, bird, litter
    src?: string
    label?: string // book name, for live text + screen readers
    testament?: "old" | "new"
    color?: string
    x: number
    y: number
    w: number
    h: number
    home: { x: number; y: number; w: number; h: number }
    placed: string | null // target id
    gone?: boolean // dropped into the bin
    lying?: boolean // books lie flat in the pile, stand on the shelf
}
type Target = { id: string; box: Box; label: string }
type Placement = { x: number; y: number; w: number; h: number; gone?: boolean; lying?: boolean }
type Rules = {
    instruction: string
    counterIcon: string // emoji-free: a sprite path or "" (count only)
    total: number
    targets: Target[]
    accepts: (it: Item, t: Target, items: Item[]) => boolean | string // string = gentle message
    place: (it: Item, t: Target, items: Item[]) => Placement
    count: (items: Item[]) => number
    done: string
    hint?: { from: [number, number]; to: (items: Item[]) => [number, number] | null }
}

function useViewport() {
    const [vp, setVp] = useState({ w: 1280, h: 800 })
    useLayoutEffect(() => {
        const f = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    return vp
}

const sfxCache: Record<string, HTMLAudioElement> = {}
function ding(src: string, sound: boolean, vol = 0.5) {
    if (!sound || !src) return
    try {
        const a = (sfxCache[src] ||= new Audio(src)).cloneNode() as HTMLAudioElement
        a.volume = vol
        a.play().catch(() => {})
    } catch {}
}

const capture = (e: React.PointerEvent) => {
    try {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {}
}

// ---------------------------------------------------------------- one drag-and-drop place
function DragPlace({
    base,
    id,
    data,
    sound,
    quick,
    dingSrc,
    PlayButton,
    onTrack,
    onMap,
}: {
    base: string
    id: Exclude<PlaceId, "palmas">
    data: PlacesData
    sound: boolean
    quick: boolean
    dingSrc: string
    PlayButton: React.ComponentType<{ base: string; onClick: () => void; label?: string }>
    onTrack?: (e: string, d?: Record<string, any>) => void
    onMap: () => void
}) {
    const P = data[id]
    const vp = useViewport()
    const portrait = vp.w / vp.h < 1.05
    const short = !portrait && vp.h < 520
    const fit = useMemo(() => {
        if (!portrait) {
            // keep (nearly) the whole scene in view: the games use its edges (the pen, the far baskets)
            const cover = Math.max(vp.w / P.w, vp.h / P.h)
            const s = Math.min(cover, (vp.h * (vp.h < 520 ? 0.94 : 0.82)) / P.h, (vp.w * 0.97) / P.w)
            return { s, x: (vp.w - P.w * s) / 2, y: (vp.h - P.h * s) / 2 }
        }
        const s = vp.w / (P.w * 0.94)
        return { s, x: (vp.w - P.w * s) / 2, y: Math.max(150, vp.h * 0.56 - (P.h * s) / 2) }
    }, [vp.w, vp.h, portrait, P.w, P.h])

    const [phase, setPhase] = useState<"start" | "play" | "done">("start")
    const [round, setRound] = useState(0)
    const [items, setItems] = useState<Item[]>([])
    const itemsRef = useRef(items)
    itemsRef.current = items
    const [drag, setDrag] = useState<string | null>(null)
    const [selected, setSelected] = useState<string | null>(null)
    const [selSource, setSelSource] = useState<"fish" | "bread" | null>(null)
    const [msg, setMsg] = useState("")
    const [wiggle, setWiggle] = useState<string | null>(null)
    const [settle, setSettle] = useState<string | null>(null)
    const [rotateTip, setRotateTip] = useState(true)
    const stage = useRef<HTMLDivElement>(null)
    const dragInfo = useRef<{ id: string; dx: number; dy: number; sx: number; sy: number; moved: boolean; pid: number } | null>(null)

    // ------------------------------------------------ per-place setup
    const rules: Rules = useMemo(() => {
        if (id === "baa") {
            const pen: Box = [1200, 244, 1600, 470]
            const slots = [
                [1320, 330, 0.5], [1415, 322, 0.5], [1505, 318, 0.5],
                [1295, 420, 0.58], [1400, 416, 0.58], [1505, 410, 0.58],
            ]
            return {
                instruction: "Bring the sheep into the pen!",
                counterIcon: `${base}places/baa/sheep-2.webp`,
                total: 6,
                targets: [{ id: "pen", box: pen, label: "The sheep pen" }],
                accepts: () => true,
                place: (it, _t, all) => {
                    const used = all.filter((o) => o.placed === "pen" && o.id !== it.id).length
                    const [cx, by, k] = slots[used % slots.length]
                    const w = it.home.w * k, h = it.home.h * k
                    return { x: cx - w / 2, y: by - h, w, h }
                },
                count: (all) => all.filter((o) => o.placed === "pen").length,
                done: "All six sheep are safe in the pen. Jesus loves me, this I know!",
            }
        }
        if (id === "salt") {
            const targets: Target[] = P.baskets.map((b: Box, i: number) => ({ id: `basket-${i + 1}`, box: b, label: `Basket ${i + 1}` }))
            return {
                instruction: "Deliver fish and bread to the village.",
                counterIcon: `${base}places/salt/fish.webp`,
                total: 10,
                targets,
                accepts: (it, t, all) => {
                    const has = all.some((o) => o.placed === t.id && o.kind === it.kind && o.id !== it.id)
                    return has ? (it.kind === "fish" ? "That basket has its fish. Now some bread!" : "That basket has its bread. Now a fish!") : true
                },
                place: (it, t) => {
                    const bw = t.box[2] - t.box[0]
                    const w = bw * (it.kind === "fish" ? 0.7 : 0.62)
                    const h = w * (it.home.h / it.home.w)
                    const x = it.kind === "fish" ? t.box[0] + bw * 0.02 : t.box[0] + bw * 0.36
                    return { x, y: t.box[1] - h * 0.45 + (it.kind === "fish" ? 0 : 6), w, h }
                },
                count: (all) => targets.filter((t) => all.some((o) => o.placed === t.id && o.kind === "fish") && all.some((o) => o.placed === t.id && o.kind === "bread")).length,
                done: "Everyone has fish and bread! Jesus fed five thousand people with just five loaves and two fish.",
                hint: {
                    from: [(P.supplyFish[0] + P.supplyFish[2]) / 2, P.supplyFish[1] + 40],
                    to: (all) => {
                        const t = targets.find((tt) => !all.some((o) => o.placed === tt.id))
                        return t ? [(t.box[0] + t.box[2]) / 2, t.box[1] + 10] : null
                    },
                },
            }
        }
        if (id === "timbuktu") {
            const slot = (box: Box, i: number) => ({ x: box[0] + 26 + i * 62, y: box[3] - 160 })
            return {
                instruction: "Sort the books into the Old and New Testament!",
                counterIcon: "",
                total: 12,
                targets: [
                    { id: "old", box: P.old, label: "Old Testament shelf" },
                    { id: "new", box: P.new, label: "New Testament shelf" },
                ],
                accepts: (it, t) => (it.testament === t.id ? true : `Not quite! ${it.label} goes on the other shelf.`),
                place: (it, t, all) => {
                    const i = all.filter((o) => o.placed === t.id && o.id !== it.id).length
                    const p = slot(t.box, i)
                    return { x: p.x, y: p.y, w: 54, h: 156, lying: false }
                },
                count: (all) => all.filter((o) => o.placed).length,
                done: "Every book is on its shelf! The Old Testament and the New Testament make one Bible.",
            }
        }
        if (id === "bird-island") {
            const targets: Target[] = P.nests.map((b: Box, i: number) => ({ id: `nest-${i + 1}`, box: b, label: `Nest ${i + 1}` }))
            return {
                instruction: "Help the baby birds fly home to their nests!",
                counterIcon: `${base}places/bird-island/bird-1.webp`,
                total: 3,
                targets,
                accepts: (it, t, all) => (all.some((o) => o.placed === t.id && o.id !== it.id) ? "That nest is taken. Try another one!" : true),
                place: (it, t) => {
                    const nw = t.box[2] - t.box[0], nh = t.box[3] - t.box[1]
                    const w = nw * 0.58
                    const h = w * (it.home.h / it.home.w)
                    return { x: t.box[0] + (nw - w) / 2, y: t.box[1] + nh * 0.55 - h, w, h }
                },
                count: (all) => all.filter((o) => o.placed).length,
                done: "Every baby bird is home. His eye is on the sparrow, and I know He watches me!",
            }
        }
        // happy-valley
        const bin: Box = P.bin
        return {
            instruction: "Clean up Happy Valley!",
            counterIcon: "",
            total: 10,
            targets: [{ id: "bin", box: bin, label: "The green rubbish bin" }],
            accepts: () => true,
            place: (it) => ({ x: (bin[0] + bin[2]) / 2 - it.home.w * 0.15, y: bin[1] + 10, w: it.home.w * 0.3, h: it.home.h * 0.3, gone: true }),
            count: (all) => all.filter((o) => o.gone).length,
            done: "Happy Valley is sparkling clean! That’s what a good neighbor does.",
        }
    }, [id, P, base])

    const makeItems = useCallback((): Item[] => {
        const mk = (o: Omit<Item, "home" | "placed">): Item => ({ ...o, home: { x: o.x, y: o.y, w: o.w, h: o.h }, placed: null })
        if (id === "baa") return P.sheep.map((s: any) => mk({ id: s.id, kind: "sheep", src: `${base}${s.src}`, x: s.x, y: s.y, w: s.w, h: s.h, label: "Sheep" }))
        if (id === "happy-valley") return P.litter.map((s: any) => mk({ id: s.id, kind: "litter", src: `${base}${s.src}`, x: s.x, y: s.y, w: s.w, h: s.h, label: "Litter" }))
        if (id === "bird-island") {
            const bath: Box = P.bath
            const xs = [0.2, 0.5, 0.8]
            return P.birds.map((b: any, i: number) => {
                const w = b.w * 0.62, h = b.h * 0.62
                return mk({ id: b.id, kind: "bird", src: `${base}${b.src}`, x: bath[0] + (bath[2] - bath[0]) * xs[i] - w / 2, y: bath[1] + 34 - h, w, h, label: "Baby bird" })
            })
        }
        if (id === "timbuktu") {
            const picks = [...shuffle(OLD_TESTAMENT).slice(0, 6).map((n) => ({ n, t: "old" as const })), ...shuffle(NEW_TESTAMENT).slice(0, 6).map((n) => ({ n, t: "new" as const }))]
            const order = shuffle(picks)
            const pile: Box = P.pile
            const cx = [pile[0] + 170, (pile[0] + pile[2]) / 2, pile[2] - 170]
            return order.map((b, i) => {
                const st = i % 3, lvl = Math.floor(i / 3)
                const w = 300, h = 46
                return mk({ id: `book-${i}`, kind: "book", label: b.n, testament: b.t, color: BOOK_COLORS[i % BOOK_COLORS.length], x: cx[st] - w / 2 + (lvl % 2 ? 8 : -6), y: pile[3] - 8 - (lvl + 1) * (h - 2), w, h, lying: true })
            })
        }
        return [] // salt: items are taken from the supply baskets
    }, [id, P, base])

    useEffect(() => {
        const pre = id === "baa" ? ["bleat-1", "bleat-2"] : id === "bird-island" ? ["chirp"] : id === "happy-valley" ? ["bin"] : []
        pre.forEach((n) => {
            const a = (sfxCache[`${base}sfx/${n}.m4a`] ||= new Audio(`${base}sfx/${n}.m4a`))
            a.preload = "auto"
        })
    }, [id, base])
    useEffect(() => {
        setItems(makeItems())
        setPhase("start")
        setMsg("")
    }, [makeItems])

    const count = rules.count(items)
    useEffect(() => {
        if (phase === "play" && count >= rules.total) {
            const t = setTimeout(() => {
                setPhase("done")
                ding(dingSrc.replace("ding.mp3", "ding-double.mp3"), sound, 0.6)
                onTrack?.("place_complete", { place: id, round })
                try {
                    const k = "ss-ft-progress"
                    const p = JSON.parse(localStorage.getItem(k) || "{}")
                    p.places = { ...(p.places || {}), [id]: { done: true, at: new Date().toISOString() } } // no points: prototypes
                    localStorage.setItem(k, JSON.stringify({ halo: 0, stickers: [], done: {}, ...p }))
                } catch {}
            }, quick ? 200 : 900)
            return () => clearTimeout(t)
        }
    }, [count, phase, rules.total])

    // ------------------------------------------------ coordinates
    const toPlate = (cx: number, cy: number) => {
        const r = stage.current!.getBoundingClientRect()
        return { x: (cx - r.left) / fit.s, y: (cy - r.top) / fit.s }
    }
    const hitTarget = (px: number, py: number, pad = 40) => rules.targets.find((t) => px > t.box[0] - pad && px < t.box[2] + pad && py > t.box[1] - pad && py < t.box[3] + pad)

    const tryPlace = (itemId: string, t: Target | undefined, list = itemsRef.current) => {
        const it = list.find((o) => o.id === itemId)
        if (!it) return
        const back = () => {
            setItems((all) => all.map((o) => (o.id === itemId ? { ...o, ...o.home, lying: o.kind === "book" ? true : o.lying } : o)))
            setWiggle(itemId)
            setTimeout(() => setWiggle(null), 450)
        }
        if (!t) {
            if (it.kind === "fish" || it.kind === "bread") setItems((all) => all.filter((o) => o.id !== itemId))
            else back()
            return
        }
        const ok = rules.accepts(it, t, list)
        if (ok !== true) {
            setMsg(typeof ok === "string" ? ok : "Try again!")
            if (it.kind === "fish" || it.kind === "bread") setItems((all) => all.filter((o) => o.id !== itemId))
            else back()
            return
        }
        const p = rules.place(it, t, list)
        setItems((all) => all.map((o) => (o.id === itemId ? { ...o, ...p, placed: t.id } : o)))
        setMsg("")
        setSettle(itemId)
        setTimeout(() => setSettle(null), 700)
        const fx = id === "baa" ? `${base}sfx/bleat-${1 + (list.filter((o) => o.placed).length % 2)}.m4a` : id === "bird-island" ? `${base}sfx/chirp.m4a` : id === "happy-valley" ? `${base}sfx/bin.m4a` : dingSrc
        ding(fx, sound, id === "baa" || id === "bird-island" ? 0.55 : 0.4)
        onTrack?.("place_drop", { place: id, target: t.id })
    }

    // ------------------------------------------------ pointer handling
    const startDrag = (e: React.PointerEvent, it: Item) => {
        if (phase !== "play" || it.placed) return
        e.preventDefault()
        const p = toPlate(e.clientX, e.clientY)
        dragInfo.current = { id: it.id, dx: p.x - it.x, dy: p.y - it.y, sx: e.clientX, sy: e.clientY, moved: false, pid: e.pointerId }
        capture(e)
        setDrag(it.id)
        if (it.kind === "book") setItems((all) => all.map((o) => (o.id === it.id ? { ...o, w: 54, h: 156, lying: false, x: p.x - 27, y: p.y - 78 } : o)))
        if (dragInfo.current && it.kind === "book") {
            dragInfo.current.dx = 27
            dragInfo.current.dy = 78
        }
    }
    const fromSource = (e: React.PointerEvent, kind: "fish" | "bread") => {
        if (phase !== "play") return
        e.preventDefault()
        const spr = P[kind]
        const w = spr.w * 0.9, h = spr.h * 0.9
        const p = toPlate(e.clientX, e.clientY)
        const nid = `${kind}-${Date.now()}`
        const box: Box = kind === "fish" ? P.supplyFish : P.supplyBread
        const home = { x: (box[0] + box[2]) / 2 - w / 2, y: box[1] + 20, w, h }
        setItems((all) => [...all, { id: nid, kind, src: `${base}${spr.src}`, x: p.x - w / 2, y: p.y - h / 2, w, h, home, placed: null, label: kind === "fish" ? "Fish" : "Bread" }])
        dragInfo.current = { id: nid, dx: w / 2, dy: h / 2, sx: e.clientX, sy: e.clientY, moved: false, pid: e.pointerId }
        capture(e)
        setDrag(nid)
        setSelSource(null)
    }
    const onMove = (e: React.PointerEvent) => {
        const d = dragInfo.current
        if (!d || d.pid !== e.pointerId) return
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true
        const p = toPlate(e.clientX, e.clientY)
        setItems((all) => all.map((o) => (o.id === d.id ? { ...o, x: p.x - d.dx, y: p.y - d.dy } : o)))
    }
    const onUp = (e: React.PointerEvent) => {
        const d = dragInfo.current
        if (!d || d.pid !== e.pointerId) return
        dragInfo.current = null
        setDrag(null)
        const it = itemsRef.current.find((o) => o.id === d.id)
        if (!it) return
        if (!d.moved) {
            // a tap: select it (tap a target next), or for a source item keep it selected as "from the basket"
            if (it.kind === "fish" || it.kind === "bread") {
                setItems((all) => all.filter((o) => o.id !== d.id))
                setSelSource(it.kind as any)
                setSelected(null)
                setMsg(`Now tap a basket for the ${it.kind}.`)
                return
            }
            setItems((all) => all.map((o) => (o.id === d.id ? { ...o, ...o.home, lying: o.kind === "book" ? true : o.lying } : o)))
            setSelected((s) => (s === d.id ? null : d.id))
            setMsg(id === "timbuktu" ? `Tap the shelf for ${it.label}.` : "")
            return
        }
        const p = toPlate(e.clientX, e.clientY)
        tryPlace(d.id, hitTarget(p.x, p.y))
    }
    const tapTarget = (t: Target) => {
        if (selSource) {
            const kind = selSource
            const spr = P[kind]
            const w = spr.w * 0.9, h = spr.h * 0.9
            const box: Box = kind === "fish" ? P.supplyFish : P.supplyBread
            const home = { x: (box[0] + box[2]) / 2 - w / 2, y: box[1] + 20, w, h }
            const nid = `${kind}-${Date.now()}`
            const nu: Item = { id: nid, kind, src: `${base}${spr.src}`, ...home, home, placed: null, label: kind }
            const list = [...itemsRef.current, nu]
            setItems(list)
            setSelSource(null)
            requestAnimationFrame(() => tryPlace(nid, t, list))
            return
        }
        if (!selected) return
        const id2 = selected
        setSelected(null)
        tryPlace(id2, t)
    }

    const start = () => {
        setRound((r) => r + 1)
        setItems(makeItems())
        setPhase("play")
        onTrack?.("place_start", { place: id })
    }

    const hintTo = rules.hint && phase === "play" && !items.some((o) => o.placed) ? rules.hint.to(items) : null
    const anySelected = !!selected || !!selSource
    const instructionTop = portrait ? 84 : short ? 8 : 18

    return (
        <div className={`pg-root ${portrait ? "pg-portrait" : ""} ${short ? "pg-short" : ""}`} style={{ ["--cloud" as any]: `url(${base}ui/cotton-cloud.webp)` }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <style>{CSS}</style>
            <div className="pg-backdrop" style={{ backgroundImage: `url(${base}${P.plate})` }} aria-hidden="true" />
            <div className="pg-stage" ref={stage} style={{ width: P.w, height: P.h, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})` }}>
                <img className="pg-plate" src={`${base}${P.plate}`} alt="" draggable={false} />

                {/* Salt: the supply baskets (drag a fish or a loaf out of them; they never run out) */}
                {id === "salt" &&
                    (["fish", "bread"] as const).map((k) => {
                        const box: Box = k === "fish" ? P.supplyFish : P.supplyBread
                        const spr = k === "fish" ? P.basketFish : P.basketBread
                        const w = box[2] - box[0] + 40
                        const h = w * (spr.h / spr.w)
                        return (
                            <button
                                key={k}
                                type="button"
                                className={`pg-supply ${selSource === k ? "pg-sel" : ""}`}
                                aria-label={k === "fish" ? "Basket of fish: take a fish" : "Basket of bread: take a loaf"}
                                style={{ left: box[0] - 20, top: box[3] - h + 6, width: w, height: h }}
                                onPointerDown={(e) => fromSource(e, k)}
                                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && phase === "play" && (e.preventDefault(), setSelSource(k), setMsg(`Now pick a basket for the ${k}.`))}
                            >
                                <img src={`${base}${spr.src}`} alt="" draggable={false} />
                            </button>
                        )
                    })}

                {/* Baa: the gate shuts when every sheep is in */}
                {id === "baa" && (
                    <svg className={`pg-gate ${count >= 6 ? "pg-gate-shut" : ""}`} viewBox="0 0 136 80" style={{ left: P.gate[0], top: P.gate[1], width: P.gate[2] - P.gate[0], height: P.gate[3] - P.gate[1] }} aria-hidden="true">
                        <g fill="#89603D" stroke="#5c3d22" strokeWidth="2">
                            <rect x="4" y="10" width="128" height="12" rx="3" />
                            <rect x="4" y="44" width="128" height="12" rx="3" />
                            <rect x="6" y="4" width="12" height="74" rx="3" />
                            <rect x="118" y="4" width="12" height="74" rx="3" />
                            <rect x="20" y="16" width="10" height="100" rx="3" transform="rotate(-28 20 16)" />
                        </g>
                    </svg>
                )}

                {/* drop targets: visible glow when something is picked up; buttons for tap / keyboard */}
                {phase === "play" &&
                    rules.targets.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            className={`pg-target ${drag || anySelected ? "pg-target-on" : ""}`}
                            aria-label={t.label}
                            tabIndex={anySelected ? 0 : -1}
                            style={{ left: t.box[0], top: t.box[1], width: t.box[2] - t.box[0], height: t.box[3] - t.box[1] }}
                            onClick={() => tapTarget(t)}
                        />
                    ))}

                {hintTo && rules.hint && (
                    <svg className="pg-hint" style={{ left: 0, top: 0, width: P.w, height: P.h }} viewBox={`0 0 ${P.w} ${P.h}`} aria-hidden="true">
                        <path d={`M${rules.hint.from[0]},${rules.hint.from[1]} Q${(rules.hint.from[0] + hintTo[0]) / 2},${Math.min(rules.hint.from[1], hintTo[1]) - 80} ${hintTo[0]},${hintTo[1] - 14}`} />
                        <polygon points={`${hintTo[0] - 16},${hintTo[1] - 34} ${hintTo[0] + 16},${hintTo[1] - 34} ${hintTo[0]},${hintTo[1] - 6}`} />
                    </svg>
                )}

                {items
                    .filter((o) => !(o.gone && o.placed && settle !== o.id))
                    .map((o) => {
                        const hitPad = Math.max(0, (48 / fit.s - Math.min(o.w, o.h)) / 2)
                        const cls = ["pg-item", `pg-k-${o.kind}`, drag === o.id ? "pg-dragging" : "", selected === o.id ? "pg-sel" : "", wiggle === o.id ? "pg-wiggle" : "", settle === o.id ? "pg-settle" : "", o.placed ? "pg-placed" : "", o.gone ? "pg-gone" : "", o.lying ? "pg-lying" : ""].join(" ")
                        return (
                            <button
                                key={o.id}
                                type="button"
                                className={cls}
                                aria-label={o.placed ? `${o.label}, done` : o.label}
                                aria-pressed={selected === o.id}
                                disabled={phase !== "play" || !!o.placed}
                                style={{ left: o.x, top: o.y, width: o.w, height: o.h, zIndex: drag === o.id ? 50 : o.placed ? 5 : 10, ["--hit" as any]: `${hitPad}px`, ["--bc" as any]: o.color }}
                                onPointerDown={(e) => startDrag(e, o)}
                                onKeyDown={(e) => {
                                    if ((e.key === "Enter" || e.key === " ") && !o.placed) {
                                        e.preventDefault()
                                        setSelected(o.id)
                                        setMsg(rules.targets.length === 1 ? `Now choose ${rules.targets[0].label.toLowerCase()}.` : "Now choose where it goes.")
                                    }
                                }}
                            >
                                {o.kind === "book" ? (
                                    <span className="pg-book" style={{ background: o.color }}>
                                        <span>{o.label}</span>
                                    </span>
                                ) : (
                                    <img src={o.src} alt="" draggable={false} />
                                )}
                            </button>
                        )
                    })}
            </div>

            {phase === "start" && !(portrait && rotateTip) && (
                <div className="pg-start">
                    <PlayButton base={base} onClick={start} />
                </div>
            )}
            {phase === "start" && portrait && rotateTip && (
                <div className="pg-turn" role="dialog" aria-label="Turn your phone sideways">
                    <span className="pg-phone" aria-hidden="true" />
                    <p>Turn your phone sideways to play!</p>
                    <button type="button" className="pg-btn pg-ghost" onClick={() => setRotateTip(false)}>
                        Play anyway
                    </button>
                </div>
            )}

            {phase === "play" && (
                <div className="pg-top" style={{ top: `calc(env(safe-area-inset-top) + ${instructionTop}px)` }}>
                    <div className="pg-cloud pg-instr" role="status">
                        {msg || rules.instruction}
                    </div>
                    <div className="pg-cloud pg-count" aria-label={`${count} of ${rules.total}`}>
                        {rules.counterIcon ? <img src={rules.counterIcon} alt="" /> : id === "timbuktu" ? <span className="pg-ic-book" /> : <span className="pg-ic-bin" />}
                        <b>
                            {count}/{rules.total}
                        </b>
                    </div>
                </div>
            )}

            {phase === "done" && (
                <div className="pg-done" role="dialog" aria-label="Well done">
                    <h2>Well done!</h2>
                    <p>{rules.done}</p>
                    <div className="pg-row">
                        <button type="button" className="pg-btn" onClick={start}>
                            Play again
                        </button>
                        <button type="button" className="pg-btn pg-ghost" onClick={onMap}>
                            Back to World Map
                        </button>
                    </div>
                </div>
            )}

        </div>
    )
}

// ---------------------------------------------------------------- Palmas, Brazil: Shout Day rhythm memory (prototype)
type Pad = { id: string; label: string; color: string; icon: React.ReactNode; freq: number; noise: boolean }
const PADS: Pad[] = [
    { id: "clap", label: "Clap", color: "#FF9138", noise: true, freq: 1800, icon: (<svg viewBox="0 0 64 64"><path d="M20 40c-6-6-9-15-7-17 2-2 5 0 8 4l-6-12c-1-3 3-5 5-2l7 11-8-15c-2-3 2-5 4-2l9 14-5-10c-1-3 3-4 5-1l8 14c4 8 2 16-4 20-7 4-12 2-16-4z" fill="#fff" /><path d="M44 10l4-5M50 16l6-2M40 8l-1-6" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>) },
    { id: "stomp", label: "Stomp", color: "#008D45", noise: false, freq: 70, icon: (<svg viewBox="0 0 64 64"><ellipse cx="30" cy="40" rx="11" ry="16" fill="#fff" /><circle cx="22" cy="18" r="4" fill="#fff" /><circle cx="30" cy="15" r="4.5" fill="#fff" /><circle cx="38" cy="16" r="4" fill="#fff" /><circle cx="44" cy="21" r="3.5" fill="#fff" /></svg>) },
    { id: "drum", label: "Drum", color: "#ED1C24", noise: false, freq: 150, icon: (<svg viewBox="0 0 64 64"><ellipse cx="32" cy="24" rx="20" ry="7" fill="#fff" /><path d="M12 24v18c0 4 9 8 20 8s20-4 20-8V24" fill="none" stroke="#fff" strokeWidth="4" /><path d="M14 8l14 14M50 8L36 22" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></svg>) },
    { id: "shake", label: "Shake", color: "#005BAA", noise: true, freq: 6000, icon: (<svg viewBox="0 0 64 64"><ellipse cx="26" cy="22" rx="12" ry="14" fill="#fff" /><rect x="22" y="34" width="7" height="22" rx="3" fill="#fff" /><path d="M44 12l6-4M46 22h7M44 31l6 4" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>) },
]
let actx: AudioContext | null = null
function beat(p: Pad, sound: boolean) {
    if (!sound) return
    try {
        actx ||= new (window.AudioContext || (window as any).webkitAudioContext)()
        const t = actx.currentTime
        const g = actx.createGain()
        g.connect(actx.destination)
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(0.35, t + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, t + (p.noise ? 0.18 : 0.35))
        if (p.noise) {
            const len = Math.floor(actx.sampleRate * 0.2)
            const buf = actx.createBuffer(1, len, actx.sampleRate)
            const d = buf.getChannelData(0)
            for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
            const src = actx.createBufferSource()
            src.buffer = buf
            const f = actx.createBiquadFilter()
            f.type = "bandpass"
            f.frequency.value = p.freq
            src.connect(f)
            f.connect(g)
            src.start(t)
        } else {
            const o = actx.createOscillator()
            o.type = "sine"
            o.frequency.setValueAtTime(p.freq * 2, t)
            o.frequency.exponentialRampToValueAtTime(p.freq, t + 0.12)
            o.connect(g)
            o.start(t)
            o.stop(t + 0.4)
        }
    } catch {}
}

function Palmas({ base, sound, PlayButton, onTrack, onMap }: { base: string; sound: boolean; PlayButton: React.ComponentType<{ base: string; onClick: () => void; label?: string }>; onTrack?: (e: string, d?: Record<string, any>) => void; onMap: () => void }) {
    const GOAL = 5
    const [phase, setPhase] = useState<"start" | "watch" | "you" | "done">("start")
    const [seq, setSeq] = useState<number[]>([])
    const [pos, setPos] = useState(0)
    const [lit, setLit] = useState<number | null>(null)
    const [msg, setMsg] = useState("")
    const timers = useRef<number[]>([])
    useEffect(() => () => timers.current.forEach(clearTimeout), [])
    const show = (s: number[]) => {
        setPhase("watch")
        setMsg("Watch and listen…")
        s.forEach((p, i) => {
            timers.current.push(window.setTimeout(() => (setLit(p), beat(PADS[p], sound)), 700 + i * 750))
            timers.current.push(window.setTimeout(() => setLit(null), 700 + i * 750 + 450))
        })
        timers.current.push(window.setTimeout(() => (setPhase("you"), setPos(0), setMsg("Your turn!")), 700 + s.length * 750))
    }
    const begin = () => {
        const s = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)]
        setSeq(s)
        onTrack?.("place_start", { place: "palmas" })
        show(s)
    }
    const press = (i: number) => {
        if (phase !== "you") return
        beat(PADS[i], sound)
        setLit(i)
        timers.current.push(window.setTimeout(() => setLit(null), 220))
        if (i !== seq[pos]) {
            setMsg("Almost! Let’s watch it again.")
            timers.current.push(window.setTimeout(() => show(seq), 900))
            return
        }
        if (pos + 1 < seq.length) return setPos(pos + 1)
        if (seq.length >= GOAL) {
            setPhase("done")
            onTrack?.("place_complete", { place: "palmas" })
            return
        }
        const n = [...seq, Math.floor(Math.random() * 4)]
        setSeq(n)
        setMsg("Yes! One more beat…")
        timers.current.push(window.setTimeout(() => show(n), 900))
    }
    return (
        <div className="pg-root pg-palmas" style={{ backgroundImage: `url(${base}map/world-map.webp)`, ["--cloud" as any]: `url(${base}ui/cotton-cloud.webp)` }}>
            <style>{CSS}</style>
            <div className="pm-sky" aria-hidden="true" />
            <div className="pm-sign">Palmas, Brazil</div>
            <span className="pm-proto">Prototype: not released</span>
            {phase === "start" && (
                <div className="pg-start">
                    <PlayButton base={base} onClick={begin} />
                </div>
            )}
            {(phase === "watch" || phase === "you") && (
                <>
                    <div className="pg-top" style={{ top: "calc(env(safe-area-inset-top) + 18px)" }}>
                        <div className="pg-cloud pg-instr" role="status">
                            {msg}
                        </div>
                        <div className="pg-cloud pg-count" aria-label={`${seq.length - 1} of ${GOAL - 1}`}>
                            <b>
                                {Math.max(0, seq.length - 2)}/{GOAL - 1}
                            </b>
                        </div>
                    </div>
                    <div className="pm-pads">
                        {PADS.map((p, i) => (
                            <button key={p.id} type="button" className={`pm-pad ${lit === i ? "pm-lit" : ""}`} style={{ background: p.color }} onClick={() => press(i)} disabled={phase !== "you"} aria-label={p.label}>
                                {p.icon}
                                <span>{p.label}</span>
                            </button>
                        ))}
                    </div>
                </>
            )}
            {phase === "done" && (
                <div className="pg-done" role="dialog" aria-label="Well done">
                    <h2>Shout Day!</h2>
                    <p>You kept the beat all the way to {GOAL}! Make a joyful noise to the Lord!</p>
                    <div className="pg-row">
                        <button type="button" className="pg-btn" onClick={() => (setPhase("start"), setSeq([]))}>
                            Play again
                        </button>
                        <button type="button" className="pg-btn pg-ghost" onClick={onMap}>
                            Back to World Map
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

// ---------------------------------------------------------------- entry
export default function PlaceGame(props: {
    base: string
    id: PlaceId
    sound: boolean
    quick: boolean
    dingSrc: string
    PlayButton: React.ComponentType<{ base: string; onClick: () => void; label?: string }>
    onTrack?: (e: string, d?: Record<string, any>) => void
    onMap: () => void
}) {
    const data = usePlaces(props.base)
    if (props.id === "palmas") return <Palmas {...props} />
    if (!data || !data[props.id]) return <div className="pg-loading">Loading…</div>
    return <DragPlace {...props} id={props.id} data={data} />
}

const CSS = `
.pg-root{position:absolute;inset:0;overflow:hidden;overflow:clip;background:#55ADE7;touch-action:none}
.pg-backdrop{position:absolute;inset:-40px;background:center/cover no-repeat;filter:blur(18px) brightness(.85) saturate(1.1)}
.pg-stage{position:absolute;left:0;top:0;transform-origin:0 0}
.pg-stage{box-shadow:0 18px 40px rgba(0,0,0,.3)}
.pg-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.pg-item{position:absolute;padding:0;border:0;background:none;cursor:grab;touch-action:none;transition:left .38s cubic-bezier(.3,1.3,.5,1),top .38s cubic-bezier(.3,1.3,.5,1),width .38s,height .38s,opacity .4s,transform .3s}
.pg-item::before{content:"";position:absolute;inset:calc(-1 * var(--hit,0px))}
.pg-item img{width:100%;height:100%;display:block;pointer-events:none;filter:drop-shadow(0 6px 5px rgba(0,0,0,.28))}
.pg-item:disabled{cursor:default}
.pg-dragging{transition:none;cursor:grabbing;filter:drop-shadow(0 18px 14px rgba(0,0,0,.25))}
.pg-dragging img{transform:scale(1.06)}
.pg-k-sheep.pg-dragging img{animation:pg-walk .28s ease-in-out infinite alternate}
@keyframes pg-walk{from{transform:scale(1.06) translateY(0) rotate(-2deg)}to{transform:scale(1.06) translateY(-6px) rotate(2deg)}}
.pg-k-bird.pg-dragging img{animation:pg-flap .16s ease-in-out infinite alternate}
@keyframes pg-flap{from{transform:scale(1.06) scaleY(1)}to{transform:scale(1.06) scaleY(.92) translateY(-4px)}}
.pg-sel{outline:6px solid #FFE600;outline-offset:6px;border-radius:14px}
.pg-wiggle{animation:pg-wig .45s}
@keyframes pg-wig{25%{transform:translateX(-10px) rotate(-3deg)}75%{transform:translateX(10px) rotate(3deg)}}
.pg-settle img{animation:pg-bounce .6s cubic-bezier(.3,1.6,.5,1)}
@keyframes pg-bounce{0%{transform:scale(1.15)}40%{transform:scale(.92,1.08)}100%{transform:scale(1)}}
.pg-gone{opacity:0;transform:scale(.4)}
.pg-target{position:absolute;border:0;background:transparent;padding:0;border-radius:28px;pointer-events:none;transition:box-shadow .2s}
.pg-target-on{pointer-events:auto;box-shadow:0 0 0 6px rgba(255,230,0,.85),0 0 34px 10px rgba(255,230,0,.45);cursor:pointer}
.pg-supply{position:absolute;padding:0;border:0;background:none;cursor:grab;touch-action:none}
.pg-supply img{width:100%;height:100%;display:block;pointer-events:none;filter:drop-shadow(0 10px 8px rgba(0,0,0,.25))}
.pg-gate{position:absolute;transform-origin:4% 50%;transform:perspective(600px) rotateY(-70deg);transition:transform 1s cubic-bezier(.3,1.4,.5,1) .3s;filter:drop-shadow(0 4px 3px rgba(0,0,0,.3))}
.pg-gate-shut{transform:perspective(600px) rotateY(0deg)}
.pg-hint{position:absolute;pointer-events:none;overflow:visible}
.pg-hint path{fill:none;stroke:#fff;stroke-width:9;stroke-dasharray:22 16;stroke-linecap:round;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));animation:pg-dash 1s linear infinite}
.pg-hint polygon{fill:#fff;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
@keyframes pg-dash{to{stroke-dashoffset:-38}}

/* books: lying covers in the pile, standing spines on the shelf, live text */
.pg-book{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border-radius:6px;box-shadow:inset 0 -6px 0 rgba(0,0,0,.18),inset 0 4px 0 rgba(255,255,255,.18),0 4px 6px rgba(0,0,0,.3);overflow:hidden}
.pg-book::after{content:"";position:absolute;left:8%;right:8%;top:16%;height:3px;background:#E6B23C;box-shadow:0 calc(var(--bh,30px)) 0 #E6B23C}
.pg-book span{position:relative;font:800 25px/1 Nunito,sans-serif;color:#fff8df;white-space:nowrap;text-shadow:0 1px 1px rgba(0,0,0,.4)}
.pg-item:not(.pg-lying) .pg-book span{writing-mode:vertical-rl;transform:rotate(180deg);font-size:21px}
.pg-item:not(.pg-lying) .pg-book::after{left:12%;right:12%;top:6%;box-shadow:0 140px 0 #E6B23C}

/* clouds */
.pg-top{position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:12px;align-items:center;z-index:8;max-width:calc(100vw - 180px)}
.pg-cloud{position:relative;padding:24px 46px 26px;font:800 clamp(16px,1.7vw,22px)/1.2 Nunito,sans-serif;color:#242222;background:radial-gradient(closest-side,#FAF5ED 72%,rgba(250,245,237,0)) center/86% 74% no-repeat,var(--cloud) center/100% 100% no-repeat;filter:drop-shadow(0 6px 10px rgba(0,40,90,.25));text-align:center}
.pg-instr{animation:pg-pop .4s both}
.pg-count{display:flex;align-items:center;gap:8px;padding:14px 22px 16px}
.pg-count img{height:36px;width:auto}
.pg-count b{font:900 clamp(22px,2.2vw,30px)/1 Nunito,sans-serif;color:#70257C}
.pg-ic-book{width:26px;height:32px;border-radius:4px;background:#70257C;box-shadow:inset -5px 0 0 #4a1652}
.pg-ic-bin{width:26px;height:30px;border-radius:3px 3px 6px 6px;background:#008D45;box-shadow:0 -6px 0 -2px #00632f}
@keyframes pg-pop{from{transform:scale(.8);opacity:0}}
.pg-start{position:absolute;left:50%;top:55%;transform:translate(-50%,-50%);z-index:8;animation:pg-pop .5s cubic-bezier(.3,1.5,.5,1) both}
.pg-done{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(520px,92vw);background:#FAF5ED;border-radius:34px;padding:26px 26px 22px;text-align:center;box-shadow:0 0 0 10px rgba(255,255,255,.7),0 22px 44px rgba(0,30,70,.35);animation:pg-pop .45s both}
.pg-done h2{margin:0;font:400 clamp(36px,4vw,48px)/1 Anton,Impact,sans-serif;text-transform:uppercase;color:#70257C}
.pg-done p{margin:10px 0 14px;font:700 17px/1.4 Nunito,sans-serif;color:#242222}
.pg-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.pg-btn{min-height:50px;padding:0 22px;border-radius:999px;border:0;background:#70257C;color:#fff;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 4px 0 #4a1652}
.pg-ghost{background:#fff;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.12)}
.pg-turn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(300px,86vw);background:#FAF5ED;border-radius:30px;padding:22px 20px 18px;text-align:center;box-shadow:0 18px 40px rgba(0,30,70,.35)}
.pg-turn p{margin:12px 0 12px;font:800 19px/1.3 Nunito,sans-serif;color:#242222}
.pg-phone{display:block;margin:0 auto;width:44px;height:74px;border-radius:9px;border:5px solid #70257C;animation:pg-turnit 2.4s ease-in-out infinite}
@keyframes pg-turnit{0%,30%{transform:rotate(0)}55%,85%{transform:rotate(-90deg)}100%{transform:rotate(0)}}
.pg-rotate{position:absolute;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:8;border:0;border-radius:999px;padding:10px 16px;background:rgba(36,34,34,.78);color:#fff;font:800 13px/1.2 Nunito,sans-serif;white-space:nowrap}
.pg-loading{position:absolute;inset:0;display:grid;place-items:center;font:800 20px Nunito,sans-serif;color:#fff}
.pg-portrait .pg-top{flex-direction:column;gap:6px;max-width:calc(100vw - 24px)}
.pg-portrait .pg-cloud{font-size:15px;padding:12px 18px 14px}

/* Palmas */
.pg-palmas{background-size:420% auto;background-position:22% 76%}
.pm-sky{position:absolute;inset:0;background:linear-gradient(rgba(85,173,231,.25),rgba(255,145,56,.25));backdrop-filter:blur(3px)}
.pm-sign{position:absolute;left:max(16px,env(safe-area-inset-left));top:calc(env(safe-area-inset-top) + 84px);padding:10px 18px;border-radius:12px;background:#89603D;color:#FAF5ED;font:800 20px/1 Nunito,sans-serif;box-shadow:inset 0 -4px 0 rgba(0,0,0,.2),0 6px 12px rgba(0,0,0,.3)}
.pm-proto{position:absolute;right:max(16px,env(safe-area-inset-right));top:calc(env(safe-area-inset-top) + 90px);font:800 11px/1 Nunito,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:#ED1C24;padding:6px 10px;border-radius:999px}
.pm-pads{position:absolute;left:50%;top:56%;transform:translate(-50%,-50%);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(10px,2vw,22px);width:min(860px,94vw)}
.pm-pad{aspect-ratio:1;border-radius:28px;border:5px solid #fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;cursor:pointer;box-shadow:inset 0 -10px 0 rgba(0,0,0,.18),0 10px 20px rgba(0,0,0,.3);transition:transform .12s,filter .12s}
.pm-pad svg{width:56%;height:auto}
.pm-pad span{font:900 clamp(14px,1.8vw,20px)/1 Nunito,sans-serif;color:#fff}
.pm-pad:disabled{cursor:default}
.pm-lit{transform:scale(1.08);filter:brightness(1.25);box-shadow:0 0 0 8px rgba(255,230,0,.9),0 0 40px 14px rgba(255,230,0,.6)}
@media (max-aspect-ratio:1/1){.pm-pads{grid-template-columns:repeat(2,minmax(0,1fr));width:min(420px,86vw)}}

.pg-short .pg-top{gap:6px}
.pg-short .pg-cloud{font-size:13px;padding:10px 20px 12px}
.pg-short .pg-count{padding:8px 14px 10px}
.pg-short .pg-count img{height:22px}
.pg-short .pg-count b{font-size:17px}
.pg-short .pg-ic-book,.pg-short .pg-ic-bin{transform:scale(.7)}
@media (prefers-reduced-motion: reduce){.pg-item,.pg-gate{transition:none!important}.pg-dragging img,.pg-settle img,.pg-wiggle,.pg-hint path,.pg-start,.pg-instr,.pg-done{animation:none!important}}
`
