# NACBA Speaker Docket

A shared tracker for NACBA Education Committee webinar operations. Enter a webinar
date and the system generates every deadline that hangs off it — registration open,
speaker package, materials, run of show, follow-up — with an owner on each one.

Built for the 2026 season: 11 programs, 19 speakers.

**Live at https://docket.nacba.org** — repo `NACBA1992/nacba-docket`, database
Supabase `lnollnddtavdhigkkefy`. Both were transferred to NACBA in October 2026.

## What's in this repository

This repo holds **only the application shell**. No speaker names, no email addresses,
no NACBA data of any kind. Everything is stored in Supabase behind an email sign-in.
That split is deliberate: GitHub Pages serves public sites on the free plan, and the
speaker roster includes federal court and Department of Justice addresses that must
not be publicly readable.

```
index.html              the staff app — no build step, nothing to install
speaker.html            the speaker packet page
supabase/migrations/    the database, in order
templates/              the six speaker packet documents
```

`supabase/seed.sql` — the 2026 season — is **git-ignored on purpose**. It carries
speaker contact details, including federal court and Department of Justice
addresses, so it is applied directly and kept outside this repository.

The Supabase publishable key in `index.html` is safe in public source. It is designed
to ship in browser code; access is controlled by row-level security, not by hiding
the key.

## Setup

**1. Apply the database.** With the Supabase CLI linked (see below):

```
supabase db push
```

Every migration is idempotent, so pushing against a database that already has them
is safe. Seed data is applied separately — `supabase/seed.sql` is not a migration,
because it holds speaker contact details and must stay out of this repository.

Seed *before* the change-history migration if you are building a database from
scratch, or the initial import arrives as two hundred log entries.

**2. Add the people who need access.** Nobody sees a single row unless their email is
in `allowed_emails`:

```sql
insert into allowed_emails (email, role, full_name) values
  ('someone@nacba.com', 'coordinator', 'Name Here')
on conflict (email) do update set role = excluded.role;
```

Roles: `admin`, `coordinator`, `moderator`, `marketing`, `emc_chair`, `staff`.
Only `admin` can change the list. Removing someone is a `delete` — they can still
sign in, but see nothing.

**3. Allow the site to receive sign-in links.** In Supabase → Authentication → URL
Configuration, add the published site URL to **Redirect URLs**. Sign-in links fail
silently without this.

**4. Optional but recommended.** In Authentication → Providers → Email, turn off
"Enable sign-ups" once everyone is added. Strangers can otherwise request a link
and create an account — they will see nothing, but there is no reason to allow it.

## How the docket works

`docket_template` holds the 16 canonical deadlines, each as an offset from the event
date. Inserting a program fires a trigger that generates its tasks; adding a speaker
generates their five package items. Adding the 2027 season is one insert per program.

Editing a row in `docket_template` changes the rule for **future** programs only.
Existing tasks are left alone, so a mid-season policy change cannot silently rewrite
history.

The three conflicting materials deadlines in the source documents are resolved here:
materials are **due at T−14**, **overdue at T−7** (the CLE filing cutoff), and the
48-hour item from §6.2 is *QC review complete* — not receipt of materials.

## The dashboard

The app opens on the **Dashboard**; **Programs** is still a tab. Top to bottom:

1. **My list** — everything open that is yours, sorted by tier: tasks assigned
   to you, and, on programs where you are the coordinator, every deliverable a
   speaker still owes, named by who owes it. "Showing" switches to a
   teammate's list. Anything Later is held back behind a count. Each item opens
   its program and has **Add to calendar**.
2. **Deliverables by program** — one line per upcoming program with "N of M
   complete" and its tier. Click it to see, inline, what is missing, who owes
   it, who is chasing it, and the latest note.
3. **Recent programs** — registrations and live attendance for the last five
   programs with statistics, side by side, and a link to the full Analytics.
4. **The next 30 days** — programs and open deadlines, by date.

## The season screen

Programs show as cards or on a calendar; the **Cards / Calendar** toggle sits in the
tab row and the choice is remembered per browser. The calendar runs a month or a
quarter at a time — three months abreast — and `‹ Today ›` steps by one or by three.
Colour follows the cards: red needs attention, blue is on track, grey has already run.
Archived catalogue entries are left off it.

**Deadlines** sit on the calendar too, one per deliverable type per program on
its due date — "Bio · Means Test Update" — coloured by urgency tier: red for
Overdue and Urgent only, amber for Coming up, blue for Later, green once
complete, grey for anything on a program that has already been held. Each one
opens its program, and its title says the tier in words. The **Deadlines**
button beside Month / Quarter hides them, and that choice is remembered too.

