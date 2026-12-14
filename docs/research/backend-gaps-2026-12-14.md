# What the back end hasn't thought of (14 Dec 2026)

Omar, 14 Dec: "Can you think of anything that's actually very important that we haven't thought of in the back end?"

Checked against the master plan (`docs/MASTER-PLAN.md`, PR #163, proposed except Stage 0) and against the code the
phone app really runs (branch `claude/project-thread-dch17p` at `95f4009`, the newest phone-app base). Nothing is built
here. Each item was walked through several concrete situations before it was called a gap; items the plan already
covers well are listed at the end with the reason.

**Short answer: four things, plus two holes in the friends relay.** Ranked by how much more it costs to add late than
now.

## 1. No backup that is proven to leave the phone

**What it is.** The automatic backup writes a full file every day, but to a folder picked with Android's folder picker
(Google Drive doesn't offer its folders there, so the folder is almost certainly on the phone itself) or, until a
folder is picked, inside the app. Android's own cloud backup leaves the databases out today (read off his phone 8 Dec,
`docs/native-app.md`). The plan switches that on only in Stage 2, and itself calls it "expected, not proven": newest
copy only, Android picks when, and it depends on his phone's backup setting. Old Aven's Google Drive backup was dropped
in its favour (plan 3.8). So the plan's only *proven* backup never leaves the phone.

**What breaks without it.**
- Phone stolen at the gym, dropped, or reset: everything logged in Aven 2 and every Coach conversation is gone.
- A bad build damages data, then Android's newest-only cloud copy runs that night and replaces the last good one.
- A friend has phone backup switched off (common), so they have nothing at all.
- A new phone where Android's restore conditions aren't met: no restore, and no file to bring in by hand.

**When.** Before Aven 2 becomes his daily app (old Aven still is), and before any friend uses it.

**Simplest fix.** One copy that leaves the phone by itself and that the app can check: port old Aven's Google Drive
backup (only files the app itself made, free), weekly plus after big changes, keep the last few. Keep Android's cloud
backup as the second net, as planned. Until then: share one "Save a backup" to Drive by hand now and then.

## 2. The data grows and the app slows with it

**What it is.** Every record and every action (the Undo log, never trimmed) is saved as one JSON text row, with no index
by day or kind (`src/engine/sqlite.ts`). Opening the app reads all records and all actions (`engine.ts` `reload`).
Worse, recording each live-workout line into history (every set Done) asks for all records *and* all actions inside the
write (`contracts/record.ts` `recordLine` uses `opsFrom`, which `engine.ts` `commit` feeds with both full tables).

**How big.** His data today: 2,126 records, about two months' worth. At about 1,000 a month that is 15,000 to 40,000 of
each within one to three years. Reading all of both and decoding them took 12 ms at 2,000, 102 ms at 15,000 and 260 ms
at 40,000 on a cloud PC (Node's SQLite, same row format). The phone (Hermes, expo-sqlite) is slower and was not
measured. It runs on the JavaScript thread, so it shows as a stutter on the 120 Hz screen, mid-workout, after every set.

**What breaks without it.** Nothing this month. In a year: a hitch after each set and a slower open, growing every
week; the daily backup also builds the whole file on the same thread.

**Why now.** Fixing it late means changing how his precious data is stored, the riskiest kind of change. Now the data is
small and the change can be purely additive.

**Simplest fix.** Add day and kind as indexed columns next to the JSON (filled in once on open, nothing else in the data
changes); let a write read only what it needs (that workout's records, undone actions from an index); read the action
log in pages. Plus one test with three years of made-up data that must stay under a time budget, so it never creeps
back.

## 3. The Coach throws away its conversation after 80 messages

**What it is.** The Coach keeps its whole visible conversation as one saved value and cuts it to the newest 80 messages
(`src/coach/chat.ts`, `KEEP = 80`). The older ones are deleted, and the backup only carries what is left
(`src/native/data/backupExtras.ts`). The Coach's memory is safe (it is ordinary records), and a thumbs-down keeps its own
copy of the turn. Everything else goes.

**What breaks without it.** "What did you tell me about my knee in October?" has no answer. Things he said in passing
that never became a memory are lost. The review loop for making the Coach better (his real conversations, not only the
ones he thumbed down) has nothing older than a few days to read. A friend's whole history is gone the same way. Every
day this runs, more is lost for good.

**When.** Now. It is small.

**Simplest fix.** One row per message in the Coach's SQLite (added, never rewritten). The screen still shows the newest
80; the backup and the export carry all. Older messages drop their per-answer fact sheet to keep the size down.

## 4. Nothing records what goes wrong in real use

**What it is.** There is no global error catcher, no record of why the app died last time, and Coach failures only show
on screen (searched the phone app on `dch17p` and the newest home branch: none). The plan's status row covers background
work and permissions, on the phone itself.

**What breaks without it.** On his phone, Claude can ask him and read the phone with his yes. On a friend's phone, a
crash after an update, a screen that throws once a week, a Health Connect read that fails on another brand, or a Coach
answer that made them stop using it are all invisible. The friends week then teaches almost nothing, and it fits his
"don't make me measure" rule to have the app say what went wrong by itself.

**When.** Before friends. Cheap any time, but whatever happens before it exists is never seen.

**Simplest fix, free, no outside service.** One local problem log: JavaScript errors through a global handler, Android's
own record of why the app last ended (read at the next start), Coach failures, thumbs-downs. One "Send a report" button
through the share sheet. Once the relay exists, the same log can be sent to it, with nothing personal in it.

## 5. The friends relay needs two more jobs (mostly planned)

The plan's relay (plan section 6, option b) holds Omar's Claude key and caps each friend's spend. Two things came after
the plan was written:
- **Search needs a Brave key per person.** A friend would hit two key walls, not one. The relay should do the search too.
- **The model is fixed in each installed app.** When a Claude model is retired, every friend's Coach stops until they
  update. The relay should choose the model (and its price limit), so a change is one edit on the relay.

**When.** Decided together with the relay, before friends.

## Checked and not a gap now

- **Accounts, two phones, sync.** Not needed for one person per phone. The records already carry random ids, revisions,
  soft deletes and time zones, so sync can come later without a rewrite.
- **Database changes over time.** The migrations file, the additive-only rule, a backup before every format change and
  the recovery-build test (plan 3.5, E8c) cover it.
- **The same record changed in two places.** One phone; the native journal puts watch, lock screen and app taps in one
  order (plan 2.2).
- **Health Connect and the watch.** Planned in depth (plan 3.2, 3.3), with tests on his phone before anything relies on it.
- **Store release.** Privacy policy, data safety form, health declarations and the 12-tester rule are listed (plan
  section 6); nothing to decide before friends.
- **The private signing key's safe copy.** Part of the move to the final app id (plan 3.5).

## Score

The back-end plan as it stands: **7.5 / 10** (Claude). It is very strong on the first minutes of each feature (a crash
at every step of a set, an alarm, a restore) and thin on year two: data that keeps growing, history that is kept, a
backup that leaves the phone, and hearing about problems without asking.
**Biggest weakness:** the only proven backup stays on the same phone as the data.

## Outside check

GPT (gpt-6.2-astra, high) could not run: the OpenAI API answered `billing_not_active` on 14 Dec, as on 13 Dec. Gemini
is closed from the cloud (permission denied). Fallback: Codex review on this PR, asked to check each gap against the
phone-app code, the ranking and anything missing. Result on `f2167bc` (14 Dec, 19:08 UTC): "Didn't find any major
issues", no findings, no disagreement. It gave no ranking or additions of its own, so this is a weak check: it found
nothing wrong, not an independent second list. A GPT Astra review is still owed once the OpenAI account is active.

## Evidence (phone-app branch `claude/project-thread-dch17p` at `95f4009`)

- `src/engine/sqlite.ts`: `records (id, v TEXT)`, `actions (id, at, v TEXT)`, no other index.
- `src/engine/engine.ts` `reload`: `getAll('records')` and `getAll('actions')`. `commit`: with `opsFrom`, both tables read
  whole inside the write.
- `src/contracts/record.ts` `recordLine`: every journal line is committed with `opsFrom`.
- `src/coach/chat.ts`: `const KEEP = 80`; `keep()` slices the oldest off and saves the rest as one value.
- `src/native/data/backupExtras.ts`: the backup carries the Coach store as kept.
- Error handling: no `ErrorUtils`, `setGlobalHandler`, error boundary or exit-reason reading in `src/` on `dch17p` or
  `claude/home-real-data`.
- Timing: a throwaway Node script (`node:sqlite`, rows shaped like the engine's, read all records and all actions and
  decode them, five runs each): 12 ms, 102 ms, 260 ms for 2,000, 15,000, 40,000 of each.
