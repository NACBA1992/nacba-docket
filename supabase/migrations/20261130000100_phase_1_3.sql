-- ============================================================
--  NACBA Speaker Docket — the Phase 1 to 3 build (November 2026)
--  Safe to re-run. Paste this whole file into the Supabase dashboard SQL
--  editor and Run it -- the CLI cannot reach this project (`db push` returns
--  403). Apply it BEFORE the matching code is merged to main, and read the
--  result of the verification query at the foot of this file: every row
--  should say "ok".
--
--  One file for the whole build, in sections numbered after the items in
--  the build plan (1.1, 1.3, 1.7 ...). Every statement is idempotent:
--  `if not exists`, `create or replace`, `drop ... if exists` before a
--  create. Every new table has row level security on, and anonymous
--  visitors get no table access at all — their only reach is the
--  token-checked security definer functions, as before.
--
--  Nothing in here rewrites an existing row. Where the build needs to
--  change existing data (merging duplicate speakers, importing old
--  headshots and bios) it is a function a person runs later from the app,
--  after a preview — never something this file does on its own.
-- ============================================================


-- ============================================================
--  1.1  How long a program runs
--  programs already carries start_time and end_time from the first
--  schema, but nothing ever read them and every screen said 12:00–1:30.
--  The length is now a number of minutes on the program; any positive
--  value is allowed and 90 is the default, so every existing program
--  reads exactly as it did.
-- ============================================================

alter table programs add column if not exists duration_minutes int not null default 90;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'programs_duration_positive') then
    alter table programs add constraint programs_duration_positive check (duration_minutes > 0);
  end if;
end $$;

comment on column programs.duration_minutes is
  'How long the program runs, in minutes. 90 unless set. The invitation, '
  'the packet and the agreement all read their times from this and start_time.';


-- ------------------------------------------------------------
--  speaker_packet — the speaker's whole view of the system.
--  This is the 20260815000500_name_audio version with additions, each
--  marked "added in this build". Everything it returned before it still
--  returns, in the same shape.
-- ------------------------------------------------------------
create or replace function public.speaker_packet(tok text)
returns jsonb
language plpgsql security definer volatile set search_path = public
as $$
declare link speaker_links%rowtype; out jsonb;
begin
  if tok is null or length(tok) < 16 then return null; end if;
  select * into link from speaker_links where token = tok and revoked = false;
  if not found then return null; end if;

  if not public.is_allowed() then
    update speaker_links
       set open_count = open_count + 1, last_opened_at = now(),
           first_opened_at = coalesce(first_opened_at, now())
     where id = link.id;
  end if;

  select jsonb_build_object(
    'speaker', jsonb_build_object(
      'full_name', s.full_name, 'preferred_title', s.preferred_title,
      'firm', s.firm, 'address', s.address, 'email', s.email,
      'phone', s.phone, 'pronunciation', s.pronunciation,
      'has_name_audio', (s.name_audio is not null)),
    'program', jsonb_build_object(
      'title', p.title, 'description', p.description,
      'event_date', p.event_date, 'kind', p.kind,
      -- added in this build (1.1)
      'start_time', to_char(p.start_time, 'HH24:MI'),
      'duration_minutes', p.duration_minutes),
    'topic', ps.topic, 'confirmation', ps.confirmation,
    -- added in this build (3.4): the latest on-screen signature, if any
    'signature', (select jsonb_build_object('legal_name', a.legal_name, 'signed_at', a.signed_at,
                                            'sha256', a.agreement_sha256, 'exceptions', a.exceptions)
                    from agreement_signatures a where a.program_speaker_id = ps.id
                   order by a.signed_at desc limit 1),
    'co_speakers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'full_name', s2.full_name, 'preferred_title', s2.preferred_title,
               'firm', s2.firm, 'email', s2.email, 'phone', s2.phone,
               'topic', ps2.topic, 'confirmed', (ps2.confirmation = 'confirmed'))
             order by ps2.sort_order)
        from program_speakers ps2 join speakers s2 on s2.id = ps2.speaker_id
       where ps2.program_id = p.id and ps2.id <> ps.id), '[]'::jsonb),
    'deliverables', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item', d.item, 'received', d.received, 'received_on', d.received_on,
               -- added in this build (2.3): one per program, and whether any
               -- speaker on the program has already sent it
               'scope', public.deliverable_scope(d.item),
               -- added in this build (2.4)
               'not_needed', d.not_needed, 'not_needed_reason', d.not_needed_reason,
               'program_received', exists (
                  select 1 from deliverables d2
                    join program_speakers ps2 on ps2.id = d2.program_speaker_id
                   where ps2.program_id = p.id and d2.item = d.item and d2.received))
             order by d.item)
        from deliverables d where d.program_speaker_id = ps.id), '[]'::jsonb),
    'uploads', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', u.id, 'kind', u.kind, 'filename', u.filename,
               'size_bytes', u.size_bytes, 'uploaded_at', u.uploaded_at)
             order by u.uploaded_at desc)
        from speaker_uploads u where u.program_speaker_id = ps.id), '[]'::jsonb)
  ) into out
  from program_speakers ps
  join speakers s on s.id = ps.speaker_id
  join programs  p on p.id = ps.program_id
  where ps.id = link.program_speaker_id;

  return out;
end $$;

revoke all on function public.speaker_packet(text) from public;
grant execute on function public.speaker_packet(text) to anon, authenticated;


-- ============================================================
--  1.3  An upload marks the deliverable received
--  This REPLACES the rule in README "Uploads": a speaker sending
--  something used to leave the box unticked until staff reviewed it.
--  Now arriving is receiving, and the box ticks itself. Reviewing is a
--  separate, optional tick for staff, with its own who-and-when.
--
--  How it arrived is recorded beside it, so "ticked by hand" and "ticked
--  because a file came in" stay distinguishable:
--    upload    a file sent from the packet page
--    profile   the speaker's headshot or bio, held against the person
--    signature signed on screen (3.4)
--    staff     someone ticked the box
--
--  Rows that already exist are not touched. A file that arrived before
--  this migration still shows as received in the app (it reads the
--  evidence, not only the box), and staff can record those boxes with one
--  click from the program page if they want the database to agree.
-- ============================================================

alter table deliverables add column if not exists received_via text not null default '';
alter table deliverables add column if not exists reviewed     boolean not null default false;
alter table deliverables add column if not exists reviewed_by  text not null default '';
alter table deliverables add column if not exists reviewed_at  timestamptz;

