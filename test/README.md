# Tests

    node test/all.js

Runs every file below and names the ones that fail. Each file also runs on
its own.

## Smoke test

    node test/smoke.js

Renders the staff app against stub data and **fires the click handlers**.

It exists because of two bugs that shipped on 14 Aug 2026:

- `loadHistory` was deleted by an unrelated edit. Every program card went
  dead, because the function is only reached from a click.
- The **Preview email** button's handler was added but its markup was not.

Both passed a review of the source and a test of `render()`. Neither could
have survived a test that clicked something and asserted on the rendered
output. Check the result, not the edit.

    node test/team.js

Checks the Team screen renders the right controls for an administrator, hides
them from everyone else, and protects the last remaining administrator.

    node test/roster.js

Covers the speaker roster, filtering, a speaker's program history, the
catalogue tab, and the in-person and archive fields on the program form.

    node test/ideas.js

Covers the ideas board: what shows at each status, the schedule-it path,
editing, and that idea category chips write to idea_categories.

    node test/metrics.js

Covers the statistics: the derived maths, that a blank stays blank while a
zero stays zero, the season roll-up, and which past programs get chased.

    node test/runsheet.js

Covers the moderator's run sheet: the four phases, progress, speaker
contacts and pronunciation, the sponsored-program warning, and the ways in
from the program page and the season card.

Assertions here look for markup in context — `class="card"` followed by
`cat-tags` — not just the presence of a word. A check for the text
"Student Loans" passed for weeks while the card rendered no tags at all,
because the filter chips contain the same words.

    node test/calendar.js

Covers the two things asked for on 2 November 2026: the "Needs attention"
roll-up and the month/quarter calendar.

Both are easy to test wrongly. An alert row is in the markup whether the
panel is open or shut, and a program title is on the page whether or not
it reached the calendar — the cards print it too. So every assertion cuts
out the one element it is about first: the roll-up `<button>`, the
`alerts-list` div, or a single month's `<section class="cal-m">`.

The clock is pinned (`todayUTC` is reassigned to 2 Nov 2026) because
"today is marked once", "two of four upcoming" and which programs fall in
Q4 all move with the real date. The fixture deliberately holds a program
either side of the period on show, an archived one, and one of each
condition the roll-up counts.

Note that the day cells, the dots and the per-month list are all rendered
every time; CSS decides which of the three a given width shows. A test
that asserted "the titles are in the cells" would therefore pass on a
phone where they are invisible — hence the separate assertions that the
list exists and that the dots do.

    node test/suggestions.js

Covers the suggestion board and the build plan it doubles as. The list of
statuses and areas is written twice — `SUGG_STATUS` / `SUGG_AREAS` in
`index.html` and the CHECK constraints in the migration — so the first
block reads the migration and compares the two in both directions. A
value the UI offers and the database rejects shows up only as a toast.

    node test/comments.js

Covers commenting on a suggestion.

The thread is shut by default, so almost every assertion about a card
would also pass with the whole feature deleted. The open/shut pair is
what catches that, together with the count on the shut card — and the
helpers cut out one card before asserting anything, because a comment
body and a suggestion title are both on the page regardless.

Two things here are claims about the database, asserted from both sides.
The **Delete** link is an authorisation claim: RLS allows deleting only
your own comment, so offering the button on someone else's is a promise
the database will refuse. And the textarea id is written twice —
`id="sc-body-<id>"` in `suggestionThread()`, `val("sc-body-" + id)` in
`addSuggComment()`. If those drift, Post silently sends an empty body and
the symptom is a toast telling you to write something in a box you just
typed into.

A comment is the only text on that screen somebody else wrote, so
escaping is tested with a real `<script>` tag rather than assumed.

The clock is **not** pinned here, unlike `calendar.js`: nothing in this
feature does date arithmetic, and the timestamps only have to render.

    node test/kinds.js

Covers the eleven program types NACBA runs, added 2 November 2026 at
Rachael Hodgen's request. Checks that all eleven are offered in the order
she listed them, that `paid` is still first and still the default, and
that the two retired types behave: never offered for a new program, but
still offered — and selected — when editing a program already set to one,
so a row saved before the change stays editable.

Also pins the in-person rule, which is the easy thing to get wrong: a
Virtual Workshop session is a workshop but is *not* in person.

Every assertion reads inside the `<select>`, extracted by id. Asserting
the bare label would pass even with an empty dropdown, because program
cards print type labels too — the same trap `roster.js` fell into.

    node test/bio.js

Covers the bio builder, and is the first test to touch `speaker.html` at
all — the page speakers actually see had no coverage until now.

