// The Daily Brief — data model, seed, and date helpers.
// One JSON blob per person, stored locally and mirrored to the cloud.

export type Slot = "morning" | "lunch" | "waiting" | "pile"

export interface BriefItem {
  id: string
  text: string
  slot: Slot
  project?: string
  link?: string
  note?: string
  star?: boolean
  // Hidden from today until this date (YYYY-MM-DD): "later this week".
  startOn?: string
  doneOn?: string | null
  createdAt: string
}

export interface DocLink {
  id: string
  label: string
  url: string
}

export interface Reward {
  id: string
  label: string
}

export interface DayLog {
  basics: { workout?: boolean; food?: boolean; work?: boolean }
  practice?: string
  wrappedAt?: string
  tomorrow?: string
}

export interface WeekPlan {
  rewardId?: string
  claimedAt?: string
}

export interface BriefState {
  v: 1
  name: string
  wrapHour: number
  weeklyGoal: number
  items: BriefItem[]
  docs: DocLink[]
  rewards: Reward[]
  weeks: Record<string, WeekPlan>
  days: Record<string, DayLog>
  seedVersion?: number
  updatedAt: string
}

export const STATE_KEY = "jft-brief-v1"

export function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function dateStr(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function parseDate(s: string) {
  const [y, m, d] = s.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function mondayOf(s: string) {
  const d = parseDate(s)
  const offset = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - offset)
  return dateStr(d)
}

export function weekdaysFrom(monday: string) {
  const start = parseDate(monday)
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return dateStr(d)
  })
}

export function prevDay(s: string) {
  const d = parseDate(s)
  d.setDate(d.getDate() - 1)
  return dateStr(d)
}