On a wide single month the day cells carry the programme titles. Where that will not
fit — three months abreast, or a phone — the cells fall back to dots and the titles
move to a list under the grid. Both are always in the markup; CSS picks one, so only
ever one is read out.

**Needs attention** is a roll-up: one line of counts, closed on arrival, so the
programs start near the top of the screen. Open it for the program-by-program list.
That choice is remembered too.

## How urgent something is

One function, `tierOf()` in `index.html`, decides the urgency of every open
deliverable and task, and every screen that colours by urgency asks it — the
cards, the docket rows and gates, the calendar, Needs attention and the
dashboard:

| Tier | When |
| --- | --- |
| **Overdue** | the due date has passed |
| **Urgent** | due within 7 days, or the program itself is within 14 days |
| **Coming up** | due within 30 days |
| **Later** | more than 30 days out |
| **Complete** / **Not needed** | done, or marked not needed |

Red is used for Overdue and Urgent only. A program that has already been held
is never red: anything still open on it shows grey. Urgent items count toward
Needs attention along with the overdue ones.

## Deadlines, and putting them in Outlook

Each program page has a **Deadlines** panel: every deliverable, its due date,
its tier, how many of how many are in, and who still owes it. **Add to
calendar** on a row saves an `.ics` file — built in the browser, nothing is
sent anywhere — that Outlook, Apple Calendar and Google all open: an all-day
event on the due date, a reminder at 9 a.m. the day before, a checklist of who
owes what, and a link back to the program. **Add all to calendar** saves every
open deadline at once. The dashboard's today list has the same button.

The link is `index.html#p=<program id>`; opening it signs you in as usual and
lands on that program.

## The speaker roster

**Speakers** opens on a table: name, email, how many programs, whether a
headshot and a bio are on file, and the vendor flag. Click a column header to
sort by it, again to reverse. Search matches every word you type anywhere in
the name, firm or email, in any order, so "jenny doling" finds "Jenny L.
Doling, Esq.". The cards are still there behind the **Table / Cards** toggle,
remembered per browser like the season's Cards / Calendar.

**One profile per person.** Each speaker's page opens with their **Profile**:
the default headshot (with **Show** to see it), the default biography in both
lengths, LinkedIn, email, pronunciation and how many programs. Staff can type a
default bio in for a speaker who will not. Whenever anyone is added to a
program — found on the roster or not — their profile's headshot and bio count
as received on that booking straight away (`received_via = 'profile'`), so a
returning speaker is not chased for them again. The agreement is never carried
over. The program page says "headshot and bio from their profile" under each
speaker it applies to.

**A bio for one program.** On their packet page a speaker chooses, for that
program, **Use my default biography** or **Write a biography just for this
program**. A program bio is kept on the booking and never overwrites the
default unless the speaker ticks **Also make this my default biography**.
Staff can do the same from the speaker's row on the program page (Edit), and
that never touches the default at all. Copy and Save .txt on a program page
give the program's bio where it has one; the speaker's own page gives the
default. Switching a program back to the default keeps its text in case it is
wanted again.

**Importing from past programs.** Before headshots and bios lived on the
speaker, they arrived as files on each booking. **Speakers → Import from past
programs** finds them — headshot photos, plain-text bio files, and bios written
for one program — and lists every proposed copy into the matching profile
(matched exactly, through the booking, not by name). Usable items are ticked;
a Word or PDF bio is listed with a Download button, to be pasted by hand. Nothing
is copied until someone presses **Copy** and confirms, and only empty fields are
filled: a profile that already has a headshot or bio is never touched, and that
is re-checked at the moment of copying. Each copy shows in the change history.
This was built as part of the November 2026 build and **has not been run**.

**Duplicates.** Adding a speaker to a program looks on the roster first — by
email, then by name with titles, middle names and suffixes (Esq., J.D., Jr.)
taken out — and if someone matches, asks rather than creating a second
profile. For duplicates that already exist, **Merge duplicates** on the
Speakers screen lists likely pairs and shows two profiles side by side: choose
whose headshot, bio and contact details win, press Merge, confirm. Every
booking of the merged-in profile moves to the one kept, with its deliverables,
uploads and packet link; notes are kept from both; the merge is written to the
change history. It is refused when both are booked on the same program, since
one of those bookings would have to be deleted — remove it by hand first.

## Per speaker or per program