It renders the packet, then asserts the fields are really inside
`<section id="bio">`, extracted by id. That matters here more than
usual: this project has twice shipped a click handler with no markup
behind it, and a bio textarea is invisible in exactly the same way.

It also pins the RPC names and argument names the page sends. A typo in
an RPC name is silent until a speaker presses Save, and no amount of
rendering catches it — so the names are additionally cross-checked
against the migration by hand when they change.

Two traps this harness hit, worth knowing if you extend it: the
bootstrap IIFE at the end of `speaker.html` opens with
`(async function () {`, not an arrow, so cutting it by searching for
`(async () => {` silently truncates the module at `wireBio`. And the
bio load is asynchronous, so assertions about prefilled values must
await a tick or they read empty fields and look like a broken feature.

    node test/assign.js

Covers task assignment: who holds each role on a program, the inheritance
rule, the per-task override, and the bulk Assignments grid.

Three traps drove how this one is written. First, the inheritance rule
exists **twice** — `inherit_assignee` in SQL, for the triggers, and
`inheritedAssignee` in JS, for releasing a task back to the program's
people. They can drift apart silently, so the pure-logic block pins the
JS side including the case and whitespace folding; if you change one,
change both.

Second, a render test cannot see whether the data ever arrives. Every
assertion about a dropdown would still pass if `loadData` never asked for
`program_people`, because the rendered markup is identical when the field
is simply undefined — everything reads "nobody". The last block therefore
greps `index.html` for the query, the upserts (including `onConflict`,
without which an upsert inserts duplicates), and each change handler.

Third, the people on a program started as two columns
(`programs.coordinator_email` / `moderator_email`) and are now a table
keyed on role. A fixture still carrying those columns would hide a
regression, because reading a dropped column returns `undefined` rather
than throwing — so the fixture deliberately omits them, and two
assertions check nothing in the source still reads them.

Worth knowing: `personLabel` and `personFor` read module state, so a test
that calls them before any `draw()` sees an empty team and gets the
fallback. Seed `team` and `progPeople` first.

The set-all control is asserted to start blank. If it ever renders with a
value selected, a `change` event on first paint would write that person
to every upcoming program.

The fixture uses invented addresses (`coord@example.org`). This repo is
public — no real person's email belongs in a committed fixture.

## Added for the Phase 1–3 build (November 2026)

The files below share `test/lib/harness.js` rather than each carrying a copy
of the stubs. Two things about it are deliberate. Its Supabase stub
**records** every call — table, method, payload, filters — so a test asserts
on what would have been written, not only on what was drawn. And
`querySelectorAll("[data-x]")` returns one element per `data-x` attribute that
is really in the rendered HTML, with that tag's real attributes, so a click
handler with no markup behind it has nothing to fire on.

    node test/migrations.js

Applies every migration in `supabase/migrations` to an empty Postgres, in
order, then this build's migration a second time to prove it is safe to
re-run, then asserts on what the database really does: triggers,
token-checked functions, and row level security as the anonymous and
signed-in roles see it. `test/supabase-shim.sql` stands in for the bits of
Supabase a plain Postgres lacks (the two roles, `auth.jwt()`, pgcrypto) —
it is never applied to the real project.

It needs a server: set `PGTEST_HOST` and `PGTEST_PORT`, or have `psql`
reach one on the default socket. With neither it skips. The three
`verify_*` migrations check the private 2026 seed, so on an empty database
they complain by design; their complaint is ignored and every other file
must apply.

    node test/length.js
    node test/packet.js
    node test/agreement.js

1.1, program length. The plan's own test — a 240-minute program says 4 hours
in its invitation — is run against the real `emailParts`, plain text and
pasted HTML. The fixtures are 240 and 45 minutes on purpose: the old
hard-coded "12:00–1:30" is correct for 90 minutes, so a 90-minute fixture
cannot tell whether the literal is still there. The insert and update
payloads are asserted, because a form field that renders but never reaches
the database looks identical on screen. `packet.js` and `agreement.js` cover
the speaker's two pages and grow with later items.

    node test/stats.js

1.2, statistics. The panel and the prompt both say "Record statistics", so
each assertion cuts out one of them by id or class first. Also pins where
the panel sits: above the speakers while it is due, back in its old place
otherwise — and that a catalogue entry is never chased.

    node test/receipts.js

1.3, an upload is a receipt. The fixture carries one item of every kind the
panel must tell apart: uploaded and ticked by the database, uploaded before
the change with the box never ticked, ticked by hand with nothing behind it,
and nothing at all. The one-click "record them" and the Reviewed tick are
fired and the update payloads read back — the Reviewed tick must not touch
`received`. The per-program seen marker is checked from the season's side
(the count clears) and the program's side (this visit still shows NEW).
`submissions.js` used to assert an "unticked" flag; that rule is the one the
build reverses, so that assertion now pins the new behaviour instead.

