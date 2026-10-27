# Vade UX Foundation

Status: functional UX reference, reconciled with the Warm Study Notebook implementation on 2026-10-27. [DESIGN.md](../../DESIGN.md) defines the design contract; [UI_REVAMP_PLAN.md](UI_REVAMP_PLAN.md) and [UI_REVAMP_QA.md](UI_REVAMP_QA.md) track delivery and verification.

This document intentionally describes Vade from the user's point of view rather than from the domain model. API, FSRS scheduling, enrichment, card types, outboxes, and reminder delivery remain implementation details unless the user explicitly asks to inspect them.

## 1. Product promise

Vade helps an adult English learner capture useful vocabulary while reading, remember it later with minimal effort, and quickly understand what deserves attention today.

The product should feel like a quiet learning companion, not a flashcard administration console.

### Product principles

1. **Stay in the user's context.** Capture should interrupt reading as little as possible.
2. **One screen, one main decision.** Every top-level screen has one primary CTA and at most one secondary decision.
3. **Show learning consequences, hide scheduling machinery.** Say “Next review in 2 days,” not “FSRS schedule v4 / stability 3.2”.
4. **Save is not learn.** Captured words enter the library; they enter spaced repetition only when the user intentionally studies them.
5. **Progressive disclosure over comprehensive dashboards.** Advanced scheduling, lexical enrichment, raw metrics, and privacy details are available but not competing with the main task.
6. **Predictable navigation.** Back restores scroll/filter state; study is a focused mode; settings are a utility, not a peer to daily learning.
7. **Accessible by default.** 44px+ targets, visible focus, semantic controls, readable contrast, reduced motion, useful loading/error/empty states.

These principles are implemented through shared semantic tokens, 44×44 targets, SVG icons, progressive disclosure, explicit feedback and adaptive navigation. No external design skill is required to apply this reference.

---

## 2. Personas

### Primary persona — The Contextual Learner

**Who**
- Adult learner who encounters English while browsing, reading documentation, news, articles, or work material.
- Learning vocabulary is important but is not the main activity at the moment of capture.
- Comfortable with software, but does not want to understand spaced-repetition terminology.

**Goals**
- Save a useful word without losing reading flow.
- Come back later and actually remember it.
- Know what to study now without planning a queue manually.
- Find a saved word later together with its meaning or original context.

**Frustrations**
- Too many fields before saving a word.
- A learning app asking them to understand “stability,” “difficulty,” card types, or enrichment state.
- Seeing multiple equally prominent CTAs and not knowing what to do next.
- Opening a notification and not landing on the word that caused it.
- Losing search/filter/scroll state after inspecting a word.

**Mental model**
> “I save words while I read. Vade should remember when I need to see them again.”

### Secondary persona — The Intentional Reviewer

**Who**
- The same learner when they deliberately open Vade for a short study session.

**Goals**
- Finish what is due in a focused session.
- Introduce a manageable number of new words.
- Recall first, then see the answer, then quickly rate memory quality.
- Know when a reviewed word will return without leaving the study flow.

**Frustrations**
- Navigation or settings competing with the current card.
- Technical scheduler labels during review.
- A session that does not clearly end.

**Mental model**
> “Give me the next thing to remember. I will tell you how well I remembered it.”

### Tertiary persona — The Power Learner

**Who**
- A user who wants to tune desired retention, inspect multiple adaptive card schedules, or understand review history.

**Design consequence**
- Support this user through **advanced disclosures and Learning detail**, not by making every default screen technical.

---

## 3. Jobs to be done

### Capture job

**When** I encounter an unfamiliar or useful expression while reading,
**I want to** save it in one quick action,
**so I can** continue reading and trust Vade to bring it back later.

### Daily orientation job

**When** I open Vade intentionally,
**I want to** immediately know whether anything needs attention now,
**so I can** either start studying or leave without inspecting dashboards.

### Study job

**When** I start a study session,
**I want to** focus on one recall decision at a time,
**so I can** strengthen memory without managing the algorithm.

### Lookup job

**When** I remember that I saved a word before,
**I want to** find the word, meaning, note, and source context quickly,
**so I can** reuse or understand it again.

### Reflection job

**When** I check my progress,
**I want to** know whether I am keeping up and whether memory is improving,
**so I can** adjust my learning habit if needed.

### Configuration job

**When** my routine changes,
**I want to** change workload, reminders, capture behavior, or advanced scheduling,
**so Vade** fits my routine without requiring frequent configuration.

---

## 4. User story map

### Activity A — Capture vocabulary

**P0**
- As a learner, I can save highlighted text from a page without opening the full app.
- As a learner, I can manually type a word/phrase in the popup and save it with one primary action.
- As a learner, I see immediate success/offline-pending feedback.
- As a learner, I can optionally add a personal meaning or note without those fields blocking quick capture.

**P1**
- I can choose whether source URL/title/context are stored.
- I can open the full word later for richer editing.

### Activity B — Decide what to do today

**P0**
- As a learner, opening the app tells me how many reviews are due and whether new words are available.
- If work is available, one dominant `Study now` action starts the session.
- If nothing is due, the app explicitly tells me I am caught up.