Every speaker owes their own **agreement**, **biography** and **headshot**.
The **webinar outline** and the **slide deck** are owed once per program and
are complete as soon as any one speaker sends them — the program page, the
dashboard, the calendar and the speaker packet all count them that way, and a
co-panelist's packet says "received from a co-panelist". Which is which is a
setting per deliverable type, on **Assignments → Defaults and deliverables**
(`deliverable_types` in the database). Every booking still has its own row for
every type, so switching a type only changes how the rows are counted and can
be switched back without losing anything.

**Not needed.** Any single deliverable can be marked **Not needed…** from the
program page — a judge who sends no photo, a panelist added after the outline
went out — with a short reason, which the database requires and stamps with
who and when. It then leaves every count (N of M, Needs attention, tiers) and
shows as "not needed", with the reason, on the program page and in the
speaker's own packet. A per-program type (outline, slides) can be marked not
needed for the whole program from the Deadlines panel. **Needed after all**
undoes it.

## Default assignments

**Assignments → Default assignments** holds who a new program gets in each
role: Coordinator, Marketing and EMC Chair. Moderator stays per program. Each
default has a start date, and a program takes whoever holds the role on its
**event date** — so a chair who hands over on 1 January is right for every
program either side of it. The defaults are copied onto a program when it is
created (a trigger on `programs`), and from then on that program owns them:
change it on the program and only that program changes. Changing a default
does not reach back into programs already created; **Fill the gaps** applies
the defaults to upcoming programs only where a role has nobody.

`role_default()` in SQL and `defaultFor()` in `index.html` are a pair, like
`inherit_assignee` / `inheritedAssignee`: `test/migrations.js` runs both over
the same rows and fails if they disagree.

No name or address is written into the code. While nothing is set, the
screen offers the defaults agreed on the 20 November 2026 call, matched to the
Team list by first name, and writes them only when someone presses the button.

## Vendors

Deliberately narrow: a **vendor** flag and a short note on the person, and a
**Vendors** list for the Bonanza Week vendors and sponsored programs. It is
not a contact system — a vendor is a row on the speaker roster, their company
is their firm. It builds on the existing `vendor` program type (Sponsored
Webinar / Vendor Program): anyone who has presented one and is not flagged is
offered for the list. The list copies every email in one go or saves a .csv
(generated in the browser; `.csv` files are git-ignored).

## Suggestions, and commenting on them

The **Suggestions** tab is both the suggestion box and the build plan: anyone on
the allow-list can raise a change to the portal, to how we work, or to a document
that ought to exist, and the status says where an item sits rather than how good
it is. Ideas for future *programs* belong in **Ideas** — a different table with a
different shape, deliberately kept apart.

Every suggestion carries a comment thread. The count sits on the card even while
the thread is shut, because feedback nobody can see is feedback nobody gives, and
only one thread opens at a time so fifteen items stay scrollable. The author is
stamped by the database from the signed-in email, never sent by the browser, and
RLS allows you to edit or delete only your own comment — so the **Delete** link
appears on yours and on nobody else's.

Comments are deliberately **not** written to the change log. The row already
records who said what and when, so logging it would write every comment down
twice and bury the field edits the log exists for. See the header of
`supabase/migrations/20261102000600_suggestion_comments.sql`.

## Deploying

Any static host works; the app is one file. For GitHub Pages: Settings → Pages →
Deploy from branch → `main` / root.

## Where this lives

The move to NACBA is done. Both halves went across in October 2026.

**The repo** is `NACBA1992/nacba-docket`, served by GitHub Pages at the custom
domain in `CNAME` — `docket.nacba.org`. Pushing to `main` redeploys the site.
Changing Pages settings or the domain needs admin on the repo.

**The database** was *transferred*, not rebuilt, so the project ref and the
publishable key never changed and nothing in the code needed repointing. It is
still Supabase project `lnollnddtavdhigkkefy`, now in NACBA's organization.

Because the custom domain was set up before the repo moved, the site address
never changed, and speaker packet links kept working. If the domain is ever
retired, every `speaker.html?k=…` link already emailed breaks — see HANDOVER.md.

Keeping this in its own Supabase project — never alongside other data — is what
made the transfer possible at all.

## Editing

Everything that changes week to week is editable in the app: a program's title,
description, date and note; speakers on a program and their confirmation status;
and the persistent speaker record (firm, email, phone, name pronunciation, and
where the headshot and bio are filed).

**A program has a length.** Minutes, 90 unless someone sets it, and any value
is allowed. The invitation email, the speaker packet, the agreement, the run
sheet and the cards all read the start and end time from it, so a 240-minute
workshop says four hours everywhere rather than 12:00–1:30.