export function normalizeUrl(url: string) {
  const trimmed = url.trim()
  if (!trimmed) return ""
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

// Seeded from the Dec 15 notebook pages. Everything is editable in the app.
export function makeSeedState(): BriefState {
  const created = new Date().toISOString()
  const item = (text: string, slot: Slot, project?: string, star?: boolean, note?: string): BriefItem => ({
    id: makeId(),
    text,
    slot,
    project,
    star,
    note,
    createdAt: created,
  })

  return {
    v: 1,
    name: "Mike",
    wrapHour: 15,
    weeklyGoal: 4,
    items: [
      item(
        "Ship the Breakfast Club site",
        "morning",
        "Breakfast Club",
        true,
        "Circled twice in the notebook. The style note says clean, not boring: mobile-friendly and easy enough to tweak later."
      ),
      item("Tara's email", "lunch", "Check-ins", false, "Weekly check-in. Anything she needs to see goes in the shared doc, so link it here."),
      item("Zach follow-up", "lunch", "Follow-ups"),
      item("Buy flight to Palm Beach", "lunch", "Travel"),
      item("Contract to Brandon", "lunch", "Contracts"),
      item("Breakfast Club invites", "pile", "Breakfast Club"),
      item("Follow-ups (sweep the inbox)", "pile", "Follow-ups"),
      item("Money check-in", "pile", "Money"),
      item("Sort outreach: DPs", "pile", "Outreach"),
      item("Sort outreach: Events", "pile", "Outreach"),
      item("Sort outreach: Connects", "pile", "Outreach"),
      item("Margaret's site", "pile", "Client sites"),
      item("Portugal stuff", "pile", "Portugal", false, "Circled: \"Portugal stuff, too!\""),
      item("Contract generator", "pile", "Systems", false, "Part of having something that works on your behalf."),
      item("Outreach bot", "pile", "Systems"),
      item("Ready for the hand-off call", "pile", "Systems"),
    ],
    docs: [
      { id: makeId(), label: "Weekly check-in with Tara", url: "" },
      { id: makeId(), label: "Contact list", url: "" },
      { id: makeId(), label: "Outreach tracker", url: "" },
    ],
    rewards: [
      { id: makeId(), label: "Stogie with a Bro-gie" },
      { id: makeId(), label: "Massage session" },
      { id: makeId(), label: "Movie + dinner out" },
      { id: makeId(), label: "Whole-apartment clean" },
    ],
    weeks: {},
    days: {},
    // Epoch so any copy already in the cloud wins over a fresh seed.
    updatedAt: "1970-01-01T00:00:00.000Z",
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function normalizeState(raw: unknown): BriefState | null {
  if (!isRecord(raw) || raw.v !== 1) return null
  const seed = makeSeedState()
  return {
    v: 1,
    name: typeof raw.name === "string" ? raw.name : seed.name,
    wrapHour: typeof raw.wrapHour === "number" ? raw.wrapHour : seed.wrapHour,
    weeklyGoal: typeof raw.weeklyGoal === "number" ? raw.weeklyGoal : seed.weeklyGoal,
    items: Array.isArray(raw.items)
      ? (raw.items.filter((i) => isRecord(i) && typeof i.text === "string" && typeof i.id === "string") as unknown as BriefItem[])
      : [],
    docs: Array.isArray(raw.docs) ? (raw.docs.filter(isRecord) as unknown as DocLink[]) : [],
    rewards: Array.isArray(raw.rewards) ? (raw.rewards.filter(isRecord) as unknown as Reward[]) : [],
    weeks: isRecord(raw.weeks) ? (raw.weeks as Record<string, WeekPlan>) : {},
    days: isRecord(raw.days) ? (raw.days as Record<string, DayLog>) : {},
    seedVersion: typeof raw.seedVersion === "number" ? raw.seedVersion : 1,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : seed.updatedAt,
  }
}

// The next given weekday (1 = Mon … 5 = Fri) on or after `from`, as YYYY-MM-DD.
export function nextWeekday(from: string, weekday: number) {
  const d = parseDate(from)
  const offset = (weekday - d.getDay() + 7) % 7
  d.setDate(d.getDate() + offset)
  return dateStr(d)
}

// "Later this week": Thursday, or tomorrow if it's already Thursday or later.
export function laterThisWeek(today: string) {
  const day = parseDate(today).getDay()
  if (day >= 1 && day < 4) return nextWeekday(today, 4)
  const d = parseDate(today)
  d.setDate(d.getDate() + (day === 5 ? 3 : day === 6 ? 2 : 1))
  return dateStr(d)
}

export const SEED_VERSION = 2

// Dec 15 reshuffle: today is about the Tara / HINT check-in. The Breakfast Club
// site moves to later this week and Brandon's contract waits on his LLC.
// Runs once on any copy (new or already saved) and never again.
export function migrate(state: BriefState, today: string): BriefState {
  if ((state.seedVersion ?? 1) >= SEED_VERSION) return state
  const created = new Date().toISOString()
  const has = (start: string) => state.items.some((i) => i.text.toLowerCase().startsWith(start.toLowerCase()))
  const add = (text: string, slot: Slot, project: string, note?: string, extra: Partial<BriefItem> = {}): BriefItem => ({
    id: makeId(), text, slot, project, note, createdAt: created, ...extra,
  })

  const items = state.items.map((i) => {
    if (/^ship the breakfast club site/i.test(i.text) && !i.doneOn) {
      return { ...i, slot: "morning" as Slot, startOn: laterThisWeek(today) }
    }
    if (/^contract to brandon/i.test(i.text) && !i.doneOn) {
      return { ...i, slot: "waiting" as Slot, note: "Waiting on Brandon to confirm his LLC. Once it's locked, draft the contract from your existing templates." }
    }
    return i
  })

  const hint = "HINT"
  const extra: BriefItem[] = []
  if (!has("Build the call list"))
    extra.push(add("Build the call list: names and phone numbers for locations and guests", "morning", hint,
      "This week's goal is 2 locations confirmed with dates. Cold DMs weren't landing, so get a phone number or a warm intro first. Log everyone in the Outreach Tracker, then talk the list through with Tara.",
      { star: true }))
  if (!has("Chase Xela"))
    extra.push(add("Chase Xela, the roller derby and the car meet for a yes", "lunch", hint,
      "On Tara's Dec 7 list. You stopped by Xela in person; nothing is confirmed yet and shoot week is Jan 5 to 10."))
  if (!has("Post heyimnewintown.com"))
    extra.push(add("Post heyimnewintown.com on Craigslist, Facebook groups and Nextdoor", "lunch", hint,
      "Promised in the Week 1 notes."))
  if (!has("Pull insurance quotes"))
    extra.push(add("Pull insurance quotes for the Jan 5–10 shoot", "lunch", hint,
      "Shortlist: Athos, Film Emporium, Front Row, MovieInsure and Thimble, for a fast one-off certificate of insurance. Locations often ask for proof."))
  if (!has("Talk to the DP"))
    extra.push(add("Talk to the DP about camera ops with location connections", "lunch", hint,
      "From Tara's notes. Get her blessing before committing to crew."))
  if (!has("Check in on Tara"))
    extra.push(add("Check in on Tara's list", "waiting", hint,
      "Tara is rewriting the cold outreach email, asking her aunt and family for location and talent connections, and starting the location list."))
  if (!has("Fill in the Week 2 check-in"))
    extra.push(add("Fill in the Week 2 check-in for Tara", "lunch", hint,
      "Done, not there yet, challenges, next week. One tab per week in the shared doc.",
      { startOn: nextWeekday(today, 5) }))

  // Today's focus first: put the Tara work ahead of older items.
  const docs = state.docs.some((d) => /outreach|contact/i.test(d.label))
    ? state.docs
        .filter((d) => !(/^contact list$/i.test(d.label) && !d.url))
        .map((d) => (/^outreach tracker$/i.test(d.label) && !d.url ? { ...d, label: "Contact list / Outreach tracker" } : d))
    : state.docs

  return { ...state, items: [...extra, ...items], docs, seedVersion: SEED_VERSION }
}