**P1**
- I can see a small recent-saves affordance without turning Today into a dashboard.

### Activity C — Study

**P0**
- I see one prompt.
- I can request a hint when available.
- I reveal the answer.
- I rate Again / Hard / Good / Easy.
- I receive clear next-review feedback.
- The next card appears automatically.
- The session has an explicit completion state.

**P1**
- Keyboard shortcuts are available but never required.
- Pronunciation is available when it does not leak the answer.

### Activity D — Find and understand a saved word

**P0**
- I can search by word/meaning/note.
- I can filter by user-relevant learning states such as Due and New.
- Opening a word defaults to the information I saved it for: meaning, my note, and context.
- Back restores Library state.

**P1**
- I can favorite/archive and edit personal memory.
- I can switch to Learning to inspect next review and history.
- I can switch to Practice for optional unscored exercises.

### Activity E — Reflect on progress

**P0**
- I can see reviews completed today, what is due now, current streak, and recent remembered rate.
- I can see the next 7-day workload at a glance.

**P1**
- I can inspect vocabulary health.
- Metric definitions are available on demand, not always visible.

### Activity F — Configure Vade

**P0**
- I can change daily new-word/review workload.
- I can turn reminders on/off.
- I can control Smart Capture.
- I can choose System, Light, or Dark appearance without changing learning behavior.

**P1 / advanced**
- I can tune notification timing, privacy metadata, practice modes, adaptive cards, and desired retention through disclosures.

---

## 5. Critical user flows

### Flow 1 — In-context capture

`Read web page` → `Highlight useful text` → `Vade bubble` → `Save` → `Saved confirmation` → `Continue reading`

Rules:
- No navigation away from the page.
- No forced meaning selection.
- No learning/scheduling configuration.
- Save confirmation must make it clear the word is saved, not already “learned”.

### Flow 2 — Manual capture

`Open popup` → `Word/phrase field focused` → `[optional: meaning/note]` → `Save word` → `Success/offline feedback` → `Close popup or save another`

Rules:
- Popup is a capture utility, not a miniature version of the full app.
- Library browsing belongs to the full app.
- Today/Study may be offered as small shortcuts after/beside capture, but capture owns the visual hierarchy.

### Flow 3 — Daily study

`Today` → `Due/New summary` → `Study now` → `Focused review card` → `Reveal` → `Rate` → `Next card` → `Session complete` → `Back to Today`

Alternative entry:
`System notification` → `Focused review card that caused notification`

Rules:
- Study has no primary navigation bar.
- No settings, charts, enrichment, or library-management content in the card flow.
- Scheduler internals are hidden; user-facing next-review time is allowed.

### Flow 4 — Look up a saved word

`Library` → `Search/filter` → `Word` → default `Word` tab → `[optional: Learning | Practice]` → `Back` → restored Library state

Rules:
- `Word` tab answers “what does this mean and why did I save it?”
- `Learning` answers “when will I see it again / how is it progressing?”
- `Practice` answers “can I practise this now without changing my schedule?”

### Flow 5 — Tune routine

`Utility Settings` → `Daily study / Reminders / Capture` → `[optional advanced disclosures]` → `Save changes`

Rules:
- Everyday settings first.
- Technical FSRS tuning last and collapsed.

---

## 6. Information architecture

```text
Vade
├── Today                         # Top-level
│   ├── What needs attention now
│   ├── Study now                 # launches focus mode
│   └── Recent saves              # lightweight secondary entry
│
├── Reading                       # Top-level discovery, explicit Save only
├── Grammar                       # Top-level lessons and optional practice
├── IPA                           # Top-level pronunciation/listening/speaking
│
├── Library                       # Top-level
│   ├── Search
│   ├── Filters
│   └── Word detail
│       ├── Word                  # default subview
│       │   ├── Meaning
│       │   ├── Personal memory
│       │   └── Source contexts
│       ├── Learning
│       │   ├── Simple status / next review
│       │   ├── Adaptive cards
│       │   └── Review history / advanced FSRS
│       └── Practice
│           └── Unscored exercises
│
├── Progress                      # Utility destination
│   ├── Today / due / streak / remembered
│   ├── 7-day workload
│   └── Vocabulary health         # secondary
│
├── Settings                      # Utility, not primary nav
│   ├── Appearance                # System / Light / Dark
│   ├── Daily study
│   ├── Reminders
│   ├── Capture
│   ├── Practice                  # secondary
│   └── Advanced FSRS             # collapsed
│
├── Study                         # Focus mode, not top-level nav
│   ├── Card
│   └── Session summary
│
└── Popup                         # Context utility
    ├── Quick capture             # dominant
    ├── Study shortcut            # secondary
    ├── Open Vade/Library         # utility
    └── Browser settings          # utility
```

### Primary navigation

Desktop sidebar groups **Today / Reading**, **Grammar / IPA**, and **Library**. Narrow windows retain these five destinations using short labels. **Progress / Mistakes / Settings** live in the sidebar utility area or top disclosure menu. `Study` is entered through a CTA or notification. Utility destinations remain reachable by keyboard and keep their route identity.