comment on column deliverables.received_via is
  'upload | profile | signature | staff — how the box came to be ticked. Empty while not received.';
comment on column deliverables.reviewed is
  'Optional staff tick: someone at NACBA has looked at what arrived. Separate from received.';

-- Who reviewed, and how a hand tick is recorded. Set by the database, never
-- trusted from the browser.
create or replace function public.stamp_deliverable()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.received is distinct from old.received then
    if new.received then
      new.received_on  := coalesce(new.received_on, current_date);
      new.received_via := coalesce(nullif(new.received_via, ''), 'staff');
    else
      new.received_on  := null;
      new.received_via := '';
    end if;
  end if;
  if new.reviewed is distinct from old.reviewed then
    if new.reviewed then
      new.reviewed_at := now();
      new.reviewed_by := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
    else
      new.reviewed_at := null;
      new.reviewed_by := '';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_stamp_deliverable on deliverables;
create trigger trg_stamp_deliverable before update on deliverables
  for each row execute function public.stamp_deliverable();

-- Which deliverable a file kind satisfies. 'other' is the packet's own
-- wording for "signed agreement or something else", so it proves nothing
-- on its own and ticks nothing; the agreement is ticked by signing (3.4).
create or replace function public.item_for_upload(k text)
returns text language sql immutable as $$
  select case k when 'bio' then 'bio' when 'headshot' then 'headshot'
                when 'outline' then 'outline' when 'powerpoint' then 'powerpoint'
                else null end;
$$;

create or replace function public.receive_on_upload()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update deliverables d
     set received = true, received_on = current_date, received_via = 'upload'
   where d.program_speaker_id = new.program_speaker_id
     and d.item = public.item_for_upload(new.kind)
     and not d.received;
  return new;
end $$;

drop trigger if exists trg_receive_on_upload on speaker_uploads;
create trigger trg_receive_on_upload after insert on speaker_uploads
  for each row execute function public.receive_on_upload();

-- The headshot and the bio live on the person, so one arriving satisfies
-- every booking that has not happened yet. Programs already held are left
-- as they were: their record is history.
create or replace function public.receive_from_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.headshot_at is not null and new.headshot_at is distinct from old.headshot_at then
    update deliverables d
       set received = true, received_on = current_date, received_via = 'profile'
      from program_speakers ps join programs p on p.id = ps.program_id
     where d.program_speaker_id = ps.id and ps.speaker_id = new.id
       and d.item = 'headshot' and not d.received and p.event_date >= current_date;
  end if;
  if new.bio_updated_at is not null and new.bio_updated_at is distinct from old.bio_updated_at
     and (btrim(new.bio) <> '' or btrim(new.bio_short) <> '') then
    update deliverables d
       set received = true, received_on = current_date, received_via = 'profile'
      from program_speakers ps join programs p on p.id = ps.program_id
     where d.program_speaker_id = ps.id and ps.speaker_id = new.id
       and d.item = 'bio' and not d.received and p.event_date >= current_date;
  end if;
  return new;
end $$;

drop trigger if exists trg_receive_from_profile on speakers;
create trigger trg_receive_from_profile after update on speakers
  for each row execute function public.receive_from_profile();


-- ============================================================
--  1.4 / 3.5  The vendor flag on a person
--  The roster table (1.4) shows it; the Vendors list (3.5) is built on it.
--  Deliberately narrow: a flag and a short note on the speaker record,
--  not a contact system. programs.kind = 'vendor' already marks a
--  sponsored program; this marks the PERSON, so the Bonanza Week vendors
--  can be listed whether or not they have presented yet.
-- ============================================================

alter table speakers add column if not exists is_vendor   boolean not null default false;
alter table speakers add column if not exists vendor_note text    not null default '';

comment on column speakers.is_vendor is
  'This person is a vendor contact (for example a Bonanza Week vendor), not only a speaker.';
comment on column speakers.vendor_note is
  'Short staff note: company, product, which Bonanza Week, anything worth knowing.';


-- ============================================================
--  1.5  Merging two speaker profiles that are the same person
--  Runs only when a staff member presses Merge, after seeing both
--  profiles side by side. Nothing in this file merges anyone.
--
--  p_keep survives; p_drop is folded into it and removed. Both program
--  histories are kept: every booking of p_drop is moved to p_keep, with
--  its deliverables, uploads and packet link intact (they hang off the
--  booking, not the person). Topic tags are combined.
--
--  p_take says, field by field, whose value wins: 'drop' takes p_drop's,
--  anything else keeps p_keep's. The headshot, the bio and the name
--  recording move as a unit with their own format and date columns, so a
--  headshot is never paired with the other profile's mime type.
--
--  Refused, rather than guessed at, when both people are booked on the
--  same program: one of those two bookings would have to go, with its
--  deliverables and uploads, and that is a decision for a person.
--
--  Logged: the field edits and the removal are logged by log_changes()
--  as usual, and one extra 'merged' row says what was merged into what.
-- ============================================================

create or replace function public.merge_speakers(p_keep uuid, p_drop uuid, p_take jsonb)
returns jsonb
language plpgsql security definer volatile set search_path = public
as $$
declare
  k speakers%rowtype; d speakers%rowtype;
  t jsonb := coalesce(p_take, '{}'::jsonb);
  clash text; moved int;
  pick boolean;
