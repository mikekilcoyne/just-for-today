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

// ─── Small helpers ────────────────────────────────────────────────────────────

const BLOCKS = {
  morning: { label: "Morning", sub: "Post-workout", hint: "The one big thing. Do it first.", color: "#d97706" },
  lunch: { label: "Lunch", sub: "Cooldown", hint: "Emails, follow-ups, quick admin.", color: "#0284c7" },
  afternoon: { label: "Afternoon", sub: "Free practice", hint: "Reps on the craft. No to-dos.", color: "#7c3aed" },
  wrap: { label: "3:00", sub: "Wrap", hint: "Close the laptop. Go play.", color: "#059669" },
} as const

type Phase = keyof typeof BLOCKS

const PRACTICE_IDEAS = ["Edit", "Shoot", "Photos", "Music", "Write", "Learn a tool"]

function formatTime(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

function listify(parts: string[]) {
  if (parts.length <= 1) return parts.join("")
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`
}

function shortText(text: string) {
  const cut = text.split(" — ")[0]
  return cut.length > 48 ? `${cut.slice(0, 45)}…` : cut
}

function hourLabel(h: number) {
  const suffix = h >= 12 ? "pm" : "am"
  return `${((h + 11) % 12) + 1}:00${suffix}`
}

function celebrate(big = false) {
  confetti({
    particleCount: big ? 160 : 50,
    spread: big ? 100 : 60,
    origin: { y: big ? 0.6 : 0.75 },
    colors: ["#d97706", "#0284c7", "#7c3aed", "#059669", "#f43f5e"],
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
  const phase: Phase = wrapped || hour >= wrapHour ? "wrap" : hour < 12 ? "morning" : hour < 13.5 ? "lunch" : "afternoon"

  const visible = (slot: Slot) =>
    state.items.filter((i) => i.slot === slot && (!i.doneOn || i.doneOn === today))
  const morning = visible("morning")
  const lunch = visible("lunch")
  const pile = state.items.filter((i) => i.slot === "pile" && !i.doneOn)
  const openMorning = morning.filter((i) => !i.doneOn)
  const openLunch = lunch.filter((i) => !i.doneOn)
  const doneToday = state.items.filter((i) => i.doneOn === today).length

  const monday = mondayOf(today)
  const weekDays = weekdaysFrom(monday)
  const wraps = weekDays.filter((d) => state.days[d]?.wrappedAt).length
  const weekPlan = state.weeks[monday] ?? {}
  const reward = state.rewards.find((r) => r.id === weekPlan.rewardId)

  const wrapAt = new Date(now)
  wrapAt.setHours(wrapHour, 0, 0, 0)
  const minsLeft = Math.round((wrapAt.getTime() - now.getTime()) / 60000)

  const greeting =
    wrapped ? `Nice work, ${state.name}.` :
    hour < 12 ? `Good morning, ${state.name}.` :
    hour < wrapHour ? `Good afternoon, ${state.name}.` :
    `It's past ${hourLabel(wrapHour).replace(":00", "")}, ${state.name}.`

  const briefLines: string[] = []
  {
    const lines = briefLines
    if (openMorning.length) lines.push(`Post-workout, you're on ${listify(openMorning.map((i) => shortText(i.text)))}.`)
    else lines.push("The morning block is clear. Pull one thing from the Dog-Pile, or go straight to practice.")
    if (openLunch.length) lines.push(`At lunch, ${openLunch.length === 1 ? "one quick one" : `${openLunch.length} quick ones`}: ${listify(openLunch.map((i) => shortText(i.text)))}.`)
    lines.push(log.practice ? `Afternoon is free practice: ${log.practice.toLowerCase()}.` : "Afternoon is free practice.")
    if (wrapped) lines.push(`Wrapped at ${formatTime(log.wrappedAt!)}. The rest of the day is yours.`)
    else lines.push(`Wrap by ${hourLabel(wrapHour)} and it's game time.`)
    if (reward) lines.push(`${wraps} of ${state.weeklyGoal} wraps this week toward ${reward.label}.`)
  }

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

  const addItem = (slot: Slot, text: string, project?: string) =>
    update((s) => ({
      ...s,
      items: [...s.items, { id: makeId(), text, slot, project, createdAt: new Date().toISOString() }],
    }))

  const deleteItem = (id: string) => update((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))

  const wrapDay = () => {
    setLog({ wrappedAt: new Date().toISOString() })
    celebrate(true)
    setTimeout(() => celebrate(true), 350)
  }

  const setWeek = (patch: Partial<typeof weekPlan>) =>
    update((s) => ({ ...s, weeks: { ...s.weeks, [monday]: { ...(s.weeks[monday] ?? {}), ...patch } } }))

  const itemProps = { today, docs: state.docs, onToggle: toggleItem, onPatch: patchItem, onDelete: deleteItem }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <main className="brief min-h-screen pb-24">
      <div className="mx-auto max-w-xl px-4 pt-5 md:pt-10">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <span className="brief-label">Just for Today</span>
          <SyncPill status={sync} getToken={() => tokenRef.current} />
        </div>

        {/* The brief */}
        <header className="mt-8 md:mt-12">
          <p className="brief-label">
            {parseDate(today).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })} · The Daily Brief
          </p>
          <h1 className="brief-display mt-3 text-[2.6rem] leading-[1.05] md:text-[3.25rem]">{greeting}</h1>
          <div className="mt-5 space-y-2 text-[1.06rem] leading-relaxed text-stone-700">
            {briefLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {yesterdayNote && (
            <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span className="brief-label mr-2 text-amber-700">From yesterday-you</span>
              {yesterdayNote}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <ClockPill wrapped={wrapped} wrappedAt={log.wrappedAt} minsLeft={minsLeft} wrapHour={wrapHour} />
            {doneToday > 0 && <span className="pill bg-white text-stone-600">✓ {doneToday} done today</span>}
          </div>
        </header>

        {/* The basics */}
        <Card className="mt-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="brief-heading">The basics</h2>
            <span className="text-xs text-stone-400">If these are checked, we&apos;re good.</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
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
                  className={`rounded-2xl border px-2 py-3 text-sm font-medium transition ${
                    on ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {label}
                </button>
              )
            })}
          </div>
        </Card>

        {/* Morning */}
        <BlockCard phase="morning" active={phase === "morning"} count={`${morning.length - openMorning.length}/${morning.length}`}>
          <ItemList items={morning} {...itemProps} />
          <QuickAdd placeholder="Add to the morning…" onAdd={(t) => addItem("morning", t)} />
        </BlockCard>

        {/* Lunch */}
        <BlockCard phase="lunch" active={phase === "lunch"} count={`${lunch.length - openLunch.length}/${lunch.length}`}>
          <ItemList items={lunch} {...itemProps} />
          <QuickAdd placeholder="Add a follow-up…" onAdd={(t) => addItem("lunch", t)} />
        </BlockCard>

        {/* Afternoon */}
        <BlockCard phase="afternoon" active={phase === "afternoon"}>
          <input
            value={log.practice ?? ""}
            onChange={(e) => setLog({ practice: e.target.value })}
            placeholder="What are you practicing today?"
            className="field"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRACTICE_IDEAS.map((idea) => (
              <button key={idea} onClick={() => setLog({ practice: idea })} className="chip">
                {idea}
              </button>
            ))}
          </div>
        </BlockCard>

        {/* Wrap */}
        <WrapCard
          active={phase === "wrap"}
          wrapped={wrapped}
          wrappedAt={log.wrappedAt}
          wrapHour={wrapHour}
          hour={hour}
          tomorrow={log.tomorrow ?? ""}
          onTomorrow={(t) => setLog({ tomorrow: t })}
          onWrap={wrapDay}
          onUnwrap={() => setLog({ wrappedAt: undefined })}
        />

        {/* Weekly reward */}
        <RewardCard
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
        <DogPile items={pile} {...itemProps} onAdd={(t) => addItem("pile", t)} />

        {/* Shared docs */}
        <DocsCard
          docs={state.docs}
          onChange={(docs) => update((s) => ({ ...s, docs }))}
        />

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-400">
          <span>Develop the practice. Wrap by {hourLabel(wrapHour)}. Celebrate.</span>
          <a href="/classic" className="underline decoration-stone-300 underline-offset-4 hover:text-stone-600">
            Classic view
          </a>
        </footer>
      </div>
    </main>
  )
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function Card({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`card ${className}`} style={style}>
      {children}
    </section>
  )
}

function BlockCard({ phase, active, count, children }: { phase: Phase; active: boolean; count?: string; children: React.ReactNode }) {
  const b = BLOCKS[phase]
  return (
    <Card className="mt-4" style={active ? { borderColor: b.color, boxShadow: `0 0 0 3px ${b.color}1f, var(--shadow-soft)` } : undefined}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="brief-label flex items-center gap-2" style={{ color: b.color }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: b.color }} />
            {b.label} · {b.sub}
            {active && <span className="rounded-full px-2 py-0.5 text-[0.65rem] text-white" style={{ background: b.color }}>Now</span>}
          </p>
          <p className="mt-1 text-sm text-stone-500">{b.hint}</p>
        </div>
        {count && count !== "0/0" && <span className="text-xs tabular-nums text-stone-400">{count}</span>}
      </div>
      <div className="mt-3">{children}</div>
    </Card>
  )
}

interface ItemHandlers {
  today: string
  docs: DocLink[]
  onToggle: (item: BriefItem) => void
  onPatch: (id: string, patch: Partial<BriefItem>) => void
  onDelete: (id: string) => void
}

function ItemList({ items, ...handlers }: { items: BriefItem[] } & ItemHandlers) {
  if (!items.length) return null
  return (
    <ul className="divide-y divide-stone-100">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} {...handlers} />
      ))}
    </ul>
  )
}

function ItemRow({ item, docs, onToggle, onPatch, onDelete, compact }: { item: BriefItem; compact?: boolean } & ItemHandlers) {
  const [open, setOpen] = useState(false)
  const done = Boolean(item.doneOn)
  const href = item.link ? normalizeUrl(item.link) : ""
  const linkedDoc = docs.find((d) => d.url && normalizeUrl(d.url) === href)

  return (
    <li className="py-2.5">
      <div className="flex items-start gap-3">
        <button
          onClick={() => onToggle(item)}
          aria-label={done ? "Mark not done" : "Mark done"}
          className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full border-2 text-xs transition ${
            done ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-300 hover:border-emerald-500"
          }`}
        >
          {done ? "✓" : ""}
        </button>
        <div className="min-w-0 flex-1">
          <button onClick={() => setOpen((v) => !v)} className="w-full text-left">
            <span className={`break-words ${done ? "text-stone-400 line-through" : "text-stone-800"}`}>
              {item.star && <span className="mr-1 text-amber-500">★</span>}
              {item.text}
            </span>
          </button>
          {(item.project || href) && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              {item.project && !compact && <span className="text-stone-400">{item.project}</span>}
              {href && (
                <a href={href} target="_blank" rel="noreferrer" className="font-medium text-sky-700 hover:underline">
                  {linkedDoc ? linkedDoc.label : "Open link"} ↗
                </a>
              )}
            </div>
          )}
        </div>
        {compact && !done && (
          <div className="flex flex-none gap-1">
            <button onClick={() => onPatch(item.id, { slot: "morning" })} className="chip">AM</button>
            <button onClick={() => onPatch(item.id, { slot: "lunch" })} className="chip">Lunch</button>
          </div>
        )}
      </div>

      {open && (
        <div className="ml-9 mt-3 space-y-2 rounded-2xl bg-stone-50 p-3">
          <input value={item.text} onChange={(e) => onPatch(item.id, { text: e.target.value })} className="field" aria-label="Task" />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={item.project ?? ""}
              onChange={(e) => onPatch(item.id, { project: e.target.value || undefined })}
              placeholder="Project"
              className="field"
            />
            <input
              value={item.link ?? ""}
              onChange={(e) => onPatch(item.id, { link: e.target.value || undefined })}
              placeholder="Link to a doc…"
              className="field"
            />
          </div>
          {docs.some((d) => d.url) && (
            <div className="flex flex-wrap gap-1.5">
              <span className="self-center text-xs text-stone-400">Attach:</span>
              {docs
                .filter((d) => d.url)
                .map((d) => (
                  <button key={d.id} onClick={() => onPatch(item.id, { link: d.url })} className="chip">
                    {d.label}
                  </button>
                ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-stone-400">Move to:</span>
            {(["morning", "lunch", "pile"] as const).map((slot) => (
              <button
                key={slot}
                disabled={item.slot === slot}
                onClick={() => {
                  onPatch(item.id, { slot })
                  setOpen(false)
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
            <button onClick={() => onDelete(item.id)} className="text-xs text-rose-600 hover:underline">
              Delete
            </button>
            <button onClick={() => setOpen(false)} className="text-xs font-medium text-stone-700 hover:underline">
              Done
            </button>
          </div>
        </div>
      )}
    </li>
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
      className="mt-2 flex gap-2"
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="field" />
      {text.trim() && (
        <button type="submit" className="rounded-xl bg-stone-900 px-3 text-sm font-medium text-white">
          Add
        </button>
      )}
    </form>
  )
}

function ClockPill({ wrapped, wrappedAt, minsLeft, wrapHour }: { wrapped: boolean; wrappedAt?: string; minsLeft: number; wrapHour: number }) {
  if (wrapped && wrappedAt) return <span className="pill bg-emerald-600 text-white">🎮 Game time · wrapped {formatTime(wrappedAt)}</span>
  if (minsLeft <= 0) return <span className="pill bg-stone-900 text-white">Past {hourLabel(wrapHour)} · time to wrap</span>
  const h = Math.floor(minsLeft / 60)
  const m = minsLeft % 60
  return (
    <span className="pill bg-white text-stone-700">
      ⏱ {h > 0 ? `${h}h ` : ""}
      {m}m until game time
    </span>
  )
}

function WrapCard({
  active,
  wrapped,
  wrappedAt,
  wrapHour,
  hour,
  tomorrow,
  onTomorrow,
  onWrap,
  onUnwrap,
}: {
  active: boolean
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
    const onTime = new Date(wrappedAt).getHours() < wrapHour || (new Date(wrappedAt).getHours() === wrapHour && new Date(wrappedAt).getMinutes() <= 15)
    return (
      <section className="card mt-4 border-transparent bg-stone-900 text-white">
        <p className="brief-label text-emerald-300">{BLOCKS.wrap.label} · Wrapped {formatTime(wrappedAt)}</p>
        <h2 className="brief-display mt-2 text-3xl">🎮 Game time.</h2>
        <p className="mt-2 text-stone-300">
          {onTime ? "On time. You earned this one." : "Done is done. Go enjoy the rest of the day."}
        </p>
        {tomorrow && <p className="mt-3 text-sm text-stone-400">Tomorrow-you will see: “{tomorrow}”</p>}
        <button onClick={onUnwrap} className="mt-4 text-xs text-stone-500 underline underline-offset-4 hover:text-stone-300">
          Not done yet? Unwrap
        </button>
      </section>
    )
  }
  return (
    <BlockCard phase="wrap" active={active}>
      <input
        value={tomorrow}
        onChange={(e) => onTomorrow(e.target.value)}
        placeholder="One line for tomorrow-you (optional)"
        className="field"
      />
      <button
        onClick={onWrap}
        className="mt-3 w-full rounded-2xl bg-emerald-600 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700"
      >
        {hour >= wrapHour ? "Wrap the day → Game time" : "Wrap early → Game time"}
      </button>
    </BlockCard>
  )
}

function RewardCard({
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
    <Card className="mt-8" style={{ background: "linear-gradient(160deg, #fff7ed 0%, #ffffff 55%)" }}>
      <p className="brief-label text-orange-700">This week&apos;s reward</p>
      {reward && !choosing ? (
        <>
          <div className="mt-2 flex items-start justify-between gap-3">
            <h2 className="brief-display text-2xl md:text-3xl">{reward.label}</h2>
            <button onClick={() => setChoosing(true)} className="mt-1 flex-none text-xs text-stone-400 underline underline-offset-4">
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
                    className={`h-9 w-full rounded-xl border-2 ${
                      did ? "border-emerald-600 bg-emerald-600" : isToday ? "border-dashed border-stone-400" : "border-stone-200 bg-white"
                    }`}
                  />
                  <span className={`text-[0.7rem] ${isToday ? "font-semibold text-stone-700" : "text-stone-400"}`}>
                    {parseDate(d).toLocaleDateString([], { weekday: "short" })}
                  </span>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-sm text-stone-600">
            {claimedAt
              ? `Claimed ${new Date(claimedAt).toLocaleDateString([], { weekday: "long" })}. Enjoy it.`
              : earned
                ? "Earned. Book it."
                : `${wraps} of ${state.weeklyGoal} wrapped days. ${state.weeklyGoal - wraps} to go.`}
          </p>
          {earned && !claimedAt && (
            <button onClick={onClaim} className="mt-3 w-full rounded-2xl bg-orange-600 py-3 font-semibold text-white hover:bg-orange-700">
              Claim {reward.label}
            </button>
          )}
        </>
      ) : null}

      {showMenu && (
        <div className="mt-3">
          <p className="text-sm text-stone-600">
            Wrap {state.weeklyGoal} of 5 weekdays and it&apos;s yours. Pick one:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.rewards.map((r) => (
              <span key={r.id} className="inline-flex items-center">
                <button
                  onClick={() => {
                    onPick(r.id)
                    setChoosing(false)
                  }}
                  className={`rounded-full border px-3.5 py-2 text-sm transition ${
                    r.id === rewardId ? "border-orange-600 bg-orange-600 text-white" : "border-orange-200 bg-white text-stone-700 hover:border-orange-400"
                  }`}
                >
                  {r.label}
                </button>
                {editing && (
                  <button onClick={() => onRemoveReward(r.id)} aria-label={`Remove ${r.label}`} className="ml-1 text-sm text-stone-400 hover:text-rose-600">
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
            className="mt-3 flex items-center gap-2"
          >
            <input value={newReward} onChange={(e) => setNewReward(e.target.value)} placeholder="Add a reward…" className="field" />
            <button type="button" onClick={() => setEditing((v) => !v)} className="flex-none text-xs text-stone-400 underline underline-offset-4">
              {editing ? "Done" : "Edit"}
            </button>
          </form>
        </div>
      )}
    </Card>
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
    <Card className="mt-4">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-start justify-between gap-3 text-left">
        <div>
          <h2 className="brief-heading">The Dog-Pile</h2>
          <p className="mt-1 text-sm text-stone-500">
            Everything unfinished, out of sight until you want it.{" "}
            <span className="text-stone-400">{groups.map(([name]) => name).join(" · ")}</span>
          </p>
        </div>
        <span className="flex-none rounded-full bg-stone-100 px-2.5 py-1 text-xs tabular-nums text-stone-600">
          {items.length} {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div className="mt-4 space-y-4">
          {groups.map(([name, group]) => (
            <div key={name}>
              <p className="brief-label text-stone-400">{name}</p>
              <ul className="divide-y divide-stone-100">
                {group.map((item) => (
                  <ItemRow key={item.id} item={item} compact {...handlers} />
                ))}
              </ul>
            </div>
          ))}
          <QuickAdd placeholder="Toss something on the pile…" onAdd={onAdd} />
        </div>
      )}
    </Card>
  )
}

function DocsCard({ docs, onChange }: { docs: DocLink[]; onChange: (docs: DocLink[]) => void }) {
  const [editing, setEditing] = useState(false)
  const patch = (id: string, p: Partial<DocLink>) => onChange(docs.map((d) => (d.id === id ? { ...d, ...p } : d)))

  return (
    <Card className="mt-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="brief-heading">Shared docs</h2>
          <p className="mt-1 text-sm text-stone-500">Anything other people touch lives in Docs. Link it here, attach it to a task.</p>
        </div>
        <button onClick={() => setEditing((v) => !v)} className="flex-none text-xs text-stone-400 underline underline-offset-4">
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      <ul className="mt-3 divide-y divide-stone-100">
        {docs.map((d) =>
          editing || !d.url ? (
            <li key={d.id} className="flex items-center gap-2 py-2">
              <input value={d.label} onChange={(e) => patch(d.id, { label: e.target.value })} className="field" aria-label="Doc name" />
              <input value={d.url} onChange={(e) => patch(d.id, { url: e.target.value })} placeholder="Paste link" className="field" aria-label="Doc link" />
              {editing && (
                <button onClick={() => onChange(docs.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.label}`} className="px-1 text-stone-400 hover:text-rose-600">
                  ×
                </button>
              )}
            </li>
          ) : (
            <li key={d.id} className="py-2.5">
              <a href={normalizeUrl(d.url)} target="_blank" rel="noreferrer" className="flex items-center justify-between text-stone-800 hover:text-sky-700">
                <span>{d.label}</span>
                <span className="text-sky-700">↗</span>
              </a>
            </li>
          )
        )}
      </ul>
      {editing && (
        <button onClick={() => onChange([...docs, { id: makeId(), label: "New doc", url: "" }])} className="chip mt-2">
          + Add doc
        </button>
      )}
    </Card>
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
      className={`pill border ${status === "synced" ? "border-emerald-200 bg-white text-emerald-700" : "border-stone-200 bg-white text-stone-500"}`}
    >
      {copied ? "Link copied: open it on your phone" : label}
    </button>
  )
}
