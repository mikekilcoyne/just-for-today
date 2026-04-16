# Just for Today — Codex Handoff (Week of March 23, 2026)

## What This Is

**Just for Today** is an ADHD-focused daily planning tool. The philosophy: fun, flow-y, frictionless. Not an endless database. Celebrate wins, don't beat people up. Designed for people who need to get into flow fast and feel like they actually moved the needle today.

---

## Current Tech Stack

- **Framework:** Next.js (App Router)
- **Primary file:** `app/HomeClient.tsx` — most of the app lives here
- **API routes:** `app/api/` (parse-brain-dump, parse-week-calendar, parse-calendar, generate-prompt, recap, nudge, draft-email, interview)
- **Styles:** `app/globals.css`
- **No auth. No database.** Local state only for MVP.

---

## What's Working Well (Don't Break)

- Design: super clean, minimal, warm
- Sidebar / progress view looks clean
- Break mode exists and works — needs to be more dynamic eventually
- Brain dump feature is great and intuitive when it works
- Overall day flow (morning → tasks → wrap-up) works

---

## MVP Goals — Must Be Done by Friday, March 27

### 1. Formatting & Link Handling
- Formatting must be clean and intuitive across all sections
- **Links must not break layout** — long URLs (especially Google redirect URLs) are currently overflowing / displaying raw in task lists
- Tasks with URLs should render as tappable links, not raw text spilling across the screen

### 2. Dynamic/Contextual Content
- Any contextual data surfaces (links, emails, phone numbers, Zoom links, etc.) must show **correct, real information** — not placeholder or hallucinated data
- If a task contains a Zoom link or meeting URL, it should be displayed cleanly and be clickable

### 3. Task Management (Archive / Delete / Edit)
- Users need to easily **archive, delete, or edit tasks** after they've been added
- This should be accessible inline — don't make people hunt for it
- Completed tasks should move cleanly to a "Done" section without cluttering the active list

### 4. Modal Accessibility
- Modals (brain dump, calendar, etc.) should be **easy to locate and reopen** at any point during the day
- Users should be able to re-access the archive or past inputs without losing their place

### 5. Project Planning
- When a user enters a big/vague task (e.g. "Launch campaign"), the app should offer to **break it into steps automatically** with minimal user input
- Ideally: detect "bold/scary" or multi-step items and prompt: *"Want help mapping this out?"*

---

## This Morning's Priority Build (Start Here)

### A. Upcoming Week View
- A simple **weekly view** showing the user's tasks/events across the next 7 days
- This can pull from manually-entered data or from a parsed calendar
- Should feel like a lightweight planning surface, not a full calendar — think "here's what's ahead"
- **Workaround if calendar parsing isn't ready:** User pastes their week in text (e.g. from ChatGPT), and the app dynamically displays it in a clean week grid

### B. Style Cleanup on Main Sheet
- Audit the main task list / daily sheet for any layout breaks, overflow issues, inconsistent spacing
- Particular attention to: long URLs in tasks, completed item strikethroughs, "Done" vs "Still Open" sections
- Make sure the main view is clean and scannable on both desktop and mobile

### C. Last Week Reflection
- A simple end-of-week (or any-time) reflection view
- User can see: what they accomplished, what carried over, patterns
- Should prompt them with **short, actionable questions** — not a wall of text
- Output: a few bullet points they can act on, not a long essay
- This feeds forward into the upcoming week view

---

## Bigger Features (Post-MVP, But Inform Architecture)

- **Calendar Upload / Screenshot parsing** — user uploads a screenshot of their Google Calendar or similar; app extracts events and displays them in the weekly view. If this is too complex for MVP, the workaround is: paste ChatGPT-processed text of your week, and we display it.
- **Note Upload** — user uploads a photo or PDF of handwritten notes/reflections; app reads them and extracts action items. This is a high-priority feature for post-MVP.
- **Weekly/Monthly Wrap-up** — short, sweet, actionable. Not a report. A reset.