begin
  if not public.is_allowed() then
    return jsonb_build_object('ok', false, 'error', 'Not permitted.');
  end if;
  if p_keep is null or p_drop is null or p_keep = p_drop then
    return jsonb_build_object('ok', false, 'error', 'Choose two different people.');
  end if;
  select * into k from speakers where id = p_keep for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'The profile to keep no longer exists.'); end if;
  select * into d from speakers where id = p_drop for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'The profile to merge in no longer exists.'); end if;

  select string_agg(p.title || ' (' || to_char(p.event_date, 'Mon DD, YYYY') || ')', '; ')
    into clash
    from program_speakers a
    join program_speakers b on b.program_id = a.program_id
    join programs p on p.id = a.program_id
   where a.speaker_id = p_keep and b.speaker_id = p_drop;
  if clash is not null then
    return jsonb_build_object('ok', false, 'error',
      'Both are booked on ' || clash || '. Remove one of those bookings first, then merge.');
  end if;

  -- 1. the bookings, and with them everything that hangs off a booking
  update program_speakers set speaker_id = p_keep where speaker_id = p_drop;
  get diagnostics moved = row_count;

  -- 2. topic tags, combined
  insert into speaker_categories (speaker_id, category_id)
  select p_keep, category_id from speaker_categories where speaker_id = p_drop
  on conflict do nothing;

  -- 3. the record being folded in goes first, so its name is free to take
  delete from speakers where id = p_drop;

  -- 4. the survivor takes whatever was chosen
  update speakers set
    full_name       = case when t->>'full_name'       = 'drop' then d.full_name       else k.full_name end,
    email           = case when t->>'email'           = 'drop' then d.email           else k.email end,
    phone           = case when t->>'phone'           = 'drop' then d.phone           else k.phone end,
    firm            = case when t->>'firm'            = 'drop' then d.firm            else k.firm end,
    preferred_title = case when t->>'preferred_title' = 'drop' then d.preferred_title else k.preferred_title end,
    address         = case when t->>'address'         = 'drop' then d.address         else k.address end,
    pronunciation   = case when t->>'pronunciation'   = 'drop' then d.pronunciation   else k.pronunciation end,
    speaker_type    = case when t->>'speaker_type'    = 'drop' then d.speaker_type    else k.speaker_type end,
    linkedin        = case when t->>'linkedin'        = 'drop' then d.linkedin        else k.linkedin end,
    headshot        = case when t->>'headshot'   = 'drop' then d.headshot        else k.headshot end,
    headshot_mime   = case when t->>'headshot'   = 'drop' then d.headshot_mime   else k.headshot_mime end,
    headshot_at     = case when t->>'headshot'   = 'drop' then d.headshot_at     else k.headshot_at end,
    bio             = case when t->>'bio'        = 'drop' then d.bio             else k.bio end,
    bio_short       = case when t->>'bio'        = 'drop' then d.bio_short       else k.bio_short end,
    bio_updated_at  = case when t->>'bio'        = 'drop' then d.bio_updated_at  else k.bio_updated_at end,
    bio_updated_by  = case when t->>'bio'        = 'drop' then d.bio_updated_by  else k.bio_updated_by end,
    name_audio      = case when t->>'name_audio' = 'drop' then d.name_audio      else k.name_audio end,
    name_audio_mime = case when t->>'name_audio' = 'drop' then d.name_audio_mime else k.name_audio_mime end,
    name_audio_at   = case when t->>'name_audio' = 'drop' then d.name_audio_at   else k.name_audio_at end,
    headshot_location = case when coalesce(k.headshot_location,'') = '' then d.headshot_location else k.headshot_location end,
    bio_location      = case when coalesce(k.bio_location,'') = ''      then d.bio_location      else k.bio_location end,
    is_vendor       = k.is_vendor or d.is_vendor,
    vendor_note     = concat_ws(E'\n', nullif(k.vendor_note,''), nullif(d.vendor_note,'')),
    -- notes are never chosen between: both are kept
    notes           = concat_ws(E'\n', nullif(k.notes,''), nullif(d.notes,''))
  where id = p_keep;

  insert into change_log (table_name, record_id, program_id, label, field, old_value, new_value, changed_by)
  values ('speakers', p_keep, null,
          (select full_name from speakers where id = p_keep), 'merged',
          d.full_name || coalesce(' <' || nullif(d.email,'') || '>', '') || ' merged into ' || k.full_name,
          (select full_name from speakers where id = p_keep) || ' — ' || moved ||
            case when moved = 1 then ' program moved across' else ' programs moved across' end,
          coalesce(nullif(auth.jwt() ->> 'email', ''), 'system'));

  return jsonb_build_object('ok', true, 'kept', p_keep, 'programs_moved', moved);
end $$;

-- Supabase's default privileges grant every new function to anon as well
-- as authenticated, so revoking from public alone would leave anon able to
-- call this (and be told 'Not permitted'). Staff-only functions in this
-- build are revoked from anon explicitly.
revoke all on function public.merge_speakers(uuid, uuid, jsonb) from public, anon;
grant execute on function public.merge_speakers(uuid, uuid, jsonb) to authenticated;


-- ============================================================
--  1.7  Default assignments, by role, with a date they take effect
--  Data, not names in code: one row per role per start date. A program
--  takes whoever holds the role ON ITS EVENT DATE, so a default that
--  changes on 1 January is right for every program either side of it
--  without anybody remembering to switch.
--
--  The defaults are copied into program_people when a program is
--  created, and from then on the program owns them: change one there and
--  it is that program's override. Changing a default later does not
--  reach back into programs already created; the Defaults screen has a
--  "fill the gaps" button for upcoming programs with nobody in a role,
--  which a person presses.
--
--  The inheritance rule itself is unchanged: inherit_assignee (SQL) and
--  inheritedAssignee (JS) still read program_people, so they still agree.
--  role_default here and defaultFor in index.html are the new pair that
--  must agree; test/migrations.js runs both over the same rows.
-- ============================================================

create table if not exists role_defaults (
  id             uuid primary key default gen_random_uuid(),
  role           text not null,
  email          text not null default '',
  effective_from date not null default date '2000-01-01',
  created_at     timestamptz not null default now(),
  created_by     text not null default '',
  unique (role, effective_from)
);

comment on table role_defaults is
  'Who a NEW program gets in a role by default. effective_from is compared with the '
  'program''s event_date; the latest row on or before it wins. Moderator is per program '
  'and normally has no row here.';

alter table role_defaults enable row level security;
drop policy if exists role_defaults_read  on role_defaults;
drop policy if exists role_defaults_write on role_defaults;
create policy role_defaults_read on role_defaults
  for select to authenticated using (public.is_allowed());
create policy role_defaults_write on role_defaults
  for all to authenticated using (public.is_allowed()) with check (public.is_allowed());

create or replace function public.stamp_role_default()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.role  := lower(btrim(new.role));
  new.email := lower(btrim(coalesce(new.email, '')));
  if coalesce(new.created_by, '') = '' then
    new.created_by := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
  end if;
  return new;
end $$;

drop trigger if exists trg_stamp_role_default on role_defaults;
create trigger trg_stamp_role_default before insert or update on role_defaults
  for each row execute function public.stamp_role_default();

-- Who holds `p_role` by default on `p_on`. Mirrored by defaultFor() in JS.
create or replace function public.role_default(p_role text, p_on date)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select rd.email from role_defaults rd
     where rd.role = lower(btrim(coalesce(p_role, '')))
       and rd.effective_from <= coalesce(p_on, current_date)
     order by rd.effective_from desc
     limit 1), '');