The harness's `getElementById` returns the element the page actually
rendered with that id, attributes included, so a handler reading
`data-ids` off its own button is tested the way the browser runs it.

    node test/rostertable.js

1.4, the roster table. Search was "broken" because typing re-rendered the
page and discarded the box being typed in, so the test types, runs the
re-render, and asserts the new box has focus back. It also pins the
pre-existing data loss this item fixed: the roster query never loaded
address, headshot location or bio location, so saving the roster's edit
form wrote blanks over them. The save payload is read back to prove the
values on file survive.

    node test/duplicates.js

1.5, duplicates. The thing being prevented is a second profile created
silently, so the near-match case asserts that nothing at all is inserted
until a person picks "this one" or "someone new", and then that exactly one
of those paths was taken. The merge is checked from the screen's side: no
call is made by looking, a No at the confirm writes nothing, and a Yes sends
`merge_speakers` the choices exactly as clicked. What the database then does
with them — bookings moved, uploads kept, the same-program refusal, the log
line — is checked for real in `migrations.js`.

1.6, headshots (in `migrations.js`). The HEIC fix has two halves: the
packet converts in the browser (`bio.js`, `convert.js`), and
`speaker_save_headshot()` checks the bytes itself so the guarantee holds
whatever the browser does. Only the first half was ever tested. The
database half is now run with the real fixtures: `photo.heic` labelled
`image/jpeg` (what Safari does) is refused with a message naming an iPhone
photo; `real.jpg` is stored byte-for-byte; a JPEG cut short is refused; a
PNG labelled JPEG is stored as PNG. Downscaling large images was asked for
only if it did not conflict with the README's "nothing is resized" rule —
it does, so it was not added.

    node test/defaults.js

1.7, default assignments. The boundary in the plan — one EMC Chair through
31 December 2026, the next from 1 January 2027 — is decided by the
program's date, not today's, so it is pinned on both days. `role_default`
(SQL) and `defaultFor` (JS) are a new pair that must agree; `migrations.js`
loads `index.html` and runs both over the same rows and 42 role/date
combinations, and re-checks the old pair (`inherit_assignee` /
`inheritedAssignee`) on tasks created from defaults. The plan's defaults are
matched to the Team list by first name at the click, so the test asserts
the insert carries the fixture team's invented addresses.

    node test/deadlines.js

1.8, deadlines on the calendar. Clock pinned to 30 Nov 2026 with a program
placed so a deadline lands in every tier. Assertions cut out one day cell
inside one month `<section>` before looking, because a program's title is
printed many times on the page. `calendar.js` now pins deadlines off: its
assertions are about where *programs* fall ("December is not in
November"), and a December program's bio deadline legitimately is.

    node test/ics.js

1.9, Add to calendar. The `.ics` is generated for real and read back the
way a calendar program reads it: CRLF endings, folding at 75 octets that
never splits a multi-byte character (the fixture title has em dashes and is
long enough to fold), an all-day DTSTART, escaped commas and semicolons —
an unescaped comma in a title silently truncates the field in Outlook — the
checklist, and a stable UID. The link inside it is then proved by booting
the app with `#p=<id>` in the address and checking where it lands.

    node test/tiers.js

2.1, urgency tiers. Every boundary in the decision table is tested a day
either side with the clock pinned. Then each consumer — task status, gates,
Needs attention, the roll-up, the cards, the docket rows, the calendar — is
checked with fixtures that differ only in tier, so a screen keeping its own
idea of "soon" fails here. A last check greps the source: `<= 7` appears
once, inside `tierOf`.

    node test/dashboard.js

2.2, the dashboard. A program's title appears in three of the four panels,
so every assertion cuts out its panel by id first. The fixture gives the
signed-in person an overdue, an urgent, a later and a done task, a
teammate's task, and a program where they are the coordinator, so "my list"
has to sort by tier, hold back what is later, leave out the done and the
teammate's, and add the speakers to chase. The person filter is driven
through the real `<select>` change.

    node test/scope.js

2.3, per speaker or per program. The same rows are counted both ways by
flipping a type's scope, so the test proves the setting is a reading of the
data and not a rewrite of it. One bug it caught before shipping: the save
was an upsert, and the table's RLS allows update only — Postgres checks the
INSERT policy even for `ON CONFLICT DO UPDATE`, so every change would have
been refused. `migrations.js` now pins that the upsert fails and the update
the app sends succeeds.

    node test/notneeded.js

2.4, not needed. Checks it leaves every count it should (N of M, the
package gap, the tier, the per-speaker "in hand"), that a blank reason and
Cancel both write nothing, and that "for the whole program" marks every open
row of that type. In `migrations.js`: the database refuses not-needed
without a reason, trims and stamps it, tells the speaker's packet, and
clears both on undo.

    node test/profile.js

3.1, global profiles. The panel is cut out by id and checked for each thing
the plan names. The headshot preview is driven with the real PNG fixture
through `speaker_headshot()`, and the staff bio through `staff_save_bio()`.
In `migrations.js`, adding a returning speaker to a new program ticks
headshot and bio from the profile on the way in, never the agreement, and
leaves a booking on a program already held alone.

    node test/programbio.js

3.2, a bio for one program. The rule is that a program bio never overwrites
the default, so the save is read back to prove nothing reaches
`speakers.bio` and no bio RPC is called — only the booking is written.
`packet.js` drives the speaker's side (the choice, the opt-in to make it
the default, and that saving does not ask for it unless ticked), and
`migrations.js` runs `speaker_save_program_bio()` for real: only the opt-in
reaches the profile, switching back keeps the text, a revoked link cannot.