**Moving a date is safe.** Tasks store *offsets*, not dates. Due dates are computed
from the program's event date, so changing it shifts the whole docket and every
completed checkbox stays completed.

**Creating a program generates its docket.** Add one with a date and title and its
16 deadlines appear with it. Adding a speaker generates their five package items.

**Every content edit is logged** — which field, old value, new value, who, when —
and shown per program and account-wide. The log is append-only: no policy grants
insert, update, or delete, so it cannot be edited from the app at all. Task
checkboxes and package items are not logged; they already carry their own stamps,
and logging them would bury real edits under routine ticking.

Deleting a speaker from a program removes their package items but leaves the roster
record intact, so their bio and pronunciation survive for the next booking.

## Speaker packet pages

Speakers are not staff and are never on the allowlist, so they cannot sign in.
Each speaker instead gets an unguessable link to `speaker.html?k=<token>` showing
their own program: what is due, on which calendar dates, what NACBA has already
received, and a download for every template.

The link grants **no table access**. Anonymous visitors have no RLS policy on any
table and can read nothing at all. Their entire surface is one security-definer
function, `speaker_packet(token)`, which returns that one speaker's row and records
the visit. Co-speakers appear by name only — never their contact details — and the
internal note and staff docket are not exposed.

Staff create and copy a link from the speaker's row on the program page, and see
whether it has been opened and how often. Setting `revoked = true` on a row in
`speaker_links` kills that link immediately.

`templates/` holds the six packet documents. They are blank templates containing no
speaker data, which is why they can live in a public repository.

## Signing the agreement

The speaker signs `agreement.html` on screen: they type their full legal name,
tick **I agree**, and press **Sign**. The database stamps the time. That
replaces printing, signing, scanning and uploading. The agreement's wording is
unchanged — `test/agreement.js` renders the page from before the change and
compares every section word for word.

A signature is per speaker per program and never carried over. It is stored
in `agreement_signatures` with the exact text the speaker was shown and its
SHA-256, so the signed copy is the document that was agreed to even if the
page's wording changes later. Signing again (say after the date moves) adds a
row; the latest counts and the earlier ones stay. Signing ticks that program's
agreement as received (`received_via = 'signature'`).

The speaker can download a signed PDF straight after signing; staff download
it from the program page (**Download signed PDF**). Either way the PDF is made
in the browser from the stored text — no library, nothing sent anywhere.

As with everything else a speaker can reach, the only way in is a
token-checked security-definer function, `speaker_sign_agreement()`. Anonymous
visitors have no table access; staff can read signatures; nobody can edit or
delete one from the app.

## Notes

Every program has a running **Notes** log, and every deliverable on it has its
own (the **Notes** button on its row under Deadlines). Each note is stamped by
the database with the signed-in person and the time, so it cannot be posted
under someone else's name. It is a log: nobody can reword a note, and you can
delete only your own. The dashboard's expanded program row shows the latest
note on each deliverable and on the program. Like suggestion comments, notes
are not copied into the change history — the note already says who and when.

## Featured speaker cards

**Featured card**, beside each speaker on a program page, makes a 1080 × 1080
image for social posts in one click: the headshot in a circle, name, title,
firm, the program title, its date and time, and the NACBA logo, on NACBA navy.
It downloads as a PNG and a caption is copied to the clipboard at the same
time. With no usable headshot on file, initials stand in and the message says
so. Everything is drawn in the browser from what is already on file.

## Uploads

Speakers send materials from their packet page. Files are held in Postgres
(`speaker_uploads.data`), not Supabase Storage, and every write goes through the
same token check as everything else a speaker can reach.

Storage was the obvious choice and was rejected: it would need either an anonymous
write policy on the bucket — which the publishable key makes world-writable — or an
Edge Function to mint signed upload URLs, which needs deploy access this project
does not have. A 10 MB per-file cap keeps the database well inside the free tier.
If volume ever justifies it, the table is the migration source.

**Uploading marks a deliverable received.** This changed in November 2026; it
used to be that staff ticked the box after reviewing. Now a file arriving from
the packet page ticks the matching box itself (a trigger on `speaker_uploads`),
and a headshot or bio arriving on the speaker's profile ticks it on every
booking that has not happened yet. Received items leave **Needs attention**.
Reviewing is kept as a separate, optional **Reviewed** tick for staff, stamped
with who and when. `deliverables.received_via` records how a box was ticked —
`upload`, `profile`, `signature` or `staff`. A file of kind "something else"
proves nothing on its own and ticks nothing.

Files that arrived before the change still count as received on screen, because
the app reads the evidence as well as the box; the program page offers a
one-click **Record them as received** to bring the database into line.