$$;

-- A new program gets the defaults for its date. Fires after the docket is
-- generated (triggers run in name order, and trg_generate_docket sorts
-- first), so inserting into program_people re-cascades onto the new tasks
-- through the existing trg_recascade_from_people. Catalogue entries get
-- nobody: they are history, not work.
create or replace function public.apply_role_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.archived, false) then return new; end if;
  insert into program_people (program_id, role, email, set_by)
  select new.id, r.role, public.role_default(r.role, new.event_date), 'default'
    from (select distinct role from role_defaults) r
   where public.role_default(r.role, new.event_date) <> ''
  on conflict (program_id, role) do nothing;
  return new;
end $$;

-- It returns a staff member's address, so anonymous visitors must not be
-- able to call it (Supabase grants new functions to anon by default). The
-- trigger below runs as the owner and is unaffected.
revoke all on function public.role_default(text, date) from public, anon;
grant execute on function public.role_default(text, date) to authenticated;

drop trigger if exists trg_program_defaults on programs;
create trigger trg_program_defaults after insert on programs
  for each row execute function public.apply_role_defaults();


-- ============================================================
--  2.3  Per speaker or per program, set per deliverable type
--  Every speaker owes their own agreement, biography and headshot. The
--  webinar outline and the slide deck are one per PROGRAM: complete when
--  any one speaker sends it. That is the default; staff can change it per
--  type on the Defaults screen.
--
--  Each booking still has its own deliverables row for every type —
--  nothing about how rows are generated changes — so switching a type
--  between the two is only a change in how the rows are read, and can be
--  switched back without losing anything.
-- ============================================================

create table if not exists deliverable_types (
  item       text primary key
             check (item in ('agreement','bio','headshot','outline','powerpoint')),
  scope      text not null default 'speaker' check (scope in ('speaker','program')),
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);

comment on table deliverable_types is
  'speaker = every speaker on a program owes their own | program = one for the whole '
  'program, complete when any speaker sends it.';

insert into deliverable_types (item, scope) values
  ('agreement','speaker'), ('bio','speaker'), ('headshot','speaker'),
  ('outline','program'), ('powerpoint','program')
on conflict (item) do nothing;

alter table deliverable_types enable row level security;
drop policy if exists deliverable_types_read  on deliverable_types;
drop policy if exists deliverable_types_write on deliverable_types;
create policy deliverable_types_read on deliverable_types
  for select to authenticated using (public.is_allowed());
create policy deliverable_types_write on deliverable_types
  for update to authenticated using (public.is_allowed()) with check (public.is_allowed());

create or replace function public.stamp_deliverable_type()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
  return new;
end $$;

drop trigger if exists trg_stamp_deliverable_type on deliverable_types;
create trigger trg_stamp_deliverable_type before update on deliverable_types
  for each row execute function public.stamp_deliverable_type();

create or replace function public.deliverable_scope(p_item text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select scope from deliverable_types where item = p_item),
                  case when p_item in ('outline','powerpoint') then 'program' else 'speaker' end);
$$;
-- Called from speaker_packet, which runs as the owner; nobody else needs it.
revoke all on function public.deliverable_scope(text) from public, anon;
grant execute on function public.deliverable_scope(text) to authenticated;


-- ============================================================
--  2.4  "Not needed", with a reason
--  Any single deliverable can be marked not needed — a judge who will not
--  send slides, a panelist added after the outline went out. It then
--  leaves every count. A reason is required, so a year later the row still
--  says why; who and when are stamped by the database.
-- ============================================================

alter table deliverables add column if not exists not_needed        boolean not null default false;
alter table deliverables add column if not exists not_needed_reason text    not null default '';
alter table deliverables add column if not exists not_needed_by     text    not null default '';
alter table deliverables add column if not exists not_needed_at     timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'deliverables_not_needed_reason') then
    alter table deliverables add constraint deliverables_not_needed_reason
      check (not not_needed or length(btrim(not_needed_reason)) between 1 and 200);
  end if;
end $$;

-- stamp_deliverable (1.3) learns the who-and-when of "not needed".
create or replace function public.stamp_deliverable()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.received is distinct from old.received then
    if new.received then
      new.received_on  := coalesce(new.received_on, current_date);
      new.received_via := coalesce(nullif(new.received_via, ''), 'staff');
    else
      new.received_on  := null;
      new.received_via := '';
    end if;
  end if;
  if new.reviewed is distinct from old.reviewed then
    if new.reviewed then
      new.reviewed_at := now();
      new.reviewed_by := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
    else
      new.reviewed_at := null;
      new.reviewed_by := '';
    end if;
  end if;
  if new.not_needed is distinct from old.not_needed then
    if new.not_needed then
      new.not_needed_at := now();
      new.not_needed_by := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
      new.not_needed_reason := btrim(new.not_needed_reason);
    else
      new.not_needed_at := null;
      new.not_needed_by := '';
      new.not_needed_reason := '';
    end if;
  end if;
  return new;
end $$;


-- ============================================================
--  3.1  One profile per person, pulled into every booking
--  The headshot and the default biography live on the speaker (since
--  20261102000200). What was missing: a NEW booking did not know. It got
--  five unticked boxes, so a returning speaker with a headshot and a bio
--  on file was chased for both again. Now, when anyone is added to a
--  program — matched on the roster or not — their profile's headshot and
--  bio tick those boxes on the way in, recorded as received_via
--  'profile'. The agreement is never carried over: it is per program.
--  Bookings added to programs already held are left alone.
--
--  Runs after trg_generate_deliverables (triggers fire in name order).
-- ============================================================

create or replace function public.profile_into_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare s speakers%rowtype;
begin
  -- A booking added to a program already held is history being recorded,
  -- not work to be done: leave its boxes as they are, as 1.3 does.
  if exists (select 1 from programs where id = new.program_id and event_date < current_date) then
    return new;
  end if;
  select * into s from speakers where id = new.speaker_id;
  if s.headshot is not null then
    update deliverables set received = true, received_on = current_date, received_via = 'profile'
     where program_speaker_id = new.id and item = 'headshot' and not received;
  end if;
  if btrim(coalesce(s.bio,'')) <> '' or btrim(coalesce(s.bio_short,'')) <> '' then
    update deliverables set received = true, received_on = current_date, received_via = 'profile'
     where program_speaker_id = new.id and item = 'bio' and not received;
  end if;
  return new;
end $$;

