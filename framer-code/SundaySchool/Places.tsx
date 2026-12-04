// International Field Trip destinations (phase 5): simple drag-and-drop activities.
// Baa (sheep into the pen), Salt ("Feed the Village": 5 fish + 2 loaves in each of ten baskets, against a stopwatch
// for a personal best, no time limit), Timbuktu (books onto the Old / New Testament shelves), Bird Island (baby birds
// to their nests), Happy Valley (litter into the bin), and Palmas (a rhythm-memory prototype, preview only).
// No quiz, no penalties, no Halo Points.
// Plates and sprites: field-trip/places/ (temporary derivatives of the storyboards, see places.json).
import * as React from "react"
import { activeChild, awardPlace, earnsOnServer, grantReward, PLACE_POINTS, playerKey, syncFieldTrip, mamaSay, mamaReact, mamaStop, busSfx } from "./Family.tsx"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import PraiseOnTheBeat from "./Palmas.tsx"
import { fireTympleConfetti } from "./ChicagoGame.tsx"
import { cdnFetch, cssUrl, rescueMedia } from "./Avatar.tsx"

export type PlaceId = "baa" | "salt" | "timbuktu" | "bird-island" | "happy-valley" | "palmas"
export const PLACE_IDS: PlaceId[] = ["baa", "salt", "timbuktu", "bird-island", "happy-valley", "palmas"]
type Box = [number, number, number, number]
type PlacesData = Record<string, any>

