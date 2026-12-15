// "Plug in notes": turn a pasted check-in or meeting notes into to-dos.
// Tuned to the weekly check-in format (Done / Not there yet / Challenges /
// Next week / <Name>'s notes) and falls back to one to-do per line.

import type { Slot } from "./brief"

export interface PlugCandidate {
  key: string
  text: string
  note?: string
  slot: Slot | "skip"
  star?: boolean
}

const SECTION_HEADINGS: Record<string, string> = {
  "done": "done",
  "not there yet": "open",
  "challenges": "challenges",
  "next week": "next",
  "this week": "next",
  "next steps": "next",
  "action items": "next",
  "to do": "next",
  "to-do": "next",
  "todo": "next",
}

const BULLET = /^\s*(?:[-*•◦▪]|\d+[.)])\s+/
const URL_ONLY = /^\s*https?:\/\/\S+\s*$/i

function clean(line: string) {
  return line.replace(BULLET, "").replace(/\s+/g, " ").trim()
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

function sectionOf(line: string): string | null {
  const t = clean(line).replace(/[:：]\s*$/, "").toLowerCase()
  if (t in SECTION_HEADINGS) return SECTION_HEADINGS[t]
  if (/^[\w’' ]+['’]s notes$/.test(t)) return "partner-notes"
  // Any other short line ending in a colon is a heading we don't act on.
  if (/[:：]\s*$/.test(line.trim()) && t.length < 48 && !BULLET.test(line)) return "other"
  return null
}

// "Mike to call the DP" → owner "Mike", task "call the DP"
function assignment(line: string): { owner: string; task: string } | null {
  const m = clean(line).match(/^([A-Z][\w’'-]{1,20})\s+(?:to|will)\s+(.+)$/)
  return m ? { owner: m[1], task: m[2].replace(/[.\s]+$/, "") } : null
}

export function parseNotes(raw: string, me: string): { title: string; items: PlugCandidate[] } {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return { title: "", items: [] }

  const first = clean(lines[0])
  const title = !sectionOf(lines[0]) && !assignment(lines[0]) && first.length < 60 ? first : ""
  const from = title ? `From the check-in: ${title}.` : "From your notes."

  const items: PlugCandidate[] = []
  const waiting = new Map<string, string[]>()
  let section: string | null = null
  let structured = false

  lines.forEach((line, i) => {
    if (i === 0 && title) return
    const heading = sectionOf(line)
    if (heading) {
      section = heading
      structured = true
      return
    }
    const text = clean(line)
    if (!text || URL_ONLY.test(text)) return

    const who = assignment(line)
    if (who) {
      structured = true
      if (who.owner.toLowerCase() === me.toLowerCase() || who.owner === "I") {
        items.push({ key: `a${i}`, text: capitalize(who.task), note: from, slot: "lunch" })
      } else {
        waiting.set(who.owner, [...(waiting.get(who.owner) ?? []), who.task])
      }
      return
    }

    if (section === "next") {
      const goal = text.match(/^goal[:：]\s*(.+)$/i)
      if (goal) {
        items.push({ key: `g${i}`, text: `This week's goal: ${goal[1].replace(/\.$/, "")}`, note: from, slot: "morning", star: true })
      } else {
        items.push({ key: `n${i}`, text: text.replace(/\.$/, ""), note: from, slot: "lunch" })
      }
    }
  })

  waiting.forEach((tasks, owner) => {
    items.push({
      key: `w-${owner}`,
      text: `Check in on ${owner}'s list`,
      note: `${owner} is on: ${tasks.map((t) => t.replace(/\.$/, "")).join("; ")}.`,
      slot: "waiting",
    })
  })

  // No recognizable structure: every short line is a to-do, the first one too.
  if (!structured && !items.length) {
    lines.forEach((line, i) => {
      const text = clean(line)
      if (text && text.length <= 160 && !URL_ONLY.test(text)) items.push({ key: `l${i}`, text, note: "From your notes.", slot: "lunch" })
    })
    return { title: "", items }
  }

  return { title, items }
}