drop trigger if exists trg_profile_into_booking on program_speakers;
create trigger trg_profile_into_booking after insert on program_speakers
  for each row execute function public.profile_into_booking();


-- ============================================================
--  3.2  A biography for one program, without touching the default
--  A booking either uses the speaker's default bio (the profile's) or
--  carries its own, written for that program — a different angle for a
--  different audience. A program bio NEVER overwrites the default unless
--  the speaker ticks "also make this my default"; staff editing a
--  program bio never touches the default at all.
-- ============================================================

alter table program_speakers add column if not exists bio_mode          text not null default 'default';
alter table program_speakers add column if not exists program_bio       text not null default '';
alter table program_speakers add column if not exists program_bio_short text not null default '';
alter table program_speakers add column if not exists program_bio_at    timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'program_speakers_bio_mode') then
    alter table program_speakers add constraint program_speakers_bio_mode
      check (bio_mode in ('default','program'));
  end if;
end $$;

comment on column program_speakers.bio_mode is
  'default = this program uses the speaker''s profile bio | program = program_bio below.';

-- The booking a token belongs to.
create or replace function public.booking_from_token(tok text)
returns uuid language plpgsql security definer stable set search_path = public as $$
declare link speaker_links%rowtype;
begin
  if tok is null or length(tok) < 16 then return null; end if;
  select * into link from speaker_links where token = tok and revoked = false;
  if not found then return null; end if;
  return link.program_speaker_id;
end $$;
revoke all on function public.booking_from_token(text) from public, anon;

-- speaker_bio, as in 20261102000200, plus this booking's choice.
create or replace function public.speaker_bio(tok text)
returns jsonb
language plpgsql security definer stable set search_path = public
as $$
declare
  sid uuid := public.speaker_from_token(tok);
  bid uuid := public.booking_from_token(tok);
  s   speakers%rowtype;
  b   program_speakers%rowtype;
begin
  if sid is null then
    return jsonb_build_object('ok', false, 'error', 'This link is no longer active.');
  end if;
  select * into s from speakers where id = sid;
  select * into b from program_speakers where id = bid;
  return jsonb_build_object(
    'ok',             true,
    'full_name',      s.full_name,
    'firm',           s.firm,
    'title',          s.preferred_title,
    'bio',            s.bio,
    'bio_short',      s.bio_short,
    'linkedin',       s.linkedin,
    'bio_updated_at', s.bio_updated_at,
    'bio_updated_by', s.bio_updated_by,
    'has_headshot',   s.headshot is not null,
    'headshot_at',    s.headshot_at,
    -- added in this build (3.2)
    'bio_mode',          b.bio_mode,
    'program_bio',       b.program_bio,
    'program_bio_short', b.program_bio_short,
    'program_bio_at',    b.program_bio_at
  );
end $$;

revoke all on function public.speaker_bio(text) from public;
grant execute on function public.speaker_bio(text) to anon, authenticated;

-- The speaker chooses, for this program only. With p_also_default the same
-- text becomes their default too — the only path by which a program bio
-- reaches the profile.
create or replace function public.speaker_save_program_bio(
  tok             text,
  p_mode          text,
  p_bio           text,
  p_bio_short     text,
  p_also_default  boolean
)
returns jsonb
language plpgsql security definer volatile set search_path = public
as $$
declare
  sid uuid := public.speaker_from_token(tok);
  bid uuid := public.booking_from_token(tok);
begin
  if sid is null or bid is null then
    return jsonb_build_object('ok', false, 'error', 'This link is no longer active.');
  end if;
  if coalesce(p_mode, '') not in ('default', 'program') then
    return jsonb_build_object('ok', false, 'error', 'Choose your default biography or one for this program.');
  end if;
  if length(coalesce(p_bio, '')) > 20000 or length(coalesce(p_bio_short, '')) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'That is longer than we can store.');
  end if;
  if p_mode = 'program' and btrim(coalesce(p_bio,'')) = '' and btrim(coalesce(p_bio_short,'')) = '' then
    return jsonb_build_object('ok', false, 'error', 'Write the biography for this program first.');
  end if;

  if p_mode = 'program' then
    update program_speakers
       set bio_mode = 'program', program_bio = coalesce(p_bio, ''),
           program_bio_short = coalesce(p_bio_short, ''), program_bio_at = now()
     where id = bid;
  else
    -- Back to the default. The program text is kept, in case they switch back.
    update program_speakers set bio_mode = 'default' where id = bid;
  end if;

  if p_mode = 'program' and coalesce(p_also_default, false) then
    update speakers
       set bio = coalesce(p_bio, ''), bio_short = coalesce(p_bio_short, ''),
           bio_updated_at = now(), bio_updated_by = 'speaker'
     where id = sid;
  end if;

  -- What this booking now has counts as its biography.
  update deliverables d
     set received = true, received_on = current_date, received_via = 'upload'
   where d.program_speaker_id = bid and d.item = 'bio' and not d.received
     and (p_mode = 'program'
          or exists (select 1 from speakers s where s.id = sid
                      and (btrim(s.bio) <> '' or btrim(s.bio_short) <> '')));

  return jsonb_build_object('ok', true, 'mode', p_mode, 'saved_at', now());
end $$;

revoke all on function public.speaker_save_program_bio(text,text,text,text,boolean) from public;
grant execute on function public.speaker_save_program_bio(text,text,text,text,boolean) to anon, authenticated;

-- receive_from_profile (1.3), now leaving alone a booking that has its
-- own program bio: a change to the default is not that program's bio.
create or replace function public.receive_from_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.headshot_at is not null and new.headshot_at is distinct from old.headshot_at then
    update deliverables d
       set received = true, received_on = current_date, received_via = 'profile'
      from program_speakers ps join programs p on p.id = ps.program_id
     where d.program_speaker_id = ps.id and ps.speaker_id = new.id
       and d.item = 'headshot' and not d.received and p.event_date >= current_date;
  end if;
  if new.bio_updated_at is not null and new.bio_updated_at is distinct from old.bio_updated_at
     and (btrim(new.bio) <> '' or btrim(new.bio_short) <> '') then
    update deliverables d
       set received = true, received_on = current_date, received_via = 'profile'
      from program_speakers ps join programs p on p.id = ps.program_id
     where d.program_speaker_id = ps.id and ps.speaker_id = new.id
       and ps.bio_mode = 'default'
       and d.item = 'bio' and not d.received and p.event_date >= current_date;
  end if;
  return new;
end $$;


