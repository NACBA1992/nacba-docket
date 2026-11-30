# Build log — Phase 1 to 3 (plus 4.1), November 30, 2026

Built from `BUILD_PLAN.md` (prepared November 29, 2026, from the November 20
call with Deidre Durant). Everything is on the branch `build/phase-1-3`, one
commit per item.

**In one paragraph.** All 18 items in the plan were built and tested, plus a
quality pass that found and fixed five more problems. Nothing was pushed to
`main`, nothing was merged, and the live database was not touched. One thing
could not be done from here: **this session was not allowed to push to GitHub**,
so the branch and the pull request still need to be put up — see "Getting this
onto GitHub" at the end. There is **one** database migration to apply, and it
must be applied **before** the code is merged.

All 39 test files pass (`node test/all.js`), including a new one that applies
every migration to a real, empty Postgres database and tries each new database
feature as a signed-in staff member, as someone not on the list, and as an
anonymous visitor with a speaker link.

---

## Done

What each item does, and where to see it once it is live.

| Item | What it does | How to see it |
| --- | --- | --- |
| 1.0 | The tests run on any computer, and `node test/all.js` runs them all. | (for whoever maintains it) |
| 1.1 Program length | Every program has a length in minutes (90 unless set). Invitations, the speaker packet, the agreement, the run sheet and the cards all show the real end time — a 240-minute program says "4 hours". | Edit a program → **Length (minutes)**. Then **Copy email** on a speaker. |
| 1.2 Record statistics | Statistics are a clearly labelled panel with a real button. A program that has run with nothing recorded says so at the top of its page, and its card says "No statistics yet". | Open a past program. |
| 1.3 Upload = received | When a speaker uploads something, its box ticks itself and it leaves **Needs attention**. A separate **Reviewed** tick is there for staff. Opening a program clears its "new submissions" from the count. | Program page → **What speakers have sent**. |
| 1.4 Roster as a table | Speakers opens on a sortable, searchable table (name, email, programs, headshot, bio, vendor). Search works again. Cards are still an option and the choice is remembered. | **Speakers**. Click a column heading to sort. |
| 1.5 Duplicate speakers | Adding a speaker checks the roster first (by email, then by name without middle names and suffixes) and asks before creating a second profile. **Merge duplicates** shows two profiles side by side and merges them only when you confirm. | **Speakers → Merge duplicates**. |
| 1.6 Headshots | iPhone (HEIC) photos are now checked end to end, including by the database. Large images are *not* shrunk — see Skipped. | (verified by tests) |
| 1.7 Default assignments | Coordinator, Marketing and EMC Chair defaults, each with a start date. New programs get whoever holds the role on their date. Any program can be changed afterwards. | **Assignments → Defaults and deliverables**. |
| 1.8 Calendar deadlines | Each deliverable's deadline is on the calendar, coloured by urgency. Programs already held are grey. A **Deadlines** button hides them. | **Programs → Calendar**. |
| 1.9 Add to Outlook | Every deadline has **Add to calendar**, which saves a file Outlook opens: the deadline, a checklist of who owes what, a reminder the day before, and a link back to the program. | Program page → **Deadlines** panel; dashboard list. |
| 2.1 Urgency tiers | One rule decides Overdue / Urgent / Coming up / Later / Complete / Not needed, and every screen uses it. Red only for Overdue and Urgent. | Cards, calendar, dashboard. |
| 2.2 Dashboard | The app now opens on a dashboard: your list (with a filter to see a teammate's), deliverables by program (click to see what is missing and who owes it), recent programs' numbers, and the next 30 days. | Sign in. **Programs** is still a tab. |
| 2.3 Per program / per speaker | Agreement, bio and headshot are owed by every speaker; outline and slides once per program (one speaker sending it is enough). Changeable per type. | **Assignments → Defaults and deliverables**, bottom panel. |
| 2.4 Not needed | Any deliverable can be marked **Not needed…** with a short reason. It leaves all the counts. | Program page → What speakers have sent, or Deadlines. |
| 3.1 Profiles | Each speaker's page opens with their profile: headshot, default bio, LinkedIn, email, pronunciation, program count. Their headshot and bio count automatically on every new program they are added to. | **Speakers** → a name. |
| 3.2 Program bios | On their packet page a speaker can use their default bio or write one just for that program. A program bio never replaces the default unless they tick the box. Staff can do the same from the program page. | Speaker packet → **Your biography**. |
| 3.3 Import tool | Finds old headshots and bios sent on past programs and offers to copy them into profiles, with a preview and a confirm. **Built, not run.** | **Speakers → Import from past programs**. |
| 3.4 Signed agreement | The agreement is signed on screen: full legal name, **I agree**, Sign. The time is recorded, the agreement ticks itself, and a signed PDF is available to the speaker and to staff. The agreement's wording is unchanged (checked word for word). | Speaker packet → **Read and sign your agreement**; program page → **Download signed PDF**. |
| 3.5 Vendors | A vendor flag on a person and a **Vendors** list, built on the existing Sponsored/Vendor program type. Copy all emails or save a .csv. | **Vendors**. |
| 3.6 Featured speaker | One click makes a square social-media image (photo, name, title, firm, program, date) and copies a caption. | Program page → **Featured card** beside a speaker. |
| 4.1 Notes | A running notes log on every program and every deliverable, stamped with who and when. The latest note shows on the dashboard. | Program page → **Notes**; Deadlines → **Notes**. |

Two problems that were already there were fixed along the way:

- **Speaker search was broken** because typing redrew the page and threw away
  the search box after the first letter. Fixed in 1.4.
- **Editing a speaker from the Speakers tab erased their address, headshot
  location and bio location**, because those were never loaded into the form.
  Fixed in 1.4.

---

## Skipped

| What | Why | What is needed |
| --- | --- | --- |
| 1.6: shrinking very large headshots | The README promises that "nothing is resized or re-encoded on the way in or out", so headshots stay print-sharp. The plan said to leave it if it conflicted, and it does. (The packet already converts an unreadable format, such as HEIC on a Mac, to JPEG, as before.) | A decision: keep the promise, or allow shrinking only for files over the 10 MB limit, which are refused today. |
| Pushing the branch and opening the pull request | This session was refused permission to push to the GitHub repository (and to attach it with write access). The branch is complete but only exists here and in the bundle file supplied with this log. | Someone with push access runs the steps in "Getting this onto GitHub" below. |

---

## Judgment calls

Decisions the plan did not make, each chosen to be easy to undo.

**Upload = received (1.3)**
- A file uploaded as "something else" ticks nothing; it could be anything. The agreement is ticked by signing (3.4).
- A headshot or bio added to a speaker's profile ticks the box on their programs that have **not yet happened**; past programs are left as history.
- Old uploads that arrived before this change are **not** ticked in the database automatically (the plan forbids changing existing rows). The app counts them as received anyway, and the program page offers **Record them as received** for a person to press.
- "Opened that program's submissions" is remembered per browser, as the existing "Mark all as seen" is.

**Duplicates and merging (1.5)**
- Merging is refused when both profiles are booked on the same program, because one booking (with its files) would have to be deleted. Remove one by hand first.
- Notes from both profiles are kept; the vendor flag is kept if either had it.
- Typing a name that exactly matches someone on the roster still uses that person directly, as before.

**Default assignments (1.7)**
- Defaults are decided by the program's **event date**, not the day it is created — so a February 2027 program created in December gets Tara as EMC Chair.
- Defaults are copied onto a program when it is created. Changing a default later does not change existing programs; a **Fill the gaps** button applies defaults to upcoming programs only where a role is empty.
- No one's email is written into the code (the repository is public). The screen offers the defaults agreed on November 20 by matching first names (Deidre, Krista, Jenny, Tara) to the Team list, and saves them only when someone clicks.
- Anyone on the allow-list can change defaults, as anyone can already change a program's people.

**Deadlines and tiers (1.8, 2.1, 2.3)**
- Due dates: agreement 35 days before, bio and headshot 21, outline and slides 14 — the dates already in the invitation email.
- Only "per speaker / per program" is editable per deliverable type, not the due dates, because the dates are also printed in the packet and agreement.
- Urgent items now count toward **Needs attention**, since red means needs attention.
- Open tasks on a program that has already happened are grey, not red, everywhere.
- The speaker's own packet page keeps its simple "due soon" badge; the tiers are for staff screens.
- **Add all to calendar** includes only deadlines still open.

**Dashboard (2.2)**
- Speakers' outstanding deliverables appear on the **coordinator's** list, since chasing them is the coordinator's job.
- Items more than 30 days out are behind a "Show later" link.

**Profiles, bios, import (3.1–3.3)**
- Switching a program back to the default bio keeps its program bio text, in case it is wanted again.
- The import tool only copies plain-text bio files; Word and PDF bios are listed with a Download button for someone to paste by hand. It picks the newest *usable* photo per person. Imported bios are marked as entered by staff, so the speaker is asked to check them.

**Signed agreement (3.4)**
- The signature box is at the end, after the guidelines, so it is signed last.
- Signing again is allowed (for example after a date change); the newest signature counts and earlier ones are kept.
- The exact agreement text the speaker saw is stored with the signature, with a fingerprint (SHA-256), so the PDF is the document they agreed to even if the page's wording changes later.
- The PDF is made by a small built-in writer, so no outside library is loaded.
- On the packet page, the "Signed agreement or something else" upload choice is now "Something else".

**Vendors and the featured card (3.5, 3.6)**
- A vendor's company is the person's **Firm** field. Vendors has its own button in the header.
- The featured card is one PNG plus a caption copied to the clipboard (no zip file). With no usable headshot, the person's initials are used.

**Notes (4.1)**
- Notes are per program and per deliverable type on a program. Nobody can edit a note; you can delete only your own.

**Security, decided for all new database functions**
- Supabase lets anonymous visitors call new functions unless told otherwise. Every staff-only function in this build is explicitly closed to them.

**Tests**
- Three old migration files (`verify_*`) check the private 2026 data, so on an empty test database they complain by design; the new database test ignores only those.
- One old test assertion pinned "uploads are never marked received", which this build reverses; it now checks the new behaviour. One old calendar test now runs with deadlines turned off, since it checks where *programs* fall.
- Three test files need tools that are not on every machine and say so instead
  of failing: `migrations.js` wants Postgres, `screens.js` and half of
  `featured.js` want Playwright. `convert.js` drives headless Chrome directly
  and could not always finish in the time it allowed itself, so roughly one run
  in ten went red for no reason; it now gives itself three goes with a longer
  budget each time and, if the browser still has not finished, skips and says
  so rather than failing. **Installing Playwright (`npm i -D playwright`) makes
  all four of these real checks instead of skipped ones** — worth doing on
  whichever machine is used to sign this off.

**The migration has now been run for real** (November 30, 2026, PostgreSQL
17.12, on a throwaway local cluster — never against the live project). All 33
migration files applied in order to an empty database, this build's file applied
a second time without complaint, and `test/migrations.js` passed all 141 of its
assertions, including the row-level-security checks as staff, as someone not on
the allow-list, and as an anonymous visitor holding a speaker link. The closing
verification query returned 38 rows, every one `ok`; six faults were then
introduced on purpose (a column dropped, row-level security turned off, a
trigger dropped, a seed row deleted, `anon` granted a staff-only function, and
`anon` denied the signing function) and it flagged all six. With Playwright
installed, `convert.js` was conclusive ten runs out of ten, and `screens.js` and
`featured.js` ran their browser halves.

To repeat all of that on another machine:

```
brew install postgresql@17
npm i -D playwright && npx playwright install chromium
LC_ALL=en_US.UTF-8 initdb -U postgres -A trust -D /tmp/pgtest
LC_ALL=en_US.UTF-8 pg_ctl -D /tmp/pgtest -o "-p 55432 -c unix_socket_directories=''" start
PGTEST_HOST=127.0.0.1 PGTEST_PORT=55432 PGTEST_USER=postgres node test/all.js
pg_ctl -D /tmp/pgtest stop && rm -rf /tmp/pgtest
```

### Quality pass — what was tried, and what was found

Tried: bad and huge uploads (11 MB, empty, garbage), an iPhone HEIC photo,
duplicate names, programs in 1999 and 2099, a program with no speakers, a
speaker on five programs, two people editing the same program, every screen at
phone width (390 px) and desktop width in a real browser, a revoked speaker
link against every speaker function, and a signed-out user.

Found and fixed:
1. **Two people editing one program**: the second save silently overwrote the first. Now it is refused, the newer version loads, and the person is told.
2. **A signed-out person opening an "Add to calendar" link** landed on the dashboard after signing in. Now they land on the program.
3. **Adding a speaker from the Speakers tab** skipped the duplicate check. Now it asks.
4. **A privacy leak**: one new database function would have told an anonymous visitor a staff member's email address. Closed.
5. **On a phone**, the Deadlines table hid its buttons off the right edge. Each row is now a small card.

Caught by the tests while building (fixed before commit): a settings save that the
database's security rules would have refused; a database name clash that would have
broken the import on first use; a booking on a past program wrongly ticked; a bio with
no date not counted.

Held up without changes: HEIC, oversize and empty files, revoked links, far past and
future dates, no-speaker programs, five-program speakers, no sideways scrolling at
phone width, no errors on any page.

Noticed, not changed (it was already like this): a few older database functions
can be called by anonymous visitors; all but one check permission inside, and the
one that does not (`inherit_assignee`) needs a program's internal ID to say
anything. The docket and package tables still scroll sideways on a phone.

---

## For the Supabase owner

There is **one** migration file, and it is safe to run more than once:

1. `supabase/migrations/20261130000100_phase_1_3.sql`

It adds tables and columns and replaces some functions. It does **not** change
or delete any existing row. (New columns get default values on existing rows,
and one small settings table is filled in.)

**Apply it in the dashboard SQL editor, not with the CLI.** The Supabase CLI
cannot reach this project: `supabase db push` and `supabase db pull` both return
403, because the role this account holds in NACBA's organization is below the one
the Management API needs for schema access. Every one of the 29 migrations already
applied to this project went through the dashboard editor, and so should this one.

1. Open the project `lnollnddtavdhigkkefy` in the Supabase dashboard → **SQL Editor**.
2. Paste the whole of `supabase/migrations/20261130000100_phase_1_3.sql` and press **Run**.
3. The script ends with a verification query. **Read its result**: every row should
   say `ok`. Any row reading `>>> CHECK THIS` names what is missing; fix that and
   run the file again (it is safe to re-run).

The editor parses the entire script before it executes any of it, so a fault
anywhere silently prevents the whole thing from running — which is why the result
of that last query is the thing to check, rather than the absence of an error.

(If whoever applies this *does* hold a Supabase role with Management API access,
`supabase db push` from the project folder does the same job, and
`supabase migration list` should then show `20261130000100` as applied.)

---

## Before merging

**The order matters: apply the migration first, then merge the pull request.**
Merging publishes the new app at docket.nacba.org straight away.

The staff side degrades quietly if the order slips: every new column and table is
read in its own query, so the existing screens keep working, programs read as 90
minutes, and the new panels are simply empty.

**The speaker side does not.** Signing on screen (3.4) replaced the old
print-sign-and-upload path in `agreement.html`, and the old path is gone. Speaker
links that are already out there stay live, so a speaker who opens their agreement
between the merge and the migration will type their name, press **Sign**, and be
told "That didn't sign. Please try again." — with no other way to return the
agreement. That is the real cost of getting the order wrong, and it falls on
speakers rather than on staff.

So: migration first, and confirm its verification query reads `ok` before merging.

### Five-minute checklist for Tara, once both are done

1. **Sign in** at docket.nacba.org. You should land on the **Dashboard**, and **Programs** should still be there.
2. **Programs → open an upcoming program.** Check the header shows its time and length, and there is a **Deadlines** panel. Click **Add to calendar** on one row and open the file — it should go into Outlook.
3. **Edit program** → set **Length** to 240 → Save → **Copy email** for a speaker and paste it: it should say "4 hours".
4. **Assignments → Defaults and deliverables.** Press **Set these defaults** (or set them by hand) and check the EMC Chair changes on January 1, 2027.
5. **Speakers.** Type part of a name in search and keep typing — it should keep up. Open a speaker and check the **Profile** panel.
6. **Preview a packet** (program page → Preview packet). Open **Read and sign your agreement**: the signature box is at the bottom. Do not sign a real speaker's agreement as a test.
7. **Calendar.** Programs → Calendar: deadlines should show, red only for overdue/urgent.
8. On your **phone**, open the dashboard and a program page — nothing should run off the side.

If anything looks wrong, the code can be rolled back by reverting the merge; the
database changes only add things, so they can stay.

---

## Getting this onto GitHub

Pushing was refused for this session, so the branch exists only in the file
`nacba-build-phase-1-3.bundle`, sent with this log. Someone with push access
to `NACBA1992/nacba-docket` can put it up from their own copy of the repository:

```
git fetch /path/to/nacba-build-phase-1-3.bundle build/phase-1-3:build/phase-1-3
```

```
git push -u origin build/phase-1-3
```

Then open a pull request from `build/phase-1-3` into `main` — **do not merge it
until the migration above has been applied.** (If the bundle is not to hand,
`nacba-build-phase-1-3.patch`, also sent, can be applied with `git am`.)
