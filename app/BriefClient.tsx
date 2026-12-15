"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import confetti from "canvas-confetti"
import { pullState, pushState } from "@/lib/sync"
import {
  type BriefItem,
  type BriefState,
  type DayLog,
  type DocLink,
  type Slot,
  STATE_KEY,
  dateStr,
  makeId,
  makeSeedState,
  mondayOf,
  normalizeState,
  normalizeUrl,
  parseDate,
  prevDay,
  weekdaysFrom,
} from "@/lib/brief"

// ─── Storage + sync token ─────────────────────────────────────────────────────

const SYNC_TOKEN_KEY = "jft-sync-token" // shared with the classic app

function loadLocal(): BriefState | null {
  try {
    const raw = window.localStorage.getItem(STATE_KEY)
    return raw ? normalizeState(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function saveLocal(state: BriefState) {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state))
  } catch {
    /* storage full or blocked: cloud copy still works */
  }
}

function initSyncToken() {
  let token: string | null = null
  try {
    const url = new URL(window.location.href)
    const fromUrl = url.searchParams.get("syncToken") ?? url.searchParams.get("token")
    const stored = window.localStorage.getItem(SYNC_TOKEN_KEY)
    token = fromUrl?.trim() || stored || makeId()
    if (token !== stored) window.localStorage.setItem(SYNC_TOKEN_KEY, token)
    if (fromUrl) {
      url.searchParams.delete("syncToken")
      url.searchParams.delete("token")
      window.history.replaceState({}, "", url.toString())
    }
  } catch {
    token = token ?? makeId()
  }
  return token
}

// ─── Constants + helpers ──────────────────────────────────────────────────────

// Public-domain paintings from the Art Institute of Chicago, one per weekday (Sun = 0).
// Their IIIF server only serves 843px wide to browsers, and only with no referrer.
const PAINTINGS = [
  { id: "ea5875fc-48ab-037d-3eec-86ccf6e9be60", credit: "Cows in a Pond at Sunset, Sanford Robinson Gifford, 1860" },
  { id: "3192ae4d-ffca-fe91-af12-2ca681f43e13", credit: "York Harbor, Coast of Maine, Martin Johnson Heade, 1877" },
  { id: "4c5abec2-d94f-9afa-b689-de4dc93791f2", credit: "The Coast of Labrador, William Bradford, 1866" },
  { id: "0b66bb30-3170-f7d1-543a-93e02ffe194f", credit: "Landscape, Sunset, George Inness, 1887–89" },
  { id: "5888c23a-635f-396a-117b-2223032c0201", credit: "Coast Scene, Bathers, James McNeill Whistler, 1884–85" },
  { id: "a9546ba5-6191-4e04-e209-d22a10e7d0d7", credit: "After a Summer Shower, George Inness, 1894" },
  { id: "b0effb1c-ff23-bbaa-f809-9fd94e31c1a0", credit: "Cliff Walk at Pourville, Claude Monet, 1882" },
]

const paintingUrl = (id: string, w: number) => `https://www.artic.edu/iiif/2/${id}/full/${w},/0/default.jpg`

const PRACTICE_IDEAS = ["Edit", "Shoot", "Photos", "Music", "Write", "Learn a tool"]

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]

