-- ============================================================
--  NACBA Speaker Docket — the Phase 1 to 3 build (November 2026)
--  Safe to re-run. Apply with `supabase db push`, BEFORE the matching
--  code is merged to main.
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
               'item', d.item, 'received', d.received, 'received_on', d.received_on)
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