---

## Philosophy (Don't Lose This)

- Least subscription-based, fee-free "Get S**T Done" tool
- Fun, Flow-y, Frictionless — not an endless database
- Celebrate wins; don't beat people up
- ADHD-focused: low friction, momentum-building, streak encouragement
- Every interaction should feel like a supportive nudge, not a task manager yelling at you

---

## Business Model (For Context)

- **Free tier:** core daily planning, local-only, manual export
- **Paid (~$50 lifetime):** cloud sync, Day 1 integrations
- **30-day power users:** get paid features automatically
- **Referral:** $25 for both parties

---

## Files to Know

| File | Purpose |
|------|---------|
| `app/HomeClient.tsx` | Main app component — most logic lives here |
| `app/globals.css` | Global styles |
| `app/api/parse-brain-dump/` | Brain dump → structured tasks |
| `app/api/parse-week-calendar/` | Week text → calendar view |
| `app/api/parse-calendar/` | Calendar parsing |
| `app/api/recap/` | Day/week recap generation |
| `app/api/nudge/` | Nudge/reminder generation |
| `app/api/draft-email/` | Email drafting from tasks |

---

*Handoff created: March 23, 2026*

---

## March 24, 2026 — V1 Finalization List

This is the clean close-out list for tomorrow. Goal: finish V1 by making the app feel intentional, cohesive, and handoff-ready.

### 1. Lock the Icon System

- Decide on one icon direction for the whole app
- Define where icons belong and where they do **not** belong
- Standardize icons across:
  - utility actions
  - section controls
  - task actions
  - uploads
  - wrap-up / break / progress affordances

### 2. Define Modal Types

We need a clear modal taxonomy so different flows feel related, but not identical.

Core modal types for V1:
- Brain Dump
- Calendar Import / Day View
- Week at a Glance
- Email Draft
- Text Draft
- Call / Meeting Prep
- Follow-up / Next Action
- Shot List / Task Expansion

For each modal type, decide:
- size
- header treatment
- footer actions
- what gets editable inline vs modal-only
- what belongs in weekday vs weekend variants

### 3. Confirm V1 Integrations

Decide what is absolutely required for V1.

Likely must-haves:
- Google Docs export / open flow
- Calendar screenshot upload + rescue path
- Editable timing for `Week at a Glance` items
- Brain dump upload + typed fallback
- Copy / export flows for texts, emails, prompts
- `Day at a Glance` should seed the actual working day:
  - pull actionable items into today
  - make it easy to start with creative work blocks like dumping footage and editing photos
- Project-context link hubs for creative work:
  - Photos
  - Premiere edit + timeline
  - Music

For project-context links, the goal is:
- one place to see active project links
- one place to jump into finished work
- enough context around each link that it is obvious what it opens
- support for timeline / edit / final-output views, not just one raw URL

Decide what is explicitly **not** V1 so we stop diluting focus.

### 4. Fix the Progress System Design

- Make progress bar styling feel deliberate, not placeholder
- Make right-rail section state feel trustworthy and calm
- Confirm what counts as progress:
  - task completion
  - section completion
  - deferred / archived items
  - wrap-up state

### 5. Finalize Color + Font Matrix

- Settle the core color palette
- Settle the font roles:
  - display / title
  - section label
  - body / editable content
  - utility / metadata
- Make sure buttons, pills, cards, and modals all use the same language

### 6. Final V1 UX Pass

Main goal: make the app flow and feel good.

Questions to answer in the polish pass:
- Does the day feel simple to start?
- Does the week view feel useful instead of clever?
- Do actions feel rewarding and obvious?
- Is anything still visually noisy, repetitive, or confusing?
- Could someone new open this and say, "That looks legit"?

### Tomorrow's Order of Operations

1. Icons
2. Modal system
3. V1 integrations
4. Progress bar / right rail design
5. Color + font alignment
6. Final flow / feel-good polish

*Updated: March 24, 2026 at 3:26 PM EDT*
