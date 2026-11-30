-- ============================================================
--  Just enough of Supabase for the migrations to run on a plain
--  Postgres, so test/migrations.js can apply every one of them in
--  order and then poke at what they built.
--
--  NOT A MIGRATION. Never apply this to the real project: Supabase
--  already has all of it, and this version of auth.jwt() trusts a
--  setting that any session can change.
--
--  What it stands in for:
--    * the anon and authenticated roles, with Supabase's default
--      grants (every table granted, row level security does the rest)
--    * auth.jwt(), which here reads the request.jwt.claims setting --
--      the same setting PostgREST fills in on the real thing
--    * pgcrypto, for gen_random_bytes() in speaker_links
-- ============================================================

create extension if not exists pgcrypto;

do $$ begin create role anon nologin;          exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;

create schema if not exists auth;

create or replace function auth.jwt()
returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;

alter default privileges in schema public grant all on tables    to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