-- ============================================================
--  3.3  Importing headshots and bios from past programs into profiles
--  BUILT, NOT RUN. Nothing in this file copies anything. A staff member
--  opens Speakers → Import from past programs, sees every proposed copy
--  (the preview below), unticks any they disagree with, and confirms.
--
--  Where old material lives:
--    speaker_uploads, kind 'headshot'  photos sent per booking before the
--                                      headshot moved onto the person
--    speaker_uploads, kind 'bio'       bio files; only plain text can be
--                                      read here — a Word or PDF bio is
--                                      listed, to be downloaded and pasted
--    program_speakers.program_bio      a bio written for one program (3.2)
--
--  The match is exact: the booking belongs to the speaker, so there is no
--  guessing by name. Duplicate profiles are a separate job (1.5, merge).
--
--  Only ever fills an EMPTY field. A profile that already has a headshot
--  or a bio is never offered, and is re-checked at the moment of copying,
--  so two people importing at once cannot overwrite each other.
-- ============================================================

-- What an image really is, from its bytes (as speaker_save_headshot does).
-- Null for anything that is not a complete JPEG, PNG or WebP.
create or replace function public.image_kind(b bytea)
returns text language sql immutable as $$
  select case
    when b is null or octet_length(b) < 12 or octet_length(b) > 10485760 then null
    when substring(b from 1 for 3) = '\xffd8ff'::bytea
         and substring(b from octet_length(b) - 1 for 2) = '\xffd9'::bytea then 'image/jpeg'
    when substring(b from 1 for 8) = '\x89504e470d0a1a0a'::bytea
         and substring(b from octet_length(b) - 7 for 8) = '\x49454e44ae426082'::bytea then 'image/png'
    when substring(b from 1 for 4) = '\x52494646'::bytea
         and substring(b from 9 for 4) = '\x57454250'::bytea then 'image/webp'
    else null end;
$$;

-- Bytes to text, or null if they are not valid UTF-8 text.
create or replace function public.text_or_null(b bytea)
returns text language plpgsql immutable as $$
begin
  if b is null or octet_length(b) > 200000 then return null; end if;
  return btrim(convert_from(b, 'UTF8'));
exception when others then
  return null;
end $$;

create or replace function public.import_profiles_preview()
returns jsonb
language plpgsql security definer stable set search_path = public
as $$
begin
  if not public.is_allowed() then
    return jsonb_build_object('ok', false, 'error', 'Not permitted.');
  end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(x order by x->>'speaker', x->>'kind', x->>'event_date' desc) from (

      -- headshots: the newest usable photo per speaker with none on file
      select jsonb_build_object(
               'kind', 'headshot', 'source', 'upload', 'key', 'u:' || u.id,
               'speaker_id', s.id, 'speaker', s.full_name,
               'program', p.title, 'event_date', p.event_date,
               'upload_id', u.id, 'filename', u.filename, 'size_bytes', u.size_bytes,
               'format', public.image_kind(u.data),
               'ok', public.image_kind(u.data) is not null,
               'reason', case when public.image_kind(u.data) is null
                              then 'Not a complete JPEG, PNG or WebP — download it and check'
                              else '' end) as x
        from (select distinct on (ps.speaker_id) u.*, ps.speaker_id as sid, ps.program_id as pid
                from speaker_uploads u join program_speakers ps on ps.id = u.program_speaker_id
               where u.kind = 'headshot'
               order by ps.speaker_id, (public.image_kind(u.data) is not null) desc, u.uploaded_at desc) u
        join speakers s on s.id = u.sid and s.headshot is null
        join programs p on p.id = u.pid

      union all

      -- bios written for one program, for a speaker with no default
      select jsonb_build_object(
               'kind', 'bio', 'source', 'program_bio', 'key', 'p:' || ps.id,
               'speaker_id', s.id, 'speaker', s.full_name,
               'program', p.title, 'event_date', p.event_date,
               'program_speaker_id', ps.id,
               'excerpt', left(coalesce(nullif(btrim(ps.program_bio_short),''), btrim(ps.program_bio)), 240),
               'words', coalesce(array_length(regexp_split_to_array(nullif(btrim(ps.program_bio),''), '\s+'), 1), 0),
               'ok', true, 'reason', '')
        from (select distinct on (ps.speaker_id) ps.*
                from program_speakers ps
               where btrim(ps.program_bio) <> '' or btrim(ps.program_bio_short) <> ''
               order by ps.speaker_id, ps.program_bio_at desc nulls last) ps
        join speakers s on s.id = ps.speaker_id and btrim(s.bio) = '' and btrim(s.bio_short) = ''
        join programs p on p.id = ps.program_id

      union all

      -- bio files: plain text can be copied; anything else is listed
      select jsonb_build_object(
               'kind', 'bio', 'source', 'upload', 'key', 'u:' || u.id,
               'speaker_id', s.id, 'speaker', s.full_name,
               'program', p.title, 'event_date', p.event_date,
               'upload_id', u.id, 'filename', u.filename, 'size_bytes', u.size_bytes,
               'excerpt', left(public.text_or_null(u.data), 240),
               'ok', public.text_or_null(u.data) is not null and public.text_or_null(u.data) <> ''
                     and (lower(u.filename) like '%.txt' or u.mime like 'text/plain%'),
               'reason', case when (lower(u.filename) like '%.txt' or u.mime like 'text/plain%')
                                   and coalesce(public.text_or_null(u.data),'') <> '' then ''
                              else 'A ' || coalesce(nullif(upper(substring(u.filename from '\.([A-Za-z0-9]+)$')),''), 'non-text') ||
                                   ' file cannot be read here — download it and paste the text into the profile' end)
        from speaker_uploads u
        join program_speakers ps on ps.id = u.program_speaker_id
        join speakers s on s.id = ps.speaker_id and btrim(s.bio) = '' and btrim(s.bio_short) = ''
        join programs p on p.id = ps.program_id
       where u.kind = 'bio'
    ) q), '[]'::jsonb));
end $$;

revoke all on function public.import_profiles_preview() from public, anon;
grant execute on function public.import_profiles_preview() to authenticated;

-- Copy exactly the items a person ticked, each re-checked now. p_keys is the
-- list of 'key' values from the preview. Returns what was copied and what
-- was skipped, and why.
create or replace function public.import_profiles_apply(p_keys jsonb)
returns jsonb
language plpgsql security definer volatile set search_path = public
as $$
declare
  -- v_ prefix: a bare `id` collides with the id column inside the queries
  k text; v_id uuid; u speaker_uploads%rowtype; ps program_speakers%rowtype; sid uuid;
  copied int := 0; skipped jsonb := '[]'::jsonb; t text; fmt text;
