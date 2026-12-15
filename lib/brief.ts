// The Daily Brief — data model, seed, and date helpers.
// One JSON blob per person, stored locally and mirrored to the cloud.

export type Slot = "morning" | "lunch" | "pile"

export interface BriefItem {
  id: string
  text: string
  slot: Slot
  project?: string
  link?: string
  note?: string
  star?: boolean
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
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : seed.updatedAt,
  }
}