let dataPromise: Promise<PlacesData> | null = null
function usePlaces(base: string) {
    const [d, setD] = useState<PlacesData | null>(null)
    useEffect(() => {
        if (!dataPromise) dataPromise = cdnFetch(`${base}places/places.json`).then((r) => r.json())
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
    kind: string // sheep, fish, bread, book, bird, litter, recycle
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
// standing books on a shelf and lying books in the pile, in painting pixels (a place's painting may override them)
type BookSize = { w: number; h: number; step: number; pad: number; lift: number }
const BOOK: BookSize = { w: 54, h: 156, step: 62, pad: 26, lift: 160 }
type PileBook = { w: number; h: number; cols: number }
const PILE_BOOK: PileBook = { w: 300, h: 46, cols: 3 }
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
        const a = rescueMedia((sfxCache[src] ||= rescueMedia(new Audio(src))).cloneNode() as HTMLAudioElement)
        a.volume = vol
        a.play().catch(() => {})
    } catch {}
}

// Salt, Jordan: what each basket needs, and where each piece sits in it (fractions of the basket box)
const SALT_NEED = { fish: 5, bread: 2 }
const FISH_AT: [number, number][] = [[0.0, 0], [0.2, 5], [0.4, 0], [0.1, -14], [0.3, -12]]
const BREAD_AT: [number, number][] = [[0.5, -2], [0.38, -20]]
const SALT_STICKER = "feed-the-village"
// Big Mama's Salt lines: what she says when a basket can't take one more (the text shows on screen too)
const SALT_SAYS = {
    needsBread: "That basket has its fish. Now some bread!",
    needsFish: "Now that basket needs some fish!",
    tooManyFish: "That's enough fish for that basket, baby!",
    tooMuchBread: "Save some bread for the other families!",
}
const SALT_VO: Record<string, string> = {
    [SALT_SAYS.needsBread]: "salt-needs-bread",
    [SALT_SAYS.needsFish]: "salt-needs-fish",
    [SALT_SAYS.tooManyFish]: "salt-too-many-fish",
    [SALT_SAYS.tooMuchBread]: "salt-too-much-bread",
}
// Timbuktu: all 66 books, dealt into six piles, five of 12 (7 Old, 5 New) and the last 6 (4 Old, 2 New): a shelf
// holds 7, and the shelves are cleared for each new pile. Sorting them all earns the "All 66 Books" sticker.
const BOOK_SETS: [number, number][] = [[7, 5], [7, 5], [7, 5], [7, 5], [7, 5], [4, 2]]
const BOOK_TOTAL = OLD_TESTAMENT.length + NEW_TESTAMENT.length
const SHELF_HOLDS = 7
const dealBooks = () => {
    const o = shuffle(OLD_TESTAMENT), nt = shuffle(NEW_TESTAMENT)
    let i = 0, j = 0
    return BOOK_SETS.map(([a, b]) => {
        const set = [...o.slice(i, i + a).map((n) => ({ n, t: "old" as const })), ...nt.slice(j, j + b).map((n) => ({ n, t: "new" as const }))]
        i += a
        j += b
        return shuffle(set)
    })
}
// a place's badge: the sticker it earns (into My Stickers, no Halo Points) and the reward the server records
const PLACE_BADGE: Partial<Record<PlaceId, { sticker: string; reward: string; src: string; alt: string }>> = {
    salt: { sticker: SALT_STICKER, reward: "salt_feed_village", src: "halo/sticker-feed-the-village.webp", alt: "The Feed the Village badge: fish and bread in a basket" },
    timbuktu: { sticker: "all-66-books", reward: "timbuktu_all_books", src: "halo/sticker-all-66-books.webp", alt: "The All 66 Books sticker: a bookcase full of Bibles" },
}
const mmss = (ms: number) => {
    const t = Math.floor(ms / 1000)
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`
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
    onBoard,
    bigMama,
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
    onBoard?: () => void // open My Stickers, where a new sticker peels onto the corkboard
    bigMama?: string
}) {
    const vp = useViewport()
    const portrait = vp.w / vp.h < 1.05
    const short = !portrait && vp.h < 520
    // a phone held upright gets the place's tall painting where there is one (its own targets and starting spots)
    const tall = portrait && !!data[id].tall
    const P = useMemo(() => (tall ? { ...data[id], ...data[id].tall } : data[id]), [data, id, tall])

    const [phase, setPhase] = useState<"arrive" | "start" | "play" | "done">(quick ? "start" : "arrive")
    const [round, setRound] = useState(0)
    // Timbuktu: the six piles of books for this game, and which pile is on the table
    const deal = useRef(dealBooks())
    const [bset, setBset] = useState(0)
    const [items, setItems] = useState<Item[]>([])
    const onScreenRef = useRef((l: Item[]) => l)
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
            const pen: Box = P.penBox || [1200, 244, 1600, 470]
            const slots: number[][] = P.penSlots || [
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
            const n = (all: Item[], t: string, k: string, not?: string) => all.filter((o) => o.placed === t && o.kind === k && o.id !== not).length
            return {
                instruction: "Fill each basket with 5 fish and 2 loaves!",
                counterIcon: `${base}places/salt/basket-fish.webp`,
                total: 10,
                targets,
                // never overfilled: a full side says so (no penalty)
                accepts: (it, t, all) => {
                    const k = it.kind as "fish" | "bread"
                    if (n(all, t.id, k, it.id) < SALT_NEED[k]) return true
                    const other = k === "fish" ? "bread" : "fish"
                    return n(all, t.id, other, it.id) < SALT_NEED[other]
                        ? k === "fish" ? SALT_SAYS.needsBread : SALT_SAYS.needsFish
                        : k === "fish" ? SALT_SAYS.tooManyFish : SALT_SAYS.tooMuchBread
                },
                place: (it, t, all) => {
                    const k = it.kind as "fish" | "bread"
                    const i = n(all, t.id, k, it.id)
                    const bw = t.box[2] - t.box[0]
                    const w = bw * (k === "fish" ? 0.52 : 0.46)
                    const h = w * (it.home.h / it.home.w)
                    const [fx, dy] = (k === "fish" ? FISH_AT : BREAD_AT)[i % (k === "fish" ? 5 : 2)]
                    return { x: t.box[0] + bw * fx, y: t.box[1] - h * 0.55 + dy * (bw / 120), w, h }
                },
                count: (all) => targets.filter((t) => n(all, t.id, "fish") >= SALT_NEED.fish && n(all, t.id, "bread") >= SALT_NEED.bread).length,
                done: "You fed the whole village! Jesus fed five thousand people with just five loaves and two fish.",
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
            const bk: BookSize = P.book || BOOK
            // seven to a shelf: a little closer together where the painting's shelf is short
            const step = (box: Box) => Math.min(bk.step, (box[2] - box[0] - bk.pad - bk.w) / (SHELF_HOLDS - 1))
            const slot = (box: Box, i: number) => ({ x: box[0] + bk.pad + i * step(box), y: box[3] - bk.lift })
            const before = deal.current.slice(0, bset).reduce((n, s) => n + s.length, 0)
            return {
                instruction: "Sort the books into the Old and New Testament!",
                counterIcon: "",
                total: BOOK_TOTAL,
                targets: [
                    { id: "old", box: P.old, label: "Old Testament shelf" },
                    { id: "new", box: P.new, label: "New Testament shelf" },
                ],
                accepts: (it, t) => (it.testament === t.id ? true : `Not quite! ${it.label} goes on the other shelf.`),
                place: (it, t, all) => {
                    const i = all.filter((o) => o.placed === t.id && o.id !== it.id).length
                    const p = slot(t.box, i)
                    return { x: p.x, y: p.y, w: bk.w, h: bk.h, lying: false }
                },
                count: (all) => before + all.filter((o) => o.placed).length,
                done: "All 66 books are on their shelves! The Old Testament and the New Testament make one Bible.",
            }
        }
        if (id === "bird-island") {
            // the tall painting has one big nest that all three babies share
            const holds: number = P.nestHolds || 1
            const targets: Target[] = P.nests.map((b: Box, i: number) => ({ id: `nest-${i + 1}`, box: b, label: P.nests.length > 1 ? `Nest ${i + 1}` : "The nest" }))
            return {
                instruction: P.nests.length > 1 ? "Help the baby birds fly home to their nests!" : "Help the baby birds fly home to their nest!",
                counterIcon: `${base}places/bird-island/bird-1.webp`,
                total: 3,
                targets,
                accepts: (it, t, all) => (all.filter((o) => o.placed === t.id && o.id !== it.id).length >= holds ? "That nest is taken. Try another one!" : true),
                place: (it, t, all) => {
                    const nw = t.box[2] - t.box[0], nh = t.box[3] - t.box[1]
                    if (holds > 1) {
                        const i = all.filter((o) => o.placed === t.id && o.id !== it.id).length
                        const w = nw * 0.42
                        const h = w * (it.home.h / it.home.w)
                        const cx = t.box[0] + nw * [0.24, 0.5, 0.76][i % 3]
                        return { x: cx - w / 2, y: t.box[1] + nh * 0.5 - h - (i % 3 === 1 ? 10 : 0), w, h }
                    }
                    const w = nw * 0.58
                    const h = w * (it.home.h / it.home.w)
                    return { x: t.box[0] + (nw - w) / 2, y: t.box[1] + nh * 0.55 - h, w, h }
                },
                count: (all) => all.filter((o) => o.placed).length,
                done: "Every baby bird is home. His eye is on the sparrow, and I know He watches me!",
            }
        }
        // happy-valley: trash in the green bin, recycling (bottle, can, notebook paper) in the blue one
        const bin: Box = P.bin
        const recycle: Box | undefined = P.recycle // (older data has only the one bin: then everything goes in it)
        const into = (b: Box, it: Item) => ({ x: (b[0] + b[2]) / 2 - it.home.w * 0.15, y: b[1] + 10, w: it.home.w * 0.3, h: it.home.h * 0.3, gone: true })
        return {
            instruction: recycle ? "Trash in the green bin, recycling in the blue bin!" : "Clean up Happy Valley!",
            counterIcon: "",
            total: P.litter.length,
            targets: [{ id: "bin", box: bin, label: "The green trash bin" }, ...(recycle ? [{ id: "recycle", box: recycle, label: "The blue recycling bin" }] : [])],
            accepts: (it, t) =>
                !recycle || (it.kind === "recycle") === (t.id === "recycle")
                    ? true
                    : it.kind === "recycle"
                      ? `${it.label} can be made into something new. Put it in the blue recycling bin!`
                      : `${it.label} can’t be recycled. Put it in the green trash bin!`,
            place: (it, t) => into(t.box, it),
            count: (all) => all.filter((o) => o.gone).length,
            done: "Happy Valley is sparkling clean, and the recycling is sorted! That’s what a good neighbor does.",
        }
    }, [id, P, base, bset])

    const makeItems = useCallback((set = 0): Item[] => {
        const mk = (o: Omit<Item, "home" | "placed">): Item => ({ ...o, home: { x: o.x, y: o.y, w: o.w, h: o.h }, placed: null })
        if (id === "baa") return P.sheep.map((s: any) => mk({ id: s.id, kind: "sheep", src: `${base}${s.src}`, x: s.x, y: s.y, w: s.w, h: s.h, label: "Sheep" }))
        if (id === "happy-valley") return P.litter.map((s: any) => mk({ id: s.id, kind: s.recycle ? "recycle" : "litter", src: `${base}${s.src}`, x: s.x, y: s.y, w: s.w, h: s.h, label: LITTER_NAMES[s.id] || (s.recycle ? "Recycling" : "Trash") }))
        if (id === "bird-island") {
            const bath: Box = P.bath
            const xs = [0.2, 0.5, 0.8]
            return P.birds.map((b: any, i: number) => {
                const w = b.w * 0.62, h = b.h * 0.62
                return mk({ id: b.id, kind: "bird", src: `${base}${b.src}`, x: bath[0] + (bath[2] - bath[0]) * xs[i] - w / 2, y: bath[1] + 34 - h, w, h, label: "Baby bird" })
            })
        }
        if (id === "timbuktu") {
            const order = deal.current[set] || []
            const pile: Box = P.pile
            const pb: PileBook = P.pileBook || PILE_BOOK
            const { w, h, cols } = pb
            const cx = P.pileBook ? Array.from({ length: cols }, (_, j) => pile[0] + w / 2 + (j * (pile[2] - pile[0] - w)) / Math.max(1, cols - 1)) : [pile[0] + 170, (pile[0] + pile[2]) / 2, pile[2] - 170]
            return order.map((b, i) => {
                const st = i % cols, lvl = Math.floor(i / cols)
                return mk({ id: `book-${set}-${i}`, kind: "book", label: b.n, testament: b.t, color: BOOK_COLORS[i % BOOK_COLORS.length], x: cx[st] - w / 2 + (lvl % 2 ? 8 : -6), y: pile[3] - 8 - (lvl + 1) * (h - 2), w, h, lying: true })
            })
        }
        return [] // salt: items are taken from the supply baskets
    }, [id, P, base])

    useEffect(() => {
        const pre = id === "baa" ? ["bleat-1", "bleat-2"] : id === "bird-island" ? ["chirp"] : id === "happy-valley" ? ["bin"] : []
        pre.forEach((n) => {
            const a = (sfxCache[`${base}sfx/${n}.m4a`] ||= rescueMedia(new Audio(`${base}sfx/${n}.m4a`)))
            a.preload = "auto"
        })
    }, [id, base])
    useEffect(() => {
        deal.current = dealBooks()
        setBset(0)
        setItems(onScreenRef.current(makeItems()))
        setPhase((p) => (p === "arrive" ? p : "start"))
        setMsg("")
    }, [makeItems])

    // the bus screeches to a stop as it pulls in (it arrives in the first 22% of its 7 s entrance)
    useEffect(() => (quick ? undefined : busSfx(base, "brake", { sound, delay: 950 })), [])
    // Big Mama pulls up and says hello (a place without a recording shows its cloud for a moment)
    useEffect(() => {
        let live = true
        const t0 = Date.now()
        const minMs = quick ? 0 : 4200 // the bus has to arrive and park
        const t = setTimeout(async () => {
            if (ARRIVE_VO[id]) await mamaSay(base, `${id}-arrive`, { sound })
            else await new Promise((r) => setTimeout(r, 5200))
            const left = minMs - (Date.now() - t0)
            if (left > 0) await new Promise((r) => setTimeout(r, left))
            if (live) setPhase((p) => (p === "arrive" ? "start" : p))
            // Salt: how to play ("five fish and two loaves in every basket") while the Play button waits; Play's
            // "Ready, set, GO!" starts the clock (and cuts this short)
            if (live && id === "salt") mamaSay(base, "salt-instr", { sound })
        }, quick ? 0 : 900)
        return () => {
            live = false
            clearTimeout(t)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    useEffect(() => () => mamaStop(), [])

    // landscape: the scene fills the screen (no blurred edges). The plates are wider than most screens, so the crop is
    // centred on the targets (pen, baskets, shelves, nests, bin), which always stay whole; the scene only shrinks below
    // filling the screen when the targets can't fit, and only then does the soft backdrop show above and below
    const keep = useMemo(() => {
        const bs: Box[] = rules.targets.map((t) => t.box)
        Object.values(P).forEach((v: any) => Array.isArray(v) && v.length === 4 && v.every((n: any) => typeof n === "number") && bs.push(v as Box))
        if (!bs.length) return [0, 0, P.w, P.h] as Box
        return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))] as Box
    }, [rules, P])
    const fit = useMemo(() => {
        if (!portrait || tall) {
            const cover = Math.max(vp.w / P.w, vp.h / P.h)
            // the outermost targets may tuck up to 3% of the scene's span under each edge (their boxes have room to spare)
            const s = Math.min(cover, (vp.w - 16) / ((keep[2] - keep[0]) * 0.94))
            const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))
            const x = clamp(vp.w / 2 - ((keep[0] + keep[2]) / 2) * s, vp.w - P.w * s, 0)
            const y = clamp(vp.h * 0.55 - ((keep[1] + keep[3]) / 2) * s, vp.h - P.h * s, 0)
            return { s, x, y, full: s >= cover - 1e-6 }
        }
        const s = vp.w / (P.w * 0.94)
        return { s, x: (vp.w - P.w * s) / 2, y: Math.max(150, vp.h * 0.56 - (P.h * s) / 2), full: false }
    }, [vp.w, vp.h, portrait, tall, P.w, P.h, keep])
    // items that would start off screen are squeezed into the part of their own area that shows (never into a target)
    const onScreen = useCallback(
        (list: Item[]): Item[] => {
            const vx0 = -fit.x / fit.s + 16, vx1 = (vp.w - fit.x) / fit.s - 16
            const loose = list.filter((o) => !o.placed)
            if (!loose.length) return list
            const ix0 = Math.min(...loose.map((o) => o.home.x)), ix1 = Math.max(...loose.map((o) => o.home.x + o.home.w))
            if (ix0 >= vx0 && ix1 <= vx1) return list
            const a = Math.max(ix0, vx0), b = Math.min(ix1, vx1)
            const k = ix1 - ix0 > 0 ? Math.min(1, (b - a) / (ix1 - ix0)) : 1
            return list.map((o) => {
                if (o.placed) return o
                const hx = Math.min(b - o.home.w, Math.max(a, a + (o.home.x - ix0) * k))
                return { ...o, x: o.x + (hx - o.home.x), home: { ...o.home, x: hx } }
            })
        },
        [fit, vp.w]
    )
    onScreenRef.current = onScreen
    const count = rules.count(items)
    // Salt's stopwatch: runs while playing, pauses while the tab is hidden, stops on the tenth basket
    const clock = useRef({ acc: 0, from: 0 })
    const [, setTick] = useState(0)
    const [result, setResult] = useState<{ ms: number; best: boolean; sticker: boolean; points: number } | null>(null)
    const running = id === "salt" && phase === "play" && count < rules.total
    const elapsed = () => clock.current.acc + (clock.current.from ? performance.now() - clock.current.from : 0)
    useEffect(() => {
        if (!running) {
            if (clock.current.from) {
                clock.current.acc += performance.now() - clock.current.from
                clock.current.from = 0
            }
            return
        }
        const go = () => {
            if (document.hidden) {
                if (clock.current.from) (clock.current.acc += performance.now() - clock.current.from), (clock.current.from = 0)
            } else if (!clock.current.from) clock.current.from = performance.now()
            setTick((x) => x + 1)
        }
        go()
        const iv = setInterval(() => setTick((x) => x + 1), 250)
        document.addEventListener("visibilitychange", go)
        return () => {
            clearInterval(iv)
            document.removeEventListener("visibilitychange", go)
        }
    }, [running])
    useEffect(() => {
        if (phase === "play" && count >= rules.total) {
            const ms = elapsed()
            const t = setTimeout(() => {
                setPhase("done")
                ding(dingSrc.replace("ding.mp3", "ding-double.mp3"), sound, 0.6)
                if (id !== "salt") setTimeout(() => mamaSay(base, `${id}-done`, { sound }), quick ? 0 : 700)
                onTrack?.("place_complete", { place: id, round })
                try {
                    const k = playerKey("ss-ft-progress")
                    const p = JSON.parse(localStorage.getItem(k) || "{}")
                    const prev = p.places?.[id]?.best as number | undefined
                    const rec: any = { ...(p.places?.[id] || {}), done: true, at: new Date().toISOString() }
                    let sticker = false
                    if (id === "salt") {
                        // a personal best, kept on the child's profile with the rest of the Field Trip record
                        rec.best = prev ? Math.min(prev, Math.round(ms)) : Math.round(ms)
                    }
                    const badge = PLACE_BADGE[id]
                    setResult({ ms, best: id === "salt" && !!prev && ms < prev, sticker: false, points: 0 })
                    if (badge) {
                        // the badge goes into My Stickers (no Halo Points)
                        const st: string[] = p.stickers || []
                        if (!st.includes(badge.sticker)) {
                            p.stickers = [...st, badge.sticker]
                            sticker = true
                            setResult((r) => (r ? { ...r, sticker: true } : r))
                        }
                        if (earnsOnServer() && PLACE_POINTS[id]?.reward !== badge.reward) grantReward(badge.reward)
                    }
                    p.places = { ...(p.places || {}), [id]: rec }
                    localStorage.setItem(k, JSON.stringify({ halo: 0, stickers: [], done: {}, ...p }))
                    const points = awardPlace(id) // Halo Points the first time (Timbuktu's come with its sticker)
                    if (points) setResult((r) => (r ? { ...r, points } : r))
                    syncFieldTrip()
                    if (sticker) {
                        window.dispatchEvent(new Event("ss-progress-loaded"))
                        fireTympleConfetti()
                    }
                    if (id === "salt") {
                        const best = !!prev && ms < prev
                        setTimeout(async () => {
                            if (!(await mamaSay(base, "salt-done", { sound }))) return
                            if (sticker && !(await mamaSay(base, "salt-badge", { sound }))) return
                            if (best && !(await mamaSay(base, "salt-best", { sound }))) return
                            if (!sticker) mamaSay(base, "salt-again", { sound })
                        }, quick ? 0 : 700)
                    }
                } catch {}
            }, quick ? 200 : 900)
            return () => clearTimeout(t)
        }
    }, [count, phase, rules.total])

    // Timbuktu: a pile sorted with more to come: the shelves clear and the next pile is set down
    useEffect(() => {
        if (id !== "timbuktu" || phase !== "play" || bset >= deal.current.length - 1) return
        const n = deal.current[bset].length
        if (items.filter((o) => o.placed).length < n) return
        setSelected(null)
        setMsg(`${count} of ${BOOK_TOTAL} books sorted! Here come more books.`)
        ding(dingSrc.replace("ding.mp3", "ding-double.mp3"), sound, 0.5)
        mamaReact(base, "yay", { sound, gapMs: 0 })
        const t = setTimeout(() => {
            setBset(bset + 1)
            setItems(onScreen(makeItems(bset + 1)))
        }, quick ? 200 : 1800)
        return () => clearTimeout(t)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, bset, phase])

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
            if (id === "salt" && typeof ok === "string" && SALT_VO[ok]) mamaSay(base, SALT_VO[ok], { sound, ifQuiet: true })
            else mamaReact(base, "try", { sound, gapMs: 8000 })
            if (it.kind === "fish" || it.kind === "bread") {
                itemsRef.current = itemsRef.current.filter((o) => o.id !== itemId)
                setItems((all) => all.filter((o) => o.id !== itemId))
            } else back()
            return
        }
        const p = rules.place(it, t, list)
        itemsRef.current = itemsRef.current.map((o) => (o.id === itemId ? { ...o, ...p, placed: t.id } : o)) // so the next quick tap counts this one
        setItems((all) => all.map((o) => (o.id === itemId ? { ...o, ...p, placed: t.id } : o)))
        setMsg("")
        const filled = rules.count(list.map((o) => (o.id === itemId ? { ...o, placed: t.id } : o)))
        const left = rules.total - filled
        if (id === "salt" && filled > rules.count(list) && left > 0)
            // a basket just filled (the last one has its own line when the game ends)
            mamaSay(base, filled === rules.total / 2 ? "salt-halfway" : left === 1 ? "salt-one-more" : "salt-basket", { sound })
        else if (left > 0 && Math.random() < 0.55) mamaReact(base, "yay", { sound, gapMs: 9000 })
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
        const bk: BookSize = P.book || BOOK
        if (it.kind === "book") setItems((all) => all.map((o) => (o.id === it.id ? { ...o, w: bk.w, h: bk.h, lying: false, x: p.x - bk.w / 2, y: p.y - bk.h / 2 } : o)))
        if (dragInfo.current && it.kind === "book") {
            dragInfo.current.dx = bk.w / 2
            dragInfo.current.dy = bk.h / 2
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
                setMsg(id === "salt" ? `Now tap the baskets that need ${it.kind === "fish" ? "fish" : "bread"}.` : `Now tap a basket for the ${it.kind}.`)
                return
            }
            setItems((all) => all.map((o) => (o.id === d.id ? { ...o, ...o.home, lying: o.kind === "book" ? true : o.lying } : o)))
            setSelected((s) => (s === d.id ? null : d.id))
            setMsg(id === "timbuktu" ? `Tap the shelf for ${it.label}.` : id === "happy-valley" ? `Which bin does ${it.label!.toLowerCase()} go in? Tap it.` : "")
            return
        }
        const p = toPlate(e.clientX, e.clientY)
        tryPlace(d.id, hitTarget(p.x, p.y))
    }
    const tapSeq = useRef(0)
    const tapTarget = (t: Target) => {
        if (selSource) {
            const kind = selSource
            const spr = P[kind]
            const w = spr.w * 0.9, h = spr.h * 0.9
            const box: Box = kind === "fish" ? P.supplyFish : P.supplyBread
            const home = { x: (box[0] + box[2]) / 2 - w / 2, y: box[1] + 20, w, h }
            const nid = `${kind}-${Date.now()}-${++tapSeq.current}`
            const nu: Item = { id: nid, kind, src: `${base}${spr.src}`, ...home, home, placed: null, label: kind }
            const list = [...itemsRef.current, nu]
            itemsRef.current = list // quick repeat taps must see this piece before the next render
            setItems(list)
            if (id !== "salt") setSelSource(null) // Salt: the supply basket stays picked, so a child can keep tapping baskets
            requestAnimationFrame(() => tryPlace(nid, t))
            return
        }
        if (!selected) return
        const id2 = selected
        setSelected(null)
        tryPlace(id2, t)
    }

    const start = () => {
        clock.current = { acc: 0, from: 0 }
        setResult(null)
        setSelSource(null)
        setSelected(null)
        setRound((r) => r + 1)
        deal.current = dealBooks()
        setBset(0)
        setItems(onScreen(makeItems(0)))
        setPhase("play")
        mamaSay(base, id === "salt" ? "salt-go" : `${id}-instr`, { sound })
        onTrack?.("place_start", { place: id })
    }

    // stuck for a while: a gentle word
    useEffect(() => {
        if (phase !== "play") return
        const t = setTimeout(() => mamaReact(base, "try", { sound, gapMs: 15000 }), 22000)
        return () => clearTimeout(t)
    }, [phase, count])

    const hintTo = rules.hint && phase === "play" && !items.some((o) => o.placed) ? rules.hint.to(items) : null
    const anySelected = !!selected || !!selSource
    const instructionTop = portrait ? 84 : short ? 8 : 18

    return (
        <div className={`pg-root ${portrait ? "pg-portrait" : ""} ${short ? "pg-short" : ""}`} style={{ ["--sc-wide" as any]: cssUrl(`${base}ui/simple-cloud-wide.webp`), ["--sc" as any]: cssUrl(`${base}ui/simple-cloud-original.webp`) }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <style>{CSS}</style>
            {!fit.full && <div className="pg-backdrop" style={{ backgroundImage: cssUrl(`${base}${P.plate}`) }} aria-hidden="true" />}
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


                {/* drop targets: visible glow when something is picked up; buttons for tap / keyboard */}
                {phase === "play" &&
                    rules.targets.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            className={`pg-target ${drag || anySelected ? "pg-target-on" : ""}`}
                            aria-label={t.label}
                            tabIndex={anySelected ? 0 : -1}
                            style={{ left: t.box[0], top: t.box[1], width: t.box[2] - t.box[0], height: t.box[3] - t.box[1], ["--d" as any]: `${Math.round(Math.min(Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]), Math.min(t.box[2] - t.box[0], t.box[3] - t.box[1]) * 1.4))}px` }}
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
                                style={{ left: o.x, top: o.y, width: o.w, height: o.h, zIndex: drag === o.id ? 50 : o.placed ? 5 : 10, ["--hit" as any]: `${hitPad}px`, ["--bc" as any]: o.color, ["--ring" as any]: `${Math.round(Math.max(o.w, o.h) * 1.1)}px` }}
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
                                    <span className="pg-book" style={{ background: o.color, ["--sb" as any]: `${o.h * 0.9}px` }}>
                                        <span style={{ fontSize: o.lying ? o.h * 0.54 : o.w * 0.39 }}>{o.label}</span>
                                    </span>
                                ) : (
                                    <img src={o.src} alt="" draggable={false} />
                                )}
                            </button>
                        )
                    })}
                {/* Salt: each basket's fish and bread counts, and a green check once it holds 5 fish and 2 loaves */}
                {id === "salt" &&
                    phase !== "arrive" &&
                    rules.targets.map((t) => {
                        const f = items.filter((o) => o.placed === t.id && o.kind === "fish").length
                        const b = items.filter((o) => o.placed === t.id && o.kind === "bread").length
                        const full = f >= SALT_NEED.fish && b >= SALT_NEED.bread
                        const bw = t.box[2] - t.box[0]
                        // a basket with another just below it (the phone's first row) shows its counts above itself,
                        // so they never cover the baskets of the row underneath
                        const above = rules.targets.some((u) => u !== t && u.box[1] >= t.box[3] - 4 && u.box[1] - t.box[3] < 80 && u.box[0] < t.box[2] && u.box[2] > t.box[0])
                        // baskets side by side with little room between them: one wide pill each would run into the next,
                        // so the counts stack (fish over bread) on the front of the basket instead
                        const gap = Math.min(...rules.targets.filter((u) => u !== t && Math.abs(u.box[1] - t.box[1]) < 40).map((u) => Math.abs((u.box[0] + u.box[2]) / 2 - (t.box[0] + t.box[2]) / 2)), Infinity)
                        const fs = portrait ? bw * 0.2 : Math.max(15, bw * 0.17)
                        const tight = !portrait && !above && gap < fs * 8
                        const tfs = tight ? Math.max(14, Math.min(fs, gap * 0.16)) : fs
                        return (
                            <div key={`c-${t.id}`} className={`pg-tally ${full ? "pg-full" : ""} ${portrait || tight ? "pg-stack" : ""} ${above ? "pg-above" : ""} ${tight ? "pg-onfront" : ""}`} style={{ left: (t.box[0] + t.box[2]) / 2, top: above ? t.box[1] + 6 : tight ? t.box[3] - 4 : t.box[3] - (portrait ? 26 : 6), fontSize: tfs }} aria-hidden="true">
                                <span>
                                    <img src={`${base}${P.fish.src}`} alt="" />
                                    {f}/{SALT_NEED.fish}
                                </span>
                                <span>
                                    <img src={`${base}${P.bread.src}`} alt="" />
                                    {b}/{SALT_NEED.bread}
                                </span>
                                {full && <i className="pg-check" />}
                            </div>
                        )
                    })}
                {/* Baa on a phone: the pen's front rails, drawn over the sheep inside it */}
                {P.penFront && <img className="pg-front" src={`${base}${P.penFront.src}`} alt="" draggable={false} style={{ left: P.penFront.x, top: P.penFront.y, width: P.penFront.w, height: P.penFront.h }} />}
            </div>

            {phase === "arrive" && (
                <>
                    <div className={`pg-bus ${quick ? "" : "pg-bus-go"}`} aria-hidden="true">
                        <img src={`${base}bus/intro-big-mama.webp`} alt="" />
                    </div>
                    <div className="pg-say" role="status">
                        {bigMama && <img src={bigMama} alt="" />}
                        <p>{ARRIVE_TEXT[id]}</p>
                    </div>
                </>
            )}
            {phase === "start" && !(portrait && rotateTip && !tall) && (
                <div className="pg-start">
                    <PlayButton base={base} onClick={start} />
                </div>
            )}
            {phase === "start" && portrait && rotateTip && !tall && (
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
                    {id === "salt" ? (
                        <div className="pg-cloud pg-count pg-stats">
                            <span role="timer" aria-label={`Time ${mmss(elapsed())}`}>
                                <small>Time</small>
                                <b>{mmss(elapsed())}</b>
                            </span>
                            <span aria-label={`${count} of ${rules.total} baskets filled`}>
                                <small>Baskets filled</small>
                                <b>
                                    {count}/{rules.total}
                                </b>
                            </span>
                        </div>
                    ) : (
                        <div className="pg-cloud pg-count" aria-label={`${count} of ${rules.total}`}>
                            {rules.counterIcon ? <img src={rules.counterIcon} alt="" /> : id === "timbuktu" ? <span className="pg-ic-book" /> : <span className="pg-ic-bin" />}
                            <b>
                                {count}/{rules.total}
                            </b>
                        </div>
                    )}
                </div>
            )}

            {phase === "done" && id === "salt" && result && (
                <div className="pg-done pg-fed" role="dialog" aria-label="You fed the village">
                    <div className="pg-badge">
                        <img src={`${base}halo/sticker-feed-the-village.webp`} alt="The Feed the Village badge: fish and bread in a basket" />
                    </div>
                    <h2>You fed the village!</h2>
                    <p className="pg-time-l">Your time</p>
                    <p className="pg-time">{mmss(result.ms)}</p>
                    {result.best && <p className="pg-best">New personal best!</p>}
                    <p className="pg-filled">10 baskets filled!</p>
                    {result.sticker && <p className="pg-stick">You earned the Feed the Village badge!</p>}
                    <div className="pg-row pg-col">
                        {result.sticker && onBoard && (
                            <button type="button" className="pg-btn pg-anton" onClick={onBoard}>
                                Stick it on my board
                            </button>
                        )}
                        <button type="button" className="pg-btn pg-anton" onClick={start}>
                            Play again
                        </button>
                        <button type="button" className="pg-link" onClick={onMap}>
                            Back to World Map
                        </button>
                    </div>
                </div>
            )}
            {phase === "done" && id === "timbuktu" && result && (
                <div className="pg-done pg-fed" role="dialog" aria-label="All 66 books sorted">
                    <div className="pg-badge">
                        <img src={`${base}${PLACE_BADGE.timbuktu!.src}`} alt={PLACE_BADGE.timbuktu!.alt} />
                    </div>
                    <h2>All 66 books!</h2>
                    <p>{rules.done}</p>
                    {result.sticker && result.points ? (
                        <p className="pg-stick">You earned {result.points} Halo Points and the All 66 Books sticker!</p>
                    ) : result.sticker ? (
                        <p className="pg-stick">You earned the All 66 Books sticker!</p>
                    ) : result.points ? (
                        <p className="pg-stick">You earned {result.points} Halo Points!</p>
                    ) : null}
                    <div className="pg-row pg-col">
                        {result.sticker && onBoard && (
                            <button type="button" className="pg-btn pg-anton" onClick={onBoard}>
                                Stick it on my board
                            </button>
                        )}
                        <button type="button" className="pg-btn pg-anton" onClick={start}>
                            Play again
                        </button>
                        <button type="button" className="pg-link" onClick={onMap}>
                            Back to World Map
                        </button>
                    </div>
                </div>
            )}
            {phase === "done" && id !== "salt" && id !== "timbuktu" && (
                <div className="pg-done" role="dialog" aria-label="Well done">
                    <h2>Well done!</h2>
                    <p>{rules.done}</p>
                    {!!result?.points && (
                        <p className="pg-award">
                            <span className="pg-halo">+{result.points}</span>You earned {result.points} Halo Point{result.points > 1 ? "s" : ""}!
                        </p>
                    )}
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

// ---------------------------------------------------------------- Big Mama's welcome at each place
const ARRIVE_TEXT: Record<Exclude<PlaceId, "palmas">, string> = {
    baa: "“Welcome to Baa, England! Baa! You hear that? Even the sheep know where we are!”",
    salt: "“We made it to Salt, Jordan! And we’ve got some hungry neighbors to feed.”",
    timbuktu: "“Welcome to Timbuktu! Big Mama loves a good library, but somebody done mixed up all these books!”",
    "bird-island": "“We’re in Bird Island, China! Oh, look at those precious little baby birds!”",
    "happy-valley": "“Welcome to Happy Valley! Oh, my goodness. Who left all this trash out here?”",
}
// what each piece of Happy Valley litter is (for the gentle "wrong bin" message and screen readers)
const LITTER_NAMES: Record<string, string> = {
    "litter-1": "A used napkin",
    "litter-2": "A soda can",
    "litter-3": "A used napkin",
    "litter-4": "A used napkin",
    "litter-5": "A used plastic cup",
    "litter-6": "Notebook paper",
    "litter-7": "A banana peel",
    "litter-8": "A used napkin",
    "litter-9": "A water bottle",
    "litter-10": "Notebook paper",
}
const ARRIVE_VO: Record<string, boolean> = { baa: true, salt: true, "bird-island": true, "happy-valley": true, timbuktu: true }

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
    onBoard?: () => void // open My Stickers, where a new sticker peels onto the corkboard
    bigMama?: string
}) {
    const data = usePlaces(props.base)
    if (!data || !data[props.id]) return <div className="pg-loading">Loading…</div>
    if (props.id === "palmas") return <PraiseOnTheBeat base={props.base} data={data.palmas} sound={props.sound} quick={props.quick} PlayButton={props.PlayButton} bigMama={props.bigMama} onTrack={props.onTrack} onMap={props.onMap} />
    return <DragPlace {...props} id={props.id} data={data} />
}

const CSS = `
.pg-root{position:absolute;inset:0;overflow:hidden;overflow:clip;background:#55ADE7;touch-action:none}
.pg-backdrop{position:absolute;inset:-40px;background:center/cover no-repeat;filter:blur(18px) brightness(.85) saturate(1.1)}
.pg-stage{position:absolute;left:0;top:0;transform-origin:0 0}
.pg-stage{box-shadow:0 18px 40px rgba(0,0,0,.3)}
.pg-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.pg-front{position:absolute;z-index:6;display:block;pointer-events:none}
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
/* settled items never block a tap on the target under them (the shared nest, the pen) */
.pg-placed{pointer-events:none}
/* picked up (tap to move): a glowing white circle around it */
.pg-sel::after{content:"";position:absolute;left:50%;top:50%;width:calc(var(--ring,100%));aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;
 box-shadow:0 0 0 6px rgba(255,255,255,.95),0 0 30px 10px rgba(255,255,255,.7),inset 0 0 24px 6px rgba(255,255,255,.45)}
.pg-wiggle{animation:pg-wig .45s}
@keyframes pg-wig{25%{transform:translateX(-10px) rotate(-3deg)}75%{transform:translateX(10px) rotate(3deg)}}
.pg-settle img{animation:pg-bounce .6s cubic-bezier(.3,1.6,.5,1)}
@keyframes pg-bounce{0%{transform:scale(1.15)}40%{transform:scale(.92,1.08)}100%{transform:scale(1)}}
.pg-gone{opacity:0;transform:scale(.4)}
.pg-target{position:absolute;border:0;background:transparent;padding:0;pointer-events:none;-webkit-tap-highlight-color:transparent}
/* where it can go: a glowing white circle, round and about the size of the target (--d) */
.pg-target::after{content:"";position:absolute;left:50%;top:50%;width:var(--d);height:var(--d);transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;opacity:0;transition:opacity .2s;
 box-shadow:0 0 0 7px rgba(255,255,255,.95),0 0 38px 12px rgba(255,255,255,.75),inset 0 0 30px 8px rgba(255,255,255,.5)}
.pg-target-on{pointer-events:auto;cursor:pointer}
.pg-target-on::after{opacity:1}
.pg-supply{position:absolute;padding:0;border:0;background:none;cursor:grab;touch-action:none}
.pg-supply img{width:100%;height:100%;display:block;pointer-events:none;filter:drop-shadow(0 10px 8px rgba(0,0,0,.25))}
.pg-hint{position:absolute;pointer-events:none;overflow:visible}
.pg-hint path{fill:none;stroke:#fff;stroke-width:9;stroke-dasharray:22 16;stroke-linecap:round;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));animation:pg-dash 1s linear infinite}
.pg-hint polygon{fill:#fff;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
@keyframes pg-dash{to{stroke-dashoffset:-38}}

/* books: lying covers in the pile, standing spines on the shelf, live text */
.pg-book{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border-radius:6px;box-shadow:inset 0 -6px 0 rgba(0,0,0,.18),inset 0 4px 0 rgba(255,255,255,.18),0 4px 6px rgba(0,0,0,.3);overflow:hidden}
.pg-book::after{content:"";position:absolute;left:8%;right:8%;top:16%;height:3px;background:#E6B23C;box-shadow:0 calc(var(--bh,30px)) 0 #E6B23C}
.pg-book span{position:relative;font:800 25px/1 Nunito,sans-serif;color:#fff8df;white-space:nowrap;text-shadow:0 1px 1px rgba(0,0,0,.4)}
.pg-item:not(.pg-lying) .pg-book span{writing-mode:vertical-rl;transform:rotate(180deg);font-size:21px}
.pg-item:not(.pg-lying) .pg-book::after{left:12%;right:12%;top:6%;box-shadow:0 var(--sb,140px) 0 #E6B23C}

/* clouds */
.pg-top{position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:clamp(34px,4vw,56px);align-items:center;z-index:8;max-width:calc(100vw - 220px);margin-top:clamp(18px,2.6vw,30px)}
/* the simple cloud sits behind the words, larger than them: the words always stay on its solid middle (≤78% wide, ≤52% tall) */
.pg-cloud{position:relative;isolation:isolate;padding:16px 14px;max-width:14em;text-wrap:balance;font:800 clamp(16px,1.7vw,22px)/1.2 Nunito,sans-serif;color:#242222;text-align:center;filter:drop-shadow(0 6px 10px rgba(0,40,90,.22))}
.pg-cloud::before{content:"";position:absolute;inset:-36% -13%;z-index:-1;pointer-events:none;background:var(--sc-wide) center/100% 100% no-repeat}
.pg-count::before{inset:-40% -24%;background-image:var(--sc)}
.pg-instr{animation:pg-pop .4s both}
.pg-count{display:flex;align-items:center;gap:8px;padding:12px 8px;max-width:none}
.pg-count img{height:36px;width:auto}
.pg-count b{font:900 clamp(22px,2.2vw,30px)/1 Nunito,sans-serif;color:#242222}
.pg-ic-book{width:26px;height:32px;border-radius:4px;background:#70257C;box-shadow:inset -5px 0 0 #4a1652}
.pg-ic-bin{width:26px;height:30px;border-radius:3px 3px 6px 6px;background:#008D45;box-shadow:0 -6px 0 -2px #00632f}
@keyframes pg-pop{from{transform:scale(.8);opacity:0}}
.pg-start{position:absolute;left:50%;top:55%;transform:translate(-50%,-50%);z-index:8;animation:pg-pop .5s cubic-bezier(.3,1.5,.5,1) both}
/* arrival: Big Mama's bus pulls up, she says hello from a cloud, then drives on */
.pg-bus{position:absolute;left:12%;bottom:5%;width:min(40vw,520px);z-index:7;transform-origin:50% 100%;pointer-events:none}
.pg-bus img{width:100%;display:block;filter:drop-shadow(0 16px 12px rgba(0,0,0,.35))}
.pg-bus-go{animation:pg-busin 7s cubic-bezier(.25,.6,.3,1) both}
@keyframes pg-busin{0%{transform:translate(70vw,-14vh) scale(.42)}22%{transform:translate(0,0) scale(1)}26%{transform:translate(0,0) rotate(-1.2deg)}30%,100%{transform:translate(0,0) rotate(0)}}
.pg-say{position:absolute;right:max(40px,6vw);top:max(70px,12vh);z-index:8;width:min(440px,80vw);isolation:isolate;display:flex;gap:12px;align-items:center;padding:4px 6px;filter:drop-shadow(0 8px 12px rgba(0,40,90,.25));animation:pg-pop .5s 1.3s both}
.pg-say::before{content:"";position:absolute;inset:-44% -14%;z-index:-1;pointer-events:none;background:var(--sc-wide) center/100% 100% no-repeat}
.pg-say img{width:64px;height:auto;flex:none;filter:drop-shadow(0 3px 4px rgba(0,0,0,.25))}
.pg-say p{margin:0;font:800 clamp(14px,1.45vw,18px)/1.35 Nunito,sans-serif;color:#242222}
.pg-portrait .pg-say{top:auto;bottom:max(110px,16vh);left:12vw;right:12vw;width:auto}
.pg-portrait .pg-bus{left:4%;bottom:auto;top:14%;width:62vw}
.pg-done{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(520px,92vw);background:#FAF5ED;border-radius:34px;padding:26px 26px 22px;text-align:center;box-shadow:0 0 0 10px rgba(255,255,255,.7),0 22px 44px rgba(0,30,70,.35);animation:pg-pop .45s both}
.pg-done h2{margin:0;font:400 clamp(36px,4vw,48px)/1 Anton,Impact,sans-serif;text-transform:uppercase;color:#242222}
.pg-done p{margin:10px 0 14px;font:700 17px/1.4 Nunito,sans-serif;color:#242222}
.pg-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.pg-btn{min-height:50px;padding:0 22px;border-radius:999px;border:3px solid #fff;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,30,70,.28)}
.pg-ghost{background:#fff;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.12)}
.pg-turn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:min(300px,86vw);background:#FAF5ED;border-radius:30px;padding:22px 20px 18px;text-align:center;box-shadow:0 18px 40px rgba(0,30,70,.35)}
.pg-turn p{margin:12px 0 12px;font:800 19px/1.3 Nunito,sans-serif;color:#242222}
.pg-phone{display:block;margin:0 auto;width:44px;height:74px;border-radius:9px;border:5px solid #70257C;animation:pg-turnit 2.4s ease-in-out infinite}
@keyframes pg-turnit{0%,30%{transform:rotate(0)}55%,85%{transform:rotate(-90deg)}100%{transform:rotate(0)}}
.pg-loading{position:absolute;inset:0;display:grid;place-items:center;font:800 20px Nunito,sans-serif;color:#fff}
.pg-portrait .pg-top{flex-direction:column;max-width:calc(100vw - 24px)}
.pg-portrait .pg-cloud{font-size:15px;padding:12px 10px}
.pg-portrait .pg-top{gap:clamp(22px,6vw,34px);margin-top:14px}


/* Salt: the tallies under the baskets, the timer cloud, the completion card */
.pg-tally{position:absolute;z-index:7;transform:translate(-50%,0);display:flex;gap:.35em;align-items:center;padding:.18em .45em;border-radius:999px;background:rgba(250,245,237,.95);box-shadow:0 2px 6px rgba(0,0,0,.25);font-weight:900;font-family:Nunito,sans-serif;line-height:1;color:#242222;white-space:nowrap;pointer-events:none}
.pg-tally span{display:flex;align-items:center;gap:.12em}
.pg-tally.pg-above,.pg-tally.pg-onfront{transform:translate(-50%,-100%)}
.pg-tally.pg-stack{flex-direction:column;gap:.08em;border-radius:.6em;padding:.22em .4em;align-items:flex-start}
.pg-tally img{height:1em;width:auto}
.pg-full{background:#e3f5e9;color:#006b34}
.pg-check{position:absolute;right:-.7em;top:-.9em;width:1.5em;height:1.5em;border-radius:50%;background:#008D45;box-shadow:0 0 0 .15em #fff,0 2px 4px rgba(0,0,0,.3);animation:pg-pop .4s cubic-bezier(.3,1.6,.5,1) both}
.pg-check::after{content:"";position:absolute;left:.5em;top:.28em;width:.36em;height:.7em;border:solid #fff;border-width:0 .17em .17em 0;transform:rotate(42deg)}
.pg-stats{gap:clamp(14px,2vw,26px);padding:12px 14px}
.pg-stats span{display:flex;flex-direction:column;align-items:center;gap:4px}
.pg-stats small{font:900 clamp(10px,1vw,13px)/1 Nunito,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#70257C}
.pg-stats b{font-variant-numeric:tabular-nums}
.pg-fed{padding:20px 26px 18px}
.pg-badge{width:132px;height:132px;margin:-4px auto 6px;border-radius:50%;display:grid;place-items:center;background:#fff3c4;box-shadow:0 0 0 9px #E6B23C,0 6px 16px rgba(0,0,0,.25)}
.pg-badge img{width:86%;height:auto;display:block}
.pg-fed h2{margin-top:10px;color:#70257C;font-size:clamp(30px,3.6vw,42px)}
.pg-fed p{margin:0}
.pg-time-l{margin-top:10px!important;font:900 14px/1 Nunito,sans-serif!important;letter-spacing:.08em;text-transform:uppercase}
.pg-time{font:400 54px/1.05 Anton,Impact,sans-serif!important;color:#70257C!important;font-variant-numeric:tabular-nums}
.pg-best{font:900 18px/1.2 Nunito,sans-serif!important;letter-spacing:.04em;text-transform:uppercase;color:#008D45!important;animation:pg-pop .5s .3s both}
.pg-filled{margin-top:6px!important;font:800 17px/1.3 Nunito,sans-serif!important}
.pg-done p.pg-award{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 14px}
.pg-halo{flex:none;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font:900 18px/1 Nunito,sans-serif;color:#242222;background:radial-gradient(circle,#fff9c4 52%,#FFE600 56%,#E6B23C 70%,transparent 72%)}
.pg-stick{margin-top:4px!important;font:700 14px/1.3 Nunito,sans-serif!important;color:#5e5850!important}
.pg-col{flex-direction:column;align-items:center;margin-top:14px}
.pg-anton{min-width:220px;font:400 24px/1 Anton,Impact,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.pg-link{border:0;background:none;padding:8px;font:900 17px/1 Nunito,sans-serif;color:#70257C;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.pg-portrait .pg-badge{width:104px;height:104px}
.pg-portrait .pg-time{font-size:46px!important}

.pg-short .pg-top{gap:30px;margin-top:12px}
.pg-short .pg-cloud{font-size:13px;padding:8px 8px}
.pg-short .pg-count{padding:6px 4px}
.pg-short .pg-count img{height:22px}
.pg-short .pg-count b{font-size:17px}
.pg-short .pg-ic-book,.pg-short .pg-ic-bin{transform:scale(.7)}
@media (prefers-reduced-motion: reduce){.pg-item{transition:none!important}.pg-dragging img,.pg-settle img,.pg-wiggle,.pg-hint path,.pg-start,.pg-instr,.pg-done,.pg-bus-go,.pg-say{animation:none!important}}
`