begin
  if not public.is_allowed() then
    return jsonb_build_object('ok', false, 'error', 'Not permitted.');
  end if;
  for k in select jsonb_array_elements_text(coalesce(p_keys, '[]'::jsonb)) loop
    begin
      v_id := substring(k from 3)::uuid;
    exception when others then
      skipped := skipped || jsonb_build_object('key', k, 'why', 'not recognised'); continue;
    end;

    if k like 'u:%' then
      select * into u from speaker_uploads where speaker_uploads.id = v_id;
      if not found then skipped := skipped || jsonb_build_object('key', k, 'why', 'the file is gone'); continue; end if;
      select speaker_id into sid from program_speakers where program_speakers.id = u.program_speaker_id;

      if u.kind = 'headshot' then
        fmt := public.image_kind(u.data);
        if fmt is null then skipped := skipped || jsonb_build_object('key', k, 'why', 'not a usable image'); continue; end if;
        update speakers set headshot = u.data, headshot_mime = fmt, headshot_at = u.uploaded_at
         where speakers.id = sid and headshot is null;
        if found then copied := copied + 1;
        else skipped := skipped || jsonb_build_object('key', k, 'why', 'a headshot is already on file'); end if;

      elsif u.kind = 'bio' then
        t := public.text_or_null(u.data);
        if coalesce(t,'') = '' or not (lower(u.filename) like '%.txt' or u.mime like 'text/plain%') then
          skipped := skipped || jsonb_build_object('key', k, 'why', 'not a plain text file'); continue;
        end if;
        update speakers set bio = left(t, 20000), bio_updated_at = u.uploaded_at, bio_updated_by = 'staff'
         where speakers.id = sid and btrim(bio) = '' and btrim(bio_short) = '';
        if found then copied := copied + 1;
        else skipped := skipped || jsonb_build_object('key', k, 'why', 'a bio is already on file'); end if;
      else
        skipped := skipped || jsonb_build_object('key', k, 'why', 'not a headshot or a bio');
      end if;

    elsif k like 'p:%' then
      select * into ps from program_speakers where program_speakers.id = v_id;
      if not found then skipped := skipped || jsonb_build_object('key', k, 'why', 'the booking is gone'); continue; end if;
      update speakers set bio = left(ps.program_bio, 20000), bio_short = left(ps.program_bio_short, 2000),
             bio_updated_at = coalesce(ps.program_bio_at, now()), bio_updated_by = 'staff'
       where speakers.id = ps.speaker_id and btrim(bio) = '' and btrim(bio_short) = ''
         and (btrim(ps.program_bio) <> '' or btrim(ps.program_bio_short) <> '');
      if found then copied := copied + 1;
      else skipped := skipped || jsonb_build_object('key', k, 'why', 'a bio is already on file'); end if;
    else
      skipped := skipped || jsonb_build_object('key', k, 'why', 'not recognised');
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'copied', copied, 'skipped', skipped);
end $$;

revoke all on function public.import_profiles_apply(jsonb) from public, anon;
grant execute on function public.import_profiles_apply(jsonb) to authenticated;


-- ============================================================
--  3.4  Signing the speaker agreement on screen
--  Replaces print, sign, scan and upload. The speaker types their full
--  legal name, ticks "I agree", and presses Sign; the time is stamped by
--  the database. One signature per speaker per program — an agreement is
--  never carried over to another program. Signing again (say after the
--  date moves) adds a new row; the latest one is the one that counts, and
--  the earlier ones stay as the record.
--
--  What is stored is what was shown: the agreement text exactly as the
--  speaker's page rendered it, with its SHA-256, so the PDF staff download
--  later is the document that was agreed to, even if the wording on the
--  page changes afterwards.
--
--  Anonymous visitors get no table access. Their only way in is
--  speaker_sign_agreement(), which checks the packet token like every
--  other speaker function. Staff can read signatures; nobody can edit or
--  delete one from the app (no write policy at all).
-- ============================================================

create table if not exists agreement_signatures (
  id                 uuid primary key default gen_random_uuid(),
  program_speaker_id uuid not null references program_speakers(id) on delete cascade,
  legal_name         text not null check (length(btrim(legal_name)) between 2 and 200),
  agreed             boolean not null check (agreed),
  exceptions         text not null default '',
  agreement_text     text not null,
  agreement_sha256   text not null,
  speaker_name       text not null default '',
  speaker_email      text not null default '',
  program_title      text not null default '',
  event_date         date,
  user_agent         text not null default '',
  signed_at          timestamptz not null default now()
);

create index if not exists agreement_signatures_ps_idx
  on agreement_signatures (program_speaker_id, signed_at desc);

alter table agreement_signatures enable row level security;
drop policy if exists agreement_signatures_read on agreement_signatures;
create policy agreement_signatures_read on agreement_signatures
  for select to authenticated using (public.is_allowed());
-- deliberately no insert / update / delete policy

create or replace function public.speaker_sign_agreement(
  tok          text,
  p_legal_name text,
  p_agree      boolean,
  p_exceptions text,
  p_text       text,
  p_user_agent text
)
returns jsonb
language plpgsql security definer volatile set search_path = public
as $$
declare
  bid uuid := public.booking_from_token(tok);
  ps program_speakers%rowtype; s speakers%rowtype; p programs%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p_legal_name, ''), '\s+', ' ', 'g'));
  v_hash text; v_at timestamptz;
begin
  if bid is null then
    return jsonb_build_object('ok', false, 'error', 'This link is no longer active.');
  end if;
  if length(v_name) < 2 or length(v_name) > 200 then
    return jsonb_build_object('ok', false, 'error', 'Type your full legal name to sign.');
  end if;
  if not coalesce(p_agree, false) then
    return jsonb_build_object('ok', false, 'error', 'Tick "I agree" to sign.');
  end if;
  if length(coalesce(p_text, '')) < 200 or length(p_text) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'The agreement did not load completely. Please reload the page and sign again.');
  end if;
  if length(coalesce(p_exceptions, '')) > 5000 then
    return jsonb_build_object('ok', false, 'error', 'The exceptions note is too long. Please shorten it.');
  end if;

  select * into ps from program_speakers where id = bid;
  select * into s  from speakers where id = ps.speaker_id;
  select * into p  from programs where id = ps.program_id;
  v_hash := encode(sha256(convert_to(p_text, 'UTF8')), 'hex');

  insert into agreement_signatures (program_speaker_id, legal_name, agreed, exceptions,
      agreement_text, agreement_sha256, speaker_name, speaker_email, program_title,
      event_date, user_agent)
  values (bid, v_name, true, btrim(coalesce(p_exceptions, '')), p_text, v_hash,
      s.full_name, s.email, p.title, p.event_date, left(coalesce(p_user_agent, ''), 300))
  returning signed_at into v_at;

  update deliverables
     set received = true, received_on = current_date, received_via = 'signature'
   where program_speaker_id = bid and item = 'agreement' and not received;

  return jsonb_build_object('ok', true, 'signed_at', v_at, 'legal_name', v_name, 'sha256', v_hash);