The harness now sets `navigator` with `defineProperty`: Node 22 has a
read-only global `navigator`, so a plain assignment was silently ignored and
clipboard copies fell through to the prompt.

    node test/import.js

3.3, the import tool (built, not run). The order of events is the point:
opening the screen calls only the preview, nothing is written until Copy is
pressed and the confirm answered yes, and exactly the ticked keys are sent.
In `migrations.js` it runs for real against fixtures: the newest usable
photo is chosen over a newer HEIC, a Word bio is listed for a person rather
than copied, a profile already filled is never offered or overwritten (even
when it fills between preview and copy), and running it twice copies
nothing. Writing those checks caught a real bug first: a plpgsql variable
named `id` collided with the `id` column, and the copy would have failed on
its first use.

    node test/signatures.js

3.4, the signed agreement. `agreement.js` holds the strongest check: it
renders `agreement.html` from the commit before this build (in a child
process, `test/lib/old-agreement.js`, since the harness runs one page per
process) and compares every section word for word, for both the standard
and the vendor agreement, so "keep the agreement text as it is" is proved
rather than promised. It then drives the signature — no name or no tick
sends nothing; a proper one sends the tidied name, the tick, the
exceptions and exactly the text shown — and reads the PDF back.
`signatures.js` covers the staff side and checks the PDF's cross-reference
table byte offsets, which a viewer like Acrobat refuses if they are off.
`migrations.js` signs through the token for real: the SHA-256 matches
Node's, the agreement ticks for that program only, anonymous visitors can
neither read nor forge a signature, and staff can read but not edit or
delete one.

    node test/vendors.js

3.5, vendors. Checks the list is built on the existing `vendor` program
type (a sponsored-program presenter is offered, a regular speaker is not),
that adding a vendor already on the roster flags them rather than creating
a second profile, that removing a vendor never deletes the person, and that
the flag is not offered against a database without the column.

    node test/featured.js

3.6, the featured speaker card. In Node: what the card and caption say, and
that one click fetches the headshot, draws, saves a PNG and copies the
caption — including with no headshot. Then the drawing itself runs in real
Chromium through Playwright (skipped where it is not installed), because a
stub canvas would accept anything: the result must be a 1080 × 1080 PNG on
NACBA navy with the photo actually in the circle. Set `CARD_SHOT=/path.png`
to keep the image it drew and look at it.

    node test/notes.js

4.1, notes. The insert payload is read back to prove the browser never
sends an author (`migrations.js` proves the database stamps it even when
one is sent). Delete appears on your own note only, matching RLS; a note
with markup in it is rendered as text; the dashboard's expanded row shows
only the latest note, not the thread.

## The quality pass

    node test/qa.js
    node test/screens.js

`qa.js` pins what the quality pass tried to break: programs in 2099 and
1999, a program with no speakers, a speaker on five programs, two people
saving the same program, a near-duplicate added from the Speakers tab, and
a signed-out person opening a link to a program. The database side —
11 MB files, empty and non-base64 uploads, oversize names and notes, a
revoked link against every speaker function, and which functions an
anonymous visitor can call at all — is the "QA" block in `migrations.js`.

`screens.js` opens every screen in real Chromium at 390 px and at 1280 px
against `test/lib/fake-supabase.js` (fixture data; nothing leaves the
machine) and fails if anything is wider than the window or a page throws.
`SCREENS_OUT=/some/dir` keeps a screenshot of each. Needs Playwright.
