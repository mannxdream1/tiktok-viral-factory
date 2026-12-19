-- MmannXdream memory: what the assistant should remember between sessions.
-- Written as a Supabase migration: works on local PostgreSQL, `supabase start`, or a hosted Supabase project.
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create schema if not exists memory;

-- Supabase's API roles exist on Supabase; create them locally so the same grants/RLS apply everywhere.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

-- array_to_string is only STABLE; tags are plain text, so this wrapper is safe to mark IMMUTABLE for the index column.
create or replace function memory.tags_text(text[]) returns text language sql immutable parallel safe
  as $$ select coalesce(array_to_string($1, ' '), '') $$;

create table if not exists memory.memories (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('fact','preference','decision','lesson','project','artifact','note')),
  title       text not null check (length(title) between 1 and 200),
  body        text not null default '',
  tags        text[] not null default '{}',
  importance  smallint not null default 3 check (importance between 1 and 5),
  source      text not null default 'assistant',          -- who/what produced it: owner, assistant, agent:<id>
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  archived    boolean not null default false,
  fts tsvector generated always as (
    setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', body), 'B') ||
    setweight(to_tsvector('simple', memory.tags_text(tags)), 'A')) stored,
  unique (kind, title)
);
create index if not exists memories_fts_idx on memory.memories using gin (fts);
create index if not exists memories_tags_idx on memory.memories using gin (tags);
create index if not exists memories_title_trgm on memory.memories using gin (title gin_trgm_ops);

create table if not exists memory.tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null unique,
  detail      text not null default '',
  status      text not null default 'open' check (status in ('open','waiting_on_owner','blocked','done')),
  project     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  done_at     timestamptz
);

create table if not exists memory.log (                  -- append-only history of every change
  seq   bigserial primary key,
  ts    timestamptz not null default now(),
  op    text not null,
  ref   text not null,
  detail jsonb not null default '{}'
);

create or replace function memory.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create or replace function memory.log_change() returns trigger language plpgsql as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into memory.log(op, ref, detail) values (tg_op || ':' || tg_table_name, r ->> 'title',
    jsonb_strip_nulls(jsonb_build_object('kind', r ->> 'kind', 'status', r ->> 'status')));
  return coalesce(new, old);
end $$;
create or replace function memory.log_immutable() returns trigger language plpgsql as $$
begin raise exception 'memory.log is append-only'; end $$;

drop trigger if exists memories_touch on memory.memories;
create trigger memories_touch before update on memory.memories for each row execute function memory.touch();
drop trigger if exists tasks_touch on memory.tasks;
create trigger tasks_touch before update on memory.tasks for each row execute function memory.touch();
drop trigger if exists memories_log on memory.memories;
create trigger memories_log after insert or update or delete on memory.memories for each row execute function memory.log_change();
drop trigger if exists tasks_log on memory.tasks;
create trigger tasks_log after insert or update or delete on memory.tasks for each row execute function memory.log_change();
drop trigger if exists log_no_change on memory.log;
create trigger log_no_change before update or delete on memory.log for each row execute function memory.log_immutable();

-- Private by default: row level security on, no policies for anon/authenticated. Only service_role (and the
-- database owner) can read or write, so the Supabase public API never exposes these rows.
alter table memory.memories enable row level security;
alter table memory.tasks    enable row level security;
alter table memory.log      enable row level security;
revoke all on schema memory from anon, authenticated;
grant usage on schema memory to service_role;
grant all on all tables in schema memory to service_role;
grant usage, select on all sequences in schema memory to service_role;