---

## 7. Screen responsibility contract

### Today

**User question:** “What should I do now?”

Must show:
- due count / new availability in plain language;
- one primary Study CTA when relevant;
- caught-up state when not relevant.

May show:
- a compact recent-saves entry.

Must not show by default:
- FSRS metrics;
- detailed progress charts;
- settings;
- enrichment state;
- multiple equal-weight action cards.

### Library

**User question:** “Where is the word I saved?”

Must show:
- prominent search;
- compact, user-language filters;
- word, useful meaning, learning state.

Must not show:
- enrichment as the dominant badge;
- detailed scheduling metrics in the list;
- nested scroll regions.

### Word / default detail subview

**User question:** “What does this word mean to me?”

Must show:
- word + pronunciation;
- chosen meanings;
- personal meaning/note/tags;
- captured contexts.

Must not show by default:
- three adaptive card schedules;
- stability/difficulty/repetition metrics;
- full review history;
- practice controls mixed into the meaning editor.

Interaction rules:
- Meaning inclusion/primary selection saves automatically and uses lightweight checkbox/radio semantics; there is no competing `Save meanings` CTA.
- Personal memory is summarized in the default view and edited through progressive disclosure. The edit state has one explicit `Save memory` action.
- Archive/restore is a utility action outside the memory form and must not compete visually with saving or learning.
- Ready dictionary/enrichment state is quiet and collapsed by default. Only failures or states requiring action may surface a status badge/open disclosure.

### Learning subview

**User question:** “When will I review this and how is it going?”

Must show:
- simple current learning status;
- next review in relative + absolute time;
- adaptive card states.

Advanced disclosure may show:
- stability;
- difficulty;
- lapses;
- full history;
- scheduling explanation.

### Practice subview

**User question:** “Can I practise this word right now?”

Must show only enabled unscored practice modes and explicitly say they do not alter the review schedule.

### Progress

**User question:** “Am I keeping up?”

Priority order:
1. reviews today;
2. due now;
3. streak;
4. remembered rate;
5. next-7-days workload;
6. vocabulary-health secondary data.

### Settings

**User question:** “How should Vade behave for me?”

Everyday controls stay visible. Appearance is a first-class preference with `System` as the default, plus explicit `Light` and `Dark` overrides. Timing/privacy/FSRS internals are disclosed only on demand.

### Popup

**User question:** “How do I save this word quickly?”

Default content must fit this job. No embedded scrolling library.

### Study

**User question:** “Do I remember this?”

One card, one primary recall/reveal action, then one rating decision. Technical labels such as schedule version are not user-facing hierarchy.

---

## 8. Route model

Target routes:

- `#/reading` — Reading
- `#/grammar` — Grammar, group/topic deep links and learn/practice/produce
- `#/ipa` — IPA, explore/practice/listening/speaking
- `#/mistakes` — focused recovery utility
- `#/home` — Today
- `#/library` — Library
- `#/library/:id?tab=word` — Word default
- `#/library/:id?tab=learning` — Learning
- `#/library/:id?tab=practice` — Practice
- `#/progress` — Progress
- `#/settings` — utility Settings
- `review.html` — focused Study mode / notification deep link

The active detail tab is encoded in the URL to satisfy deep-linking and back-stack integrity.

---

## 9. Visual system implementation

Use [DESIGN.md](../../DESIGN.md) and [MASTER.md](../../design-system/vade/MASTER.md): paper/ink foundations, Be Vietnam Pro served locally, restrained subject colors, and clean focused Study. Token and component ownership is documented in the Master reference. UI language remains independent of learning language.

Functional hierarchy takes precedence over decoration. Today can use a notebook grid; Reading, Library, lessons and forms retain clean reading surfaces. The local [component board](../../design-system/vade/preview.html) demonstrates both themes without touching learning data.

---

## 10. Redesign acceptance criteria

A redesign is not complete unless all are true:

- Primary navigation has Today / Reading / Grammar / IPA / Library. Progress / Mistakes / Settings remain accessible utilities on every viewport.
- Popup opens directly into capture and has no embedded library list.
- Today can be understood in under one glance: study now or caught up.
- Word Detail defaults to Word content and does not render Learning/Practice information until that subview is selected.
- Learning subview communicates next review before raw FSRS metrics.
- Practice is visually and structurally separate from scored learning.
- Progress has at most four equally prominent primary metrics.
- Settings exposes advanced scheduling/privacy through progressive disclosure.
- Notification deep-link still opens the exact due card.
- Back from detail preserves Library search/filter/scroll state.
- All key async operations provide busy/success/error feedback.
- All primary interactions remain keyboard accessible and >=44px.
- System/Light/Dark themes remain consistent across app, popup, focused Study, and Smart Capture; System follows the OS preference while explicit Light/Dark overrides it.
- Reduced-motion remains supported.
- Existing API contracts, capture/review idempotency, server-authoritative FSRS, and reminder behavior are unchanged.