end $$;

revoke all on function public.speaker_sign_agreement(text,text,boolean,text,text,text) from public;
grant execute on function public.speaker_sign_agreement(text,text,boolean,text,text,text) to anon, authenticated;


-- ============================================================
--  4.1  A running notes log, on every program and every deliverable
--  "Called Blair, slides by Friday." One thread per program, and one per
--  deliverable type on a program (item set). The author is stamped by
--  the database from the signed-in email, exactly as suggestion comments
--  are, so a note cannot be posted under someone else's name.
--
--  It is a log: nobody can edit a note. You can delete your own (for the
--  typo you notice straight away); nobody else's. Like comments, notes are
--  not written to change_log — the row already says who and when.
-- ============================================================

create table if not exists notes (
  id         uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs(id) on delete cascade,
  item       text check (item in ('agreement','bio','headshot','outline','powerpoint')),
  body       text not null check (length(btrim(body)) between 1 and 4000),
  author     text not null default '',
  created_at timestamptz not null default now()
);

comment on column notes.item is
  'Null for a note on the program itself; otherwise the deliverable type the note is about.';

create index if not exists notes_thread_idx on notes (program_id, item, created_at);

alter table notes enable row level security;
drop policy if exists notes_read   on notes;
drop policy if exists notes_insert on notes;
drop policy if exists notes_delete on notes;
create policy notes_read on notes
  for select to authenticated using (public.is_allowed());
create policy notes_insert on notes
  for insert to authenticated with check (public.is_allowed());
create policy notes_delete on notes
  for delete to authenticated
  using (public.is_allowed() and lower(author) = lower(coalesce(auth.jwt() ->> 'email', '')));
-- deliberately no update policy: a note is never reworded

create or replace function public.stamp_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.author     := coalesce(nullif(auth.jwt() ->> 'email', ''), '');
  new.created_at := now();
  new.body       := btrim(new.body);
  return new;
end $$;

drop trigger if exists trg_stamp_note on notes;
create trigger trg_stamp_note before insert on notes
  for each row execute function public.stamp_note();


-- ============================================================
--  Verification
--
--  This project's migrations are applied by pasting them into the
--  Supabase dashboard SQL editor, which shows the result of the LAST
--  statement only -- so every check below is one query. Read the
--  result: every row should say "ok". Anything else names what is
--  missing, and the rest of this file can safely be run again.
--
--  Nothing here writes. It is only catalogue lookups, so it is also
--  harmless on a database where the build is already applied.
-- ============================================================

with col(t, c) as (
  values ('programs','duration_minutes'),
         ('deliverables','received_via'),  ('deliverables','reviewed'),
         ('deliverables','reviewed_by'),   ('deliverables','reviewed_at'),
         ('deliverables','not_needed'),    ('deliverables','not_needed_reason'),
         ('deliverables','not_needed_by'), ('deliverables','not_needed_at'),
         ('speakers','is_vendor'),         ('speakers','vendor_note'),
         ('program_speakers','bio_mode'),  ('program_speakers','program_bio'),
         ('program_speakers','program_bio_short'),
         ('program_speakers','program_bio_at')
),
tbl(t) as (
  values ('role_defaults'), ('deliverable_types'),
         ('agreement_signatures'), ('notes')
),
trg(n) as (
  values ('trg_stamp_deliverable'),      ('trg_receive_on_upload'),
         ('trg_receive_from_profile'),   ('trg_stamp_role_default'),
         ('trg_program_defaults'),       ('trg_stamp_deliverable_type'),
         ('trg_profile_into_booking'),   ('trg_stamp_note')
),
-- Staff-only functions: anonymous visitors must NOT be able to call these.
anon_closed(sig) as (
  values ('public.merge_speakers(uuid,uuid,jsonb)'),
         ('public.role_default(text,date)'),
         ('public.deliverable_scope(text)'),
         ('public.booking_from_token(text)'),
         ('public.import_profiles_preview()'),
         ('public.import_profiles_apply(jsonb)')
),
-- Speaker-link functions: anonymous visitors MUST be able to call these,
-- or the packet and the agreement stop working for speakers.
anon_open(sig) as (
  values ('public.speaker_packet(text)'),
         ('public.speaker_bio(text)'),
         ('public.speaker_save_program_bio(text,text,text,text,boolean)'),
         ('public.speaker_sign_agreement(text,text,boolean,text,text,text)')
),
checks(sort, what, ok) as (
  select 1, 'column ' || t || '.' || c,
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = t
                    and column_name = c)
    from col
  union all
  select 2, 'table ' || t || ' exists, with row level security on',
         exists (select 1 from pg_class k
                  join pg_namespace n on n.oid = k.relnamespace
                 where n.nspname = 'public' and k.relname = t
                   and k.relkind = 'r' and k.relrowsecurity)
    from tbl
  union all
  select 3, 'trigger ' || n,
         exists (select 1 from pg_trigger where tgname = n and not tgisinternal)
    from trg
  union all
  select 4, 'the five deliverable types are seeded',
         (select count(*) = 5 from deliverable_types)
  union all
  select 5, 'closed to anonymous: ' || sig,
         to_regprocedure(sig) is not null
         and not has_function_privilege('anon', to_regprocedure(sig)::oid, 'EXECUTE')
    from anon_closed
  union all
  select 6, 'open to anonymous: ' || sig,
         to_regprocedure(sig) is not null
         and has_function_privilege('anon', to_regprocedure(sig)::oid, 'EXECUTE')
    from anon_open
)
select case when ok then 'ok' else '>>> CHECK THIS' end as result, what
  from checks
 order by (ok is not true) desc, sort, what;