function formatTime(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

function hourLabel(h: number) {
  const suffix = h >= 12 ? "pm" : "am"
  const whole = Math.floor(h)
  const mins = Math.round((h - whole) * 60)
  return `${((whole + 11) % 12) + 1}:${String(mins).padStart(2, "0")}${suffix}`
}

function linkLabel(url: string, docs: DocLink[]) {
  const href = normalizeUrl(url)
  const doc = docs.find((d) => d.url && normalizeUrl(d.url) === href)
  if (doc) return doc.label
  if (href.includes("mail.google.com")) return "Open in Gmail"
  if (href.includes("docs.google.com/spreadsheets")) return "Open in Sheets"
  if (href.includes("docs.google.com")) return "Open in Google Docs"
  if (href.includes("calendar.google.com")) return "Open in Calendar"
  if (href.includes("drive.google.com")) return "Open in Drive"
  try {
    return `Open ${new URL(href).hostname.replace(/^www\./, "")}`
  } catch {
    return "Open link"
  }
}

function celebrate(big = false) {
  confetti({
    particleCount: big ? 170 : 55,
    spread: big ? 110 : 65,
    origin: { y: big ? 0.6 : 0.75 },
    colors: ["#ffc83a", "#e5472d", "#17b3a6", "#4fc0ee", "#ff6fb0", "#5b2a9e"],
    disableForReducedMotion: true,
  })
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function BriefClient() {
  const [state, setState] = useState<BriefState>(() => loadLocal() ?? makeSeedState())
  const [now, setNow] = useState(() => new Date())
  const [sync, setSync] = useState<"syncing" | "synced" | "local">("syncing")
  const tokenRef = useRef("")
  const readyRef = useRef(false)
  const stateRef = useRef(state)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const update = useCallback((fn: (s: BriefState) => BriefState) => {
    setState((prev) => ({ ...fn(prev), updatedAt: new Date().toISOString() }))
  }, [])

  // Pull the cloud copy once; newest wins.
  useEffect(() => {
    const token = initSyncToken()
    tokenRef.current = token
    pullState(token).then(({ ok, state: rawRemote }) => {
      readyRef.current = true
      if (!ok) {
        setSync("local")
        return
      }
      const remote = normalizeState(rawRemote)
      const local = stateRef.current
      if (remote && remote.updatedAt > local.updatedAt) {
        setState(remote)
        setSync("synced")
      } else {
        pushState(token, local).then((pushed) => setSync(pushed ? "synced" : "local"))
      }
    })
  }, [])

  // Save locally on every change; mirror to the cloud shortly after.
  useEffect(() => {
    saveLocal(state)
    if (!readyRef.current || !tokenRef.current) return
    const t = setTimeout(() => {
      pushState(tokenRef.current, state).then((ok) => setSync(ok ? "synced" : "local"))
    }, 800)
    return () => clearTimeout(t)
  }, [state])

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  // ─── Derived ────────────────────────────────────────────────────────────────

  const today = dateStr(now)
  const log: DayLog = state.days[today] ?? { basics: {} }
  const yesterdayNote = state.days[prevDay(today)]?.tomorrow
  const hour = now.getHours() + now.getMinutes() / 60
  const wrapHour = state.wrapHour
  const wrapped = Boolean(log.wrappedAt)
  const weekday = now.toLocaleDateString([], { weekday: "long" })
  const painting = PAINTINGS[now.getDay()]

  const visible = (slot: Slot) => state.items.filter((i) => i.slot === slot && (!i.doneOn || i.doneOn === today))
  const morning = visible("morning")
  const lunch = visible("lunch")
  const pile = state.items.filter((i) => i.slot === "pile" && !i.doneOn)
  const openMorning = morning.filter((i) => !i.doneOn)
  const openLunch = lunch.filter((i) => !i.doneOn)
  const bigThing = morning.find((i) => i.star) ?? morning[0]
  const otherMorning = morning.filter((i) => i.id !== bigThing?.id)

  const monday = mondayOf(today)
  const weekDays = weekdaysFrom(monday)
  const wraps = weekDays.filter((d) => state.days[d]?.wrappedAt).length
  const weekPlan = state.weeks[monday] ?? {}

  const wrapAt = new Date(now)
  wrapAt.setHours(wrapHour, 0, 0, 0)
  const minsLeft = Math.round((wrapAt.getTime() - now.getTime()) / 60000)

  // One italic line, Dia-style.
  const lunchCount = openLunch.length
  const summary = [
    `${openMorning.length ? "One big thing" : "A clear morning"}, ${
      lunchCount ? `${NUMBER_WORDS[lunchCount] ?? lunchCount} quick follow-up${lunchCount === 1 ? "" : "s"}` : "nothing to chase at lunch"
    }, and ${log.practice ? `an afternoon of ${log.practice.toLowerCase()}` : "a wide-open afternoon"}.`,
    wrapped
      ? `You wrapped at ${formatTime(log.wrappedAt!)}. The rest of ${weekday} is yours.`
      : minsLeft > 0
        ? `${weekday} wraps at ${hourLabel(wrapHour).replace(":00", "")}, then it's game time.`
        : `It's past ${hourLabel(wrapHour).replace(":00", "")}. Close it out.`,
  ].join(" ")

  // ─── Mutations ──────────────────────────────────────────────────────────────

  const setLog = (patch: Partial<DayLog>) =>
    update((s) => ({ ...s, days: { ...s.days, [today]: { ...(s.days[today] ?? { basics: {} }), ...patch } } }))

  const patchItem = (id: string, patch: Partial<BriefItem>) =>
    update((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))

  const toggleItem = (item: BriefItem) => {
    const nowDone = !item.doneOn
    patchItem(item.id, { doneOn: nowDone ? today : null })
    if (nowDone) celebrate()
  }

  const addItem = (slot: Slot, text: string) =>
    update((s) => ({ ...s, items: [...s.items, { id: makeId(), text, slot, createdAt: new Date().toISOString() }] }))

  const deleteItem = (id: string) => update((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))

  const wrapDay = () => {
    setLog({ wrappedAt: new Date().toISOString() })
    celebrate(true)
    setTimeout(() => celebrate(true), 350)
  }

  const setWeek = (patch: Partial<typeof weekPlan>) =>
    update((s) => ({ ...s, weeks: { ...s.weeks, [monday]: { ...(s.weeks[monday] ?? {}), ...patch } } }))

  const handlers: ItemHandlers = { docs: state.docs, onToggle: toggleItem, onPatch: patchItem, onDelete: deleteItem }

  // ─── Render ─────────────────────────────────────────────────────────────────

  const dateStamp = now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).toUpperCase()

  return (
    <main className="brief min-h-screen pb-24">
      <span className="side-stamp left" aria-hidden>{dateStamp}</span>
      <span className="side-stamp right" aria-hidden>{formatTime(now)}</span>

      <div className="mx-auto max-w-4xl px-4 pt-4 md:px-6 md:pt-8">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <span className="hand text-2xl leading-none">Just for Today</span>
          <SyncPill status={sync} getToken={() => tokenRef.current} />
        </div>

        {/* Hero */}
        <p className="label mt-5 xl:hidden">
          {dateStamp} · {formatTime(now)}
        </p>
        <figure className="mt-2 xl:mt-6">
          <div className="hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={paintingUrl(painting.id, 843)}
              alt={painting.credit}
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            />
            <div className="hero-title">
              <span className="text-4xl italic md:text-6xl">The</span>
              <span className="text-[3.4rem] font-semibold md:text-[6.5rem]">{weekday} Brief</span>
            </div>
          </div>
          <figcaption className="mt-4 grid gap-2 md:grid-cols-[1.6fr_1fr] md:gap-8">
            <p className="serif text-[1.2rem] italic leading-snug md:text-[1.35rem]">{summary}</p>
            <p className="mono text-[0.68rem] leading-relaxed md:text-right" style={{ color: "#6b6170" }}>
              {painting.credit}. Art Institute of Chicago, public domain.
            </p>
          </figcaption>
        </figure>

        {yesterdayNote && (
          <p className="box mt-5 px-4 py-3" style={{ background: "var(--yellow)" }}>
            <span className="hand mr-2 text-xl">From yesterday-you:</span>
            {yesterdayNote}
          </p>
        )}

        {/* Docs */}
        <DocsStrip docs={state.docs} onChange={(docs) => update((s) => ({ ...s, docs }))} />

        <div className="mt-8 space-y-7">
          {/* Push your work forward */}
          <Panel title="Push your work forward" accent="var(--yellow)" tag="Morning · post-workout">
            {bigThing ? (
              <BigThing item={bigThing} {...handlers} />
            ) : (
              <p className="muted">Nothing set. Pull one thing up from the Dog-Pile, or go straight to practice.</p>
            )}
            {otherMorning.length > 0 && (
              <ul className="mt-4 space-y-3 border-t-2 border-dashed pt-4" style={{ borderColor: "var(--ink)" }}>
                {otherMorning.map((item) => (
                  <ItemRow key={item.id} item={item} {...handlers} />
                ))}
              </ul>
            )}
            <QuickAdd placeholder="Add to the morning…" onAdd={(t) => addItem("morning", t)} />
          </Panel>

          {/* Top to-dos */}
          <Panel
            title="Top to-dos"
            accent="var(--sky)"
            tag="Lunch · cooldown"
            aside={lunch.length ? `${lunch.length - openLunch.length} of ${lunch.length} done` : undefined}
          >
            {lunch.length === 0 && <p className="muted">Inbox zero energy. Nothing to chase.</p>}
            <ul className="space-y-5">
              {lunch.map((item) => (
                <ItemRow key={item.id} item={item} {...handlers} />
              ))}
            </ul>
            <QuickAdd placeholder="Add a follow-up…" onAdd={(t) => addItem("lunch", t)} />
          </Panel>

          {/* Your day */}
          <Panel title="Your day" accent="var(--pink)" tag={wrapped ? "Wrapped" : minsLeft > 0 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m to game time` : "Wrap time"}>
            <Timeline hour={hour} wrapHour={wrapHour} wrapped={wrapped} bigThing={bigThing?.text} lunchCount={openLunch.length} practice={log.practice} />

            <div className="mt-6">
              <p className="label">Free practice · 1:30</p>
              <input
                value={log.practice ?? ""}
                onChange={(e) => setLog({ practice: e.target.value })}
                placeholder="What are you practicing today?"
                className="field mt-2"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {PRACTICE_IDEAS.map((idea) => (
                  <button key={idea} onClick={() => setLog({ practice: idea })} className={`chip ${log.practice === idea ? "on" : ""}`}>
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6">
              <p className="label">The basics · if these are checked, we&apos;re good</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    ["workout", "Worked out"],
                    ["food", "Ate well"],
                    ["work", "Did the work"],
                  ] as const
                ).map(([key, label]) => {
                  const on = Boolean(log.basics[key])
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        const basics = { ...log.basics, [key]: !on }
                        setLog({ basics })
                        if (!on && basics.workout && basics.food && basics.work) celebrate()
                      }}
                      className="btn px-2 text-sm"
                      style={{ background: on ? "var(--teal)" : "#fff", color: on ? "#fff" : "var(--ink)" }}
                    >
                      {on ? "✓ " : ""}
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>

            <WrapBlock
              wrapped={wrapped}
              wrappedAt={log.wrappedAt}
              wrapHour={wrapHour}
              hour={hour}
              tomorrow={log.tomorrow ?? ""}
              onTomorrow={(t) => setLog({ tomorrow: t })}
              onWrap={wrapDay}
              onUnwrap={() => setLog({ wrappedAt: undefined })}
            />
          </Panel>

          {/* Weekly reward */}
          <RewardPanel
            state={state}
            weekDays={weekDays}
            today={today}
            wraps={wraps}
            rewardId={weekPlan.rewardId}
            claimedAt={weekPlan.claimedAt}
            onPick={(id) => setWeek({ rewardId: id, claimedAt: undefined })}
            onClaim={() => {
              setWeek({ claimedAt: new Date().toISOString() })
              celebrate(true)
            }}
            onAddReward={(label) => update((s) => ({ ...s, rewards: [...s.rewards, { id: makeId(), label }] }))}
            onRemoveReward={(id) => update((s) => ({ ...s, rewards: s.rewards.filter((r) => r.id !== id) }))}
          />

          {/* Dog-pile */}
          <DogPile items={pile} {...handlers} onAdd={(t) => addItem("pile", t)} />
        </div>

        <footer className="mt-14 text-center">
          <p className="serif italic">Made for you, by you</p>
          <p className="muted mt-1 text-sm">from your notebook, your docs, and a routine that wraps at {hourLabel(wrapHour).replace(":00", "")}.</p>
          <p className="hand mt-3 text-2xl">With love, from Just for Today</p>
          <a href="/classic" className="mono mt-6 inline-block text-xs underline underline-offset-4" style={{ color: "#6b6170" }}>
            Classic view
          </a>
        </footer>
      </div>
    </main>
  )
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function Panel({
  title,
  tag,
  accent,
  aside,
  children,
}: {
  title: string
  tag?: string
  accent: string
  aside?: string
  children: React.ReactNode
}) {
  return (
    <section className="panel">
      <div>
        <h2 className="panel-title">{title}</h2>
        {tag && (
          <span className="tag mt-3" style={{ background: accent }}>
            {tag}
          </span>
        )}
        {aside && <p className="mono mt-3 text-xs" style={{ color: "#6b6170" }}>{aside}</p>}
      </div>
      <div className="mt-4 min-w-0 md:mt-0">{children}</div>
    </section>
  )
}

interface ItemHandlers {
  docs: DocLink[]
  onToggle: (item: BriefItem) => void
  onPatch: (id: string, patch: Partial<BriefItem>) => void
  onDelete: (id: string) => void
}

function BigThing({ item, ...handlers }: { item: BriefItem } & ItemHandlers) {
  const [editing, setEditing] = useState(false)
  const done = Boolean(item.doneOn)
  return (
    <div>
      <button onClick={() => setEditing((v) => !v)} className="w-full text-left">
        <h3 className={`text-xl font-bold leading-snug md:text-2xl ${done ? "line-through opacity-50" : ""}`}>{item.text}</h3>
      </button>
      {item.note && <p className="muted mt-2 leading-relaxed">{item.note}</p>}
      {item.link && (
        <a href={normalizeUrl(item.link)} target="_blank" rel="noreferrer" className="doc-link mt-2 inline-block text-sm">
          {linkLabel(item.link, handlers.docs)} ↗
        </a>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button onClick={() => handlers.onToggle(item)} className="btn" style={done ? { background: "#fff" } : undefined}>
          {done ? "Undo" : "Done it →"}
        </button>
        {!done && <span className="hand text-xl">first thing, before anything else</span>}
      </div>
      {editing && <ItemEditor item={item} {...handlers} onClose={() => setEditing(false)} />}
    </div>
  )
}

function ItemRow({ item, compact, ...handlers }: { item: BriefItem; compact?: boolean } & ItemHandlers) {
  const [editing, setEditing] = useState(false)
  const done = Boolean(item.doneOn)

  return (
    <li>
      <div className="flex items-start gap-3">
        <button onClick={() => handlers.onToggle(item)} aria-label={done ? "Mark not done" : "Mark done"} className={`check mt-0.5 ${done ? "done" : ""}`}>
          {done ? "✓" : ""}
        </button>
        <div className="min-w-0 flex-1">
          <button onClick={() => setEditing((v) => !v)} className="w-full text-left">
            <span className={`break-words font-semibold ${done ? "line-through opacity-50" : ""}`}>
              {item.star && <span style={{ color: "var(--tomato)" }}>★ </span>}
              {item.text}
            </span>
          </button>
          {!compact && item.note && !done && <p className="muted mt-1 text-[0.95rem] leading-relaxed">{item.note}</p>}
          {item.link && (
            <a href={normalizeUrl(item.link)} target="_blank" rel="noreferrer" className="doc-link mt-1 inline-block text-sm">
              {linkLabel(item.link, handlers.docs)} ↗
            </a>
          )}
        </div>
        {compact && !done && (
          <div className="flex flex-none gap-1.5">
            <button onClick={() => handlers.onPatch(item.id, { slot: "morning" })} className="chip">AM</button>
            <button onClick={() => handlers.onPatch(item.id, { slot: "lunch" })} className="chip">Lunch</button>
          </div>
        )}
      </div>
      {editing && <ItemEditor item={item} {...handlers} onClose={() => setEditing(false)} />}
    </li>
  )
}

function ItemEditor({ item, docs, onPatch, onDelete, onClose }: { item: BriefItem; onClose: () => void } & ItemHandlers) {
  return (
    <div className="box mt-3 space-y-2 p-3" style={{ background: "var(--cream)" }}>
      <input value={item.text} onChange={(e) => onPatch(item.id, { text: e.target.value })} className="field" aria-label="Task" />
      <textarea
        value={item.note ?? ""}
        onChange={(e) => onPatch(item.id, { note: e.target.value || undefined })}
        placeholder="Context: where it stands, who's waiting, what's next"
        rows={2}
        className="field resize-y"
      />
      <div className="grid grid-cols-2 gap-2">
        <input value={item.project ?? ""} onChange={(e) => onPatch(item.id, { project: e.target.value || undefined })} placeholder="Project" className="field" />
        <input value={item.link ?? ""} onChange={(e) => onPatch(item.id, { link: e.target.value || undefined })} placeholder="Link (email, doc…)" className="field" />
      </div>
      {docs.some((d) => d.url) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="label">Attach</span>
          {docs
            .filter((d) => d.url)
            .map((d) => (
              <button key={d.id} onClick={() => onPatch(item.id, { link: d.url })} className="chip">
                {d.label}
              </button>
            ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="label">Move</span>
        {(["morning", "lunch", "pile"] as const).map((slot) => (
          <button
            key={slot}
            disabled={item.slot === slot}
            onClick={() => {
              onPatch(item.id, { slot })
              onClose()
            }}
            className="chip disabled:opacity-40"
          >
            {slot === "morning" ? "Morning" : slot === "lunch" ? "Lunch" : "Dog-Pile"}
          </button>
        ))}
        <button onClick={() => onPatch(item.id, { star: !item.star })} className="chip">
          {item.star ? "Unstar" : "★ Star"}
        </button>
        <span className="flex-1" />
        <button onClick={() => onDelete(item.id)} className="text-sm font-semibold underline" style={{ color: "var(--tomato)" }}>
          Delete
        </button>
        <button onClick={onClose} className="chip on">
          Done
        </button>
      </div>
    </div>
  )
}

function QuickAdd({ placeholder, onAdd }: { placeholder: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState("")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const t = text.trim()
        if (!t) return
        onAdd(t)
        setText("")
      }}
      className="mt-5 flex gap-2"
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="field" />
      {text.trim() && (
        <button type="submit" className="btn py-1.5">
          Add
        </button>
      )}
    </form>
  )
}

function Timeline({
  hour,
  wrapHour,
  wrapped,
  bigThing,
  lunchCount,
  practice,
}: {
  hour: number
  wrapHour: number
  wrapped: boolean
  bigThing?: string
  lunchCount: number
  practice?: string
}) {
  const rows = [
    { at: 9, until: 12, label: "Post-workout", detail: bigThing ?? "The one big thing", color: "var(--yellow)" },
    { at: 12, until: 13.5, label: "Lunch cooldown", detail: lunchCount ? `${lunchCount} follow-up${lunchCount === 1 ? "" : "s"}` : "Eat. Breathe.", color: "var(--sky)" },
    { at: 13.5, until: wrapHour, label: "Free practice", detail: practice || "Reps on the craft", color: "var(--pink)" },
    { at: wrapHour, until: 24, label: "Game time 🎮", detail: wrapped ? "Earned." : "Close the laptop.", color: "var(--teal)" },
  ]
  return (
    <ol className="space-y-2">
      {rows.map((r) => {
        const now = wrapped ? r.at === wrapHour : hour >= r.at && hour < r.until
        const past = !now && (wrapped || hour >= r.until)
        return (
          <li
            key={r.label}
            className="flex items-center gap-3 px-3 py-2"
            style={{
              border: "2px solid var(--ink)",
              borderRadius: 2,
              background: now ? r.color : "#fff",
              boxShadow: now ? "3px 3px 0 var(--ink)" : "none",
              opacity: past ? 0.55 : 1,
            }}
          >
            <span className="mono w-14 flex-none text-sm">{hourLabel(r.at).replace(":00", "").replace("pm", "p").replace("am", "a")}</span>
            <span className="min-w-0 flex-1">
              <span className="font-bold">{r.label}</span>
              <span className="muted block truncate text-sm" style={now ? { color: "var(--ink)" } : undefined}>
                {r.detail}
              </span>
            </span>
            {now && <span className="tag bg-white">Now</span>}
          </li>
        )
      })}
    </ol>
  )
}

function WrapBlock({
  wrapped,
  wrappedAt,
  wrapHour,
  hour,
  tomorrow,
  onTomorrow,
  onWrap,
  onUnwrap,
}: {
  wrapped: boolean
  wrappedAt?: string
  wrapHour: number
  hour: number
  tomorrow: string
  onTomorrow: (t: string) => void
  onWrap: () => void
  onUnwrap: () => void
}) {
  if (wrapped && wrappedAt) {
    const at = new Date(wrappedAt)
    const onTime = at.getHours() + at.getMinutes() / 60 <= wrapHour + 0.25
    return (
      <div className="box mt-6 p-5 text-white" style={{ background: "var(--ink)", boxShadow: "5px 5px 0 var(--yellow)" }}>
        <p className="label" style={{ color: "var(--yellow)" }}>Wrapped {formatTime(wrappedAt)}</p>
        <p className="serif mt-1 text-4xl italic">Game time. 🎮</p>
        <p className="mt-2 opacity-80">{onTime ? "On time. You earned this one." : "Done is done. Enjoy the rest of the day."}</p>
        {tomorrow && <p className="mt-2 text-sm opacity-60">Tomorrow-you will see: “{tomorrow}”</p>}
        <button onClick={onUnwrap} className="mono mt-4 text-xs underline underline-offset-4 opacity-50 hover:opacity-90">
          Not done yet? Unwrap
        </button>
      </div>
    )
  }
  return (
    <div className="mt-6">
      <p className="label">Wrap · {hourLabel(wrapHour)}</p>
      <input value={tomorrow} onChange={(e) => onTomorrow(e.target.value)} placeholder="One line for tomorrow-you (optional)" className="field mt-2" />
      <button onClick={onWrap} className="btn mt-3 w-full py-3.5 text-lg" style={{ background: "var(--teal)", color: "#fff" }}>
        {hour >= wrapHour ? "Wrap the day → Game time" : "Wrap early → Game time"}
      </button>
    </div>
  )
}

function RewardPanel({
  state,
  weekDays,
  today,
  wraps,
  rewardId,
  claimedAt,
  onPick,
  onClaim,
  onAddReward,
  onRemoveReward,
}: {
  state: BriefState
  weekDays: string[]
  today: string
  wraps: number
  rewardId?: string
  claimedAt?: string
  onPick: (id: string) => void
  onClaim: () => void
  onAddReward: (label: string) => void
  onRemoveReward: (id: string) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [newReward, setNewReward] = useState("")
  const reward = state.rewards.find((r) => r.id === rewardId)
  const earned = wraps >= state.weeklyGoal
  const showMenu = !reward || choosing

  return (
    <Panel title="This week's reward" accent="var(--tomato)" tag={`Wrap ${state.weeklyGoal} of 5`}>
      {reward && !choosing && (
        <>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-2xl font-extrabold leading-tight md:text-3xl">{reward.label}</h3>
            <button onClick={() => setChoosing(true)} className="chip flex-none">
              Change
            </button>
          </div>
          <div className="mt-4 flex gap-2">
            {weekDays.map((d) => {
              const did = Boolean(state.days[d]?.wrappedAt)
              const isToday = d === today
              return (
                <div key={d} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className="flex h-10 w-full items-center justify-center font-bold text-white"
                    style={{
                      border: `2px ${isToday && !did ? "dashed" : "solid"} var(--ink)`,
                      borderRadius: 2,
                      background: did ? "var(--tomato)" : "#fff",
                      boxShadow: did ? "2px 2px 0 var(--ink)" : "none",
                    }}
                  >
                    {did ? "✓" : ""}
                  </div>
                  <span className={`mono text-[0.68rem] ${isToday ? "font-bold" : ""}`}>{parseDate(d).toLocaleDateString([], { weekday: "short" })}</span>
                </div>
              )
            })}
          </div>
          <p className="mt-3 font-medium">
            {claimedAt
              ? `Claimed ${new Date(claimedAt).toLocaleDateString([], { weekday: "long" })}. Enjoy it.`
              : earned
                ? "Earned. Book it."
                : `${wraps} of ${state.weeklyGoal} wrapped. ${state.weeklyGoal - wraps} to go.`}
          </p>
          {earned && !claimedAt && (
            <button onClick={onClaim} className="btn mt-3 w-full py-3" style={{ background: "var(--tomato)", color: "#fff" }}>
              Claim it: {reward.label}
            </button>
          )}
        </>
      )}

      {showMenu && (
        <div>
          <p className="hand text-2xl leading-tight">Pick your prize for the week:</p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {state.rewards.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1">
                <button
                  onClick={() => {
                    onPick(r.id)
                    setChoosing(false)
                  }}
                  className="btn py-2 text-sm"
                  style={{ background: r.id === rewardId ? "var(--tomato)" : "#fff", color: r.id === rewardId ? "#fff" : "var(--ink)" }}
                >
                  {r.label}
                </button>
                {editing && (
                  <button onClick={() => onRemoveReward(r.id)} aria-label={`Remove ${r.label}`} className="px-1 text-lg font-bold" style={{ color: "var(--tomato)" }}>
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (newReward.trim()) onAddReward(newReward.trim())
              setNewReward("")
            }}
            className="mt-4 flex items-center gap-2"
          >
            <input value={newReward} onChange={(e) => setNewReward(e.target.value)} placeholder="Add a reward…" className="field" />
            <button type="button" onClick={() => setEditing((v) => !v)} className="chip flex-none">
              {editing ? "Done" : "Edit"}
            </button>
          </form>
        </div>
      )}
    </Panel>
  )
}

function DogPile({ items, onAdd, ...handlers }: { items: BriefItem[]; onAdd: (t: string) => void } & ItemHandlers) {
  const [open, setOpen] = useState(false)
  const groups = useMemo(() => {
    const map = new Map<string, BriefItem[]>()
    items.forEach((i) => {
      const key = i.project?.trim() || "Loose ends"
      map.set(key, [...(map.get(key) ?? []), i])
    })
    return [...map.entries()]
  }, [items])

  return (
    <section className="box p-4 md:p-5" style={{ background: "var(--cream)", boxShadow: "5px 5px 0 var(--ink)" }}>
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
        <span>
          <span className="panel-title">The Dog-Pile</span>
          <span className="muted ml-2 hidden text-sm sm:inline">everything unfinished, out of sight</span>
        </span>
        <span className="chip flex-none" style={{ background: "var(--purple)", color: "#fff" }}>
          {items.length} {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div className="mt-4 space-y-5">
          {groups.map(([name, group]) => (
            <div key={name}>
              <p className="label">{name}</p>
              <ul className="mt-2 space-y-3">
                {group.map((item) => (
                  <ItemRow key={item.id} item={item} compact {...handlers} />
                ))}
              </ul>
            </div>
          ))}
          <QuickAdd placeholder="Toss something on the pile…" onAdd={onAdd} />
        </div>
      )}
    </section>
  )
}

function DocsStrip({ docs, onChange }: { docs: DocLink[]; onChange: (docs: DocLink[]) => void }) {
  const [editing, setEditing] = useState(false)
  const patch = (id: string, p: Partial<DocLink>) => onChange(docs.map((d) => (d.id === id ? { ...d, ...p } : d)))
  const missing = docs.some((d) => !d.url)

  return (
    <section className="mt-7">
      <div className="flex items-center gap-3">
        <p className="label">Your docs</p>
        <button onClick={() => setEditing((v) => !v)} className="mono text-xs underline underline-offset-4" style={{ color: "#6b6170" }}>
          {editing ? "done" : missing ? "add links" : "edit"}
        </button>
      </div>
      {editing ? (
        <div className="box mt-2 space-y-2 p-3">
          {docs.map((d) => (
            <div key={d.id} className="flex items-center gap-2">
              <input value={d.label} onChange={(e) => patch(d.id, { label: e.target.value })} className="field" aria-label="Doc name" />
              <input value={d.url} onChange={(e) => patch(d.id, { url: e.target.value })} placeholder="Paste link" className="field" aria-label="Doc link" />
              <button onClick={() => onChange(docs.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.label}`} className="px-1 text-lg font-bold" style={{ color: "var(--tomato)" }}>
                ×
              </button>
            </div>
          ))}
          <button onClick={() => onChange([...docs, { id: makeId(), label: "New doc", url: "" }])} className="chip">
            + Add doc
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2.5">
          {docs.map((d) =>
            d.url ? (
              <a key={d.id} href={normalizeUrl(d.url)} target="_blank" rel="noreferrer" className="btn py-2 text-sm" style={{ background: "#fff" }}>
                {d.label} ↗
              </a>
            ) : (
              <button
                key={d.id}
                onClick={() => setEditing(true)}
                className="px-3 py-2 text-sm font-semibold"
                style={{ border: "2px dashed var(--ink)", borderRadius: 2, color: "#6b6170" }}
              >
                + {d.label}
              </button>
            )
          )}
        </div>
      )}
    </section>
  )
}

function SyncPill({ status, getToken }: { status: "syncing" | "synced" | "local"; getToken: () => string }) {
  const [copied, setCopied] = useState(false)
  const label = status === "syncing" ? "Syncing…" : status === "synced" ? "☁ Synced" : "Saved on this device"
  return (
    <button
      onClick={() => {
        const token = getToken()
        if (!token) return
        const url = `${window.location.origin}/?syncToken=${encodeURIComponent(token)}`
        navigator.clipboard?.writeText(url).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        })
      }}
      title="Copy a link that opens this same brief on another device"
      className="chip"
      style={{ background: status === "synced" ? "var(--teal)" : "#fff", color: status === "synced" ? "#fff" : "var(--ink)" }}
    >
      {copied ? "Link copied: open it on your phone" : label}
    </button>
  )
}