Staff see arrivals under "What speakers have sent" on the program page and download
one file at a time via `upload_bytes(id)`. List queries never carry the bytes.

## What a speaker has sent, and getting it back out

Three different places hold what a speaker submits, which is why the answer used to
need a click into each packet:

| What | Where it lives | Read it with |
| --- | --- | --- |
| Short and full biography | `speakers.bio`, `speakers.bio_short` | ordinary select |
| Headshot | `speakers.headshot` (`bytea`) | `speaker_headshot(speaker_id)` |
| Files (outline, deck, anything else) | `speaker_uploads.data` | `upload_bytes(id)` |
| Signed agreement | `agreement_signatures` | select, then the PDF is built in the browser |

The bio and the headshot hang off the **person**, not the booking, so a returning
speaker is never asked twice — and a headshot fetched for one program is the same
file as for the next.

`speakers.headshot` is never in a list query. It is capped at 10 MB and would
otherwise be pulled down on every page load; `headshot_at` is the presence flag and
costs nothing. The bytes come down one speaker at a time, only when asked for.

**The panel** on the program page reads all three and shows them per speaker, with
what arrived, when, and whether anyone has reviewed it. Two states are worth
knowing:

- **sent before receipts were automatic** — it is in the portal from before the
  November 2026 change and its box was never ticked. It counts as received; the
  §2.1 grid shows a small ▸ beside the box until someone records it.
- **ticked — nothing in the portal** — the box is ticked but nothing was ever sent
  here. Usually it came by email. Not an error; just not something this app can show
  you.

**Headshots are checked, not trusted.** A photo sent from an iPhone is HEIC, and
Safari reports some of them as `image/jpeg`, so the browser's own label proves
nothing. The packet reads the first bytes of the file: a JPEG, PNG or WebP is sent
exactly as it came, so no detail is lost, and anything else is converted to a
high-quality JPEG in the browser before it is sent. `speaker_save_headshot()` then
checks the bytes again and stores the format the file proves rather than the one it
claims — it also rejects a JPEG or PNG with a missing trailer, which is what an
interrupted upload looks like. Both halves matter: the conversion keeps it painless
for the speaker, the database check keeps it true whatever a future browser does.

**Getting it out.** Download the headshot, copy either bio length, or save both to a
`.txt`, from the program page, the speaker's own page under Speakers, or the season
inbox. The image comes down exactly as the speaker sent it — nothing is resized or
re-encoded on the way in or out, so it is as high-resolution as what they uploaded.

**The season inbox** lists everything that has arrived since you last cleared it,
newest first, with the same buttons. "Mark all as seen" is per person and kept in
your browser, not the database: it is one coordinator's reading position, and
writing it to the database would mean a write on every page view. Opening a
program's page also counts as having seen its submissions, so that program drops
out of the count; the NEW badges stay on its page for the rest of that visit.

### Email alerts are not built, and why

Nothing in this project sends mail, on purpose and not for want of trying. Three
things are needed first, and all three are NACBA's to do:

1. **A shared mailbox** in NACBA's Microsoft 365 tenant — free, no licence. It
   becomes the public From line.
2. **An Entra ID app registration** with `Mail.Send`, **fenced by an Exchange
   application access policy to that one mailbox**. Unscoped, that permission sends
   as any mailbox in the tenant. Treat the missing policy as a blocker, not polish.
3. **One deploy of an edge function** by somebody who holds Supabase deploy access.
   It should be written as a dumb pipe — recipient, subject, body in, send — so that
   the wording stays in the portal and the function never needs redeploying for a
   copy change.

Until then the season inbox is the substitute: it does not come to you, but it does
mean nothing has to be opened to find out whether anything arrived.

## Working with the database

The app deploys itself — pushing to `main` rebuilds the GitHub Pages site. The
database does not. Migrations are a description of the schema; they change nothing
until they are applied.

**One-time setup**

```
supabase login
supabase link --project-ref lnollnddtavdhigkkefy
```

`link` asks for the database password, found under Project Settings → Database.
Neither command should be run by anyone but the project owner.

**Applying changes**

```
supabase db push          # apply anything not yet applied
supabase migration list   # compare local migrations against the remote
```

**Adding a change**

```
supabase migration new whatever_it_does
```

Write idempotent SQL — `create table if not exists`, `create or replace function`,
`drop policy if exists` before `create policy`. Every migration here follows that
rule, so re-running one is never destructive.

**Never point this at the firm's Supabase project.** The NACBA database is
deliberately a separate project so that no automated process, and no session of
Claude, can reach client files.
