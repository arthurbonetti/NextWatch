-- Catálogo persistente sincronizado no Supabase Postgres (public.catalog_titles e public.catalog_sync_state),
-- RPCs de consulta/sorteio e agendamento semanal via pg_cron + pg_net + Vault.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_net;
create extension if not exists pg_cron;

create schema if not exists private;

create table if not exists public.catalog_titles (
  id text primary key check (char_length(id) between 1 and 128),
  tmdb_id integer not null check (tmdb_id > 0),
  endpoint text not null check (endpoint in ('movie', 'tv')),
  title text not null check (char_length(title) between 1 and 500),
  original_title text,
  kind text not null check (kind in ('Filme', 'Série', 'Anime')),
  year smallint not null default 0 check (year >= 0),
  genres text[] not null default '{}',
  services text[] not null default '{}',
  vote_average numeric(3, 1) not null default 0 check (vote_average >= 0 and vote_average <= 10),
  vote_count integer not null default 0 check (vote_count >= 0),
  popularity double precision not null default 0 check (popularity >= 0),
  synopsis text not null default '',
  poster_path text,
  backdrop_path text,
  color text not null default '#596b7c',
  icon text not null check (icon in ('movie', 'live-tv', 'theaters')),
  search_text text not null default '',
  is_draw_eligible boolean generated always as (
    vote_average >= 6.0
    and vote_count >= 25
    and not (genres && array['Notícias', 'Talk show', 'News', 'Talk']::text[])
  ) stored,
  synced_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_catalog_titles_services
  on public.catalog_titles using gin (services);

create index if not exists idx_catalog_titles_genres
  on public.catalog_titles using gin (genres);

create index if not exists idx_catalog_titles_draw_eligible_services
  on public.catalog_titles using gin (services)
  where (is_draw_eligible);

create index if not exists idx_catalog_titles_popularity
  on public.catalog_titles (popularity desc, vote_average desc, vote_count desc, title asc, id asc);

create index if not exists idx_catalog_titles_rating
  on public.catalog_titles (vote_average desc, popularity desc, title asc, id asc);

create index if not exists idx_catalog_titles_year
  on public.catalog_titles (year desc, vote_average desc, title asc, id asc);

create index if not exists idx_catalog_titles_search_trgm
  on public.catalog_titles using gin (search_text extensions.gin_trgm_ops);

create table if not exists public.catalog_sync_state (
  provider text primary key check (char_length(provider) between 1 and 64),
  last_synced_at timestamptz,
  last_complete_sync_at timestamptz,
  title_count integer not null default 0 check (title_count >= 0),
  status text not null default 'idle' check (status in ('idle', 'syncing', 'ok', 'partial', 'error')),
  last_error text,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

insert into public.catalog_sync_state (provider)
values
  ('Netflix'),
  ('Disney+'),
  ('Max'),
  ('Prime Video'),
  ('Apple TV+'),
  ('Globoplay'),
  ('Crunchyroll')
on conflict (provider) do nothing;

alter table public.catalog_titles enable row level security;
alter table public.catalog_sync_state enable row level security;

revoke all on table public.catalog_titles, public.catalog_sync_state from public, anon, authenticated;
grant select on table public.catalog_titles, public.catalog_sync_state to authenticated;
grant all on table public.catalog_titles, public.catalog_sync_state to service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'catalog_titles'
      and policyname = 'Authenticated users can view catalog titles'
  ) then
    create policy "Authenticated users can view catalog titles"
      on public.catalog_titles
      for select
      to authenticated
      using ((select auth.uid()) is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'catalog_sync_state'
      and policyname = 'Authenticated users can view catalog sync state'
  ) then
    create policy "Authenticated users can view catalog sync state"
      on public.catalog_sync_state
      for select
      to authenticated
      using ((select auth.uid()) is not null);
  end if;
end;
$$;

create or replace function public.reconcile_catalog_batch(
  p_provider text,
  p_titles jsonb,
  p_synced_at timestamptz default timezone('utc'::text, now())
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_synced_at timestamptz := coalesce(p_synced_at, timezone('utc'::text, now()));
  v_count integer := 0;
begin
  if p_provider is null or char_length(trim(p_provider)) = 0 then
    raise exception 'p_provider is required';
  end if;

  if p_titles is null or jsonb_typeof(p_titles) <> 'array' or jsonb_array_length(p_titles) = 0 then
    return 0;
  end if;

  insert into public.catalog_titles (
    id,
    tmdb_id,
    endpoint,
    title,
    original_title,
    kind,
    year,
    genres,
    services,
    vote_average,
    vote_count,
    popularity,
    synopsis,
    poster_path,
    backdrop_path,
    color,
    icon,
    search_text,
    synced_at,
    updated_at
  )
  select
    r.id,
    r.tmdb_id,
    r.endpoint,
    r.title,
    r.original_title,
    r.kind,
    coalesce(r.year, 0),
    coalesce(r.genres, '{}'::text[]),
    array[p_provider],
    coalesce(r.vote_average, 0),
    coalesce(r.vote_count, 0),
    coalesce(r.popularity, 0),
    coalesce(r.synopsis, ''),
    r.poster_path,
    r.backdrop_path,
    coalesce(r.color, '#596b7c'),
    r.icon,
    coalesce(r.search_text, ''),
    v_synced_at,
    v_synced_at
  from jsonb_to_recordset(p_titles) as r(
    id text,
    tmdb_id integer,
    endpoint text,
    title text,
    original_title text,
    kind text,
    year smallint,
    genres text[],
    vote_average numeric(3, 1),
    vote_count integer,
    popularity double precision,
    synopsis text,
    poster_path text,
    backdrop_path text,
    color text,
    icon text,
    search_text text
  )
  on conflict (id) do update set
    title = excluded.title,
    original_title = excluded.original_title,
    kind = case
      when public.catalog_titles.kind = 'Anime' or excluded.kind = 'Anime' then 'Anime'
      else excluded.kind
    end,
    year = excluded.year,
    genres = excluded.genres,
    services = case
      when public.catalog_titles.services @> array[p_provider] then public.catalog_titles.services
      else array_append(public.catalog_titles.services, p_provider)
    end,
    vote_average = excluded.vote_average,
    vote_count = excluded.vote_count,
    popularity = excluded.popularity,
    synopsis = excluded.synopsis,
    poster_path = excluded.poster_path,
    backdrop_path = excluded.backdrop_path,
    color = excluded.color,
    icon = excluded.icon,
    search_text = excluded.search_text,
    synced_at = excluded.synced_at,
    updated_at = excluded.updated_at;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.reconcile_catalog_batch(text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.reconcile_catalog_batch(text, jsonb, timestamptz) to service_role;

create or replace function public.prune_catalog_provider(
  p_provider text,
  p_seen_ids text[],
  p_synced_at timestamptz default timezone('utc'::text, now())
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_synced_at timestamptz := coalesce(p_synced_at, timezone('utc'::text, now()));
  v_count integer := 0;
begin
  if p_provider is null or char_length(trim(p_provider)) = 0 then
    return 0;
  end if;

  if p_seen_ids is null or cardinality(p_seen_ids) = 0 then
    return 0;
  end if;

  update public.catalog_titles
  set
    services = array_remove(services, p_provider),
    updated_at = v_synced_at
  where services @> array[p_provider]
    and not (id = any(p_seen_ids));

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.prune_catalog_provider(text, text[], timestamptz) from public, anon, authenticated;
grant execute on function public.prune_catalog_provider(text, text[], timestamptz) to service_role;

create or replace function public.verify_catalog_sync_secret(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  if p_token is null or char_length(p_token) = 0 then
    return false;
  end if;

  select decrypted_secret
  into v_secret
  from vault.decrypted_secrets
  where name = 'catalog_sync_secret'
  limit 1;

  if v_secret is null or char_length(v_secret) = 0 then
    return false;
  end if;

  return extensions.digest(p_token, 'sha256') = extensions.digest(v_secret, 'sha256');
end;
$$;

revoke all on function public.verify_catalog_sync_secret(text) from public, anon, authenticated;
grant execute on function public.verify_catalog_sync_secret(text) to service_role;

create or replace function public.get_catalog_summary(p_providers text[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total_count integer := 0;
  v_eligible_count integer := 0;
  v_available_services text[] := '{}'::text[];
  v_available_genres text[] := '{}'::text[];
  v_draw_genres text[] := '{}'::text[];
  v_last_synced_at timestamptz;
  v_featured jsonb := '[]'::jsonb;
begin
  if p_providers is null or cardinality(p_providers) = 0 then
    return jsonb_build_object(
      'totalCount', 0,
      'eligibleCount', 0,
      'availableServices', '[]'::jsonb,
      'availableGenres', '[]'::jsonb,
      'drawGenres', '[]'::jsonb,
      'lastSyncedAt', null,
      'featuredTitles', '[]'::jsonb
    );
  end if;

  select
    count(*)::integer,
    count(*) filter (where t.is_draw_eligible)::integer
  into v_total_count, v_eligible_count
  from public.catalog_titles t
  where t.services && p_providers;

  select coalesce(array_agg(distinct s order by s), '{}'::text[])
  into v_available_services
  from public.catalog_titles t
  cross join lateral unnest(t.services) as s
  where t.services && p_providers
    and s = any(p_providers);

  select coalesce(array_agg(distinct g order by g), '{}'::text[])
  into v_available_genres
  from public.catalog_titles t
  cross join lateral unnest(t.genres) as g
  where t.services && p_providers;

  select coalesce(array_agg(distinct g order by g), '{}'::text[])
  into v_draw_genres
  from public.catalog_titles t
  cross join lateral unnest(t.genres) as g
  where t.services && p_providers
    and t.is_draw_eligible
    and not (g = any(array['Notícias', 'Talk show', 'News', 'Talk']::text[]));

  select max(last_synced_at)
  into v_last_synced_at
  from public.catalog_sync_state
  where provider = any(p_providers);

  select coalesce(jsonb_agg(row_to_json(f)), '[]'::jsonb)
  into v_featured
  from (
    select
      t.id,
      t.tmdb_id,
      t.endpoint,
      t.title,
      t.original_title,
      t.kind,
      t.year,
      t.genres,
      t.services,
      t.vote_average,
      t.vote_count,
      t.popularity,
      t.synopsis,
      t.poster_path,
      t.backdrop_path,
      t.color,
      t.icon
    from public.catalog_titles t
    where t.services && p_providers
    order by t.is_draw_eligible desc, t.popularity desc, t.vote_average desc, t.id asc
    limit 12
  ) f;

  return jsonb_build_object(
    'totalCount', v_total_count,
    'eligibleCount', v_eligible_count,
    'availableServices', to_jsonb(v_available_services),
    'availableGenres', to_jsonb(v_available_genres),
    'drawGenres', to_jsonb(v_draw_genres),
    'lastSyncedAt', v_last_synced_at,
    'featuredTitles', v_featured
  );
end;
$$;

revoke all on function public.get_catalog_summary(text[]) from public, anon;
grant execute on function public.get_catalog_summary(text[]) to authenticated;

create or replace function public.query_catalog_titles(
  p_providers text[],
  p_kind text default null,
  p_genres text[] default null,
  p_min_rating numeric default 0,
  p_search text default null,
  p_sort text default 'default',
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  id text,
  tmdb_id integer,
  endpoint text,
  title text,
  original_title text,
  kind text,
  year smallint,
  genres text[],
  services text[],
  vote_average numeric,
  vote_count integer,
  popularity double precision,
  synopsis text,
  poster_path text,
  backdrop_path text,
  color text,
  icon text,
  total_count bigint
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tokens text[];
  v_limit integer := greatest(1, least(coalesce(p_limit, 30), 60));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_sort text := coalesce(nullif(trim(p_sort), ''), 'default');
  v_search text := trim(coalesce(p_search, ''));
begin
  if p_providers is null or cardinality(p_providers) = 0 then
    return;
  end if;

  if char_length(v_search) > 0 then
    v_tokens := regexp_split_to_array(v_search, '\s+');
  else
    v_tokens := null;
  end if;

  return query
  select
    t.id,
    t.tmdb_id,
    t.endpoint,
    t.title,
    t.original_title,
    t.kind,
    t.year,
    t.genres,
    t.services,
    t.vote_average,
    t.vote_count,
    t.popularity,
    t.synopsis,
    t.poster_path,
    t.backdrop_path,
    t.color,
    t.icon,
    count(*) over() as total_count
  from public.catalog_titles t
  where t.services && p_providers
    and (p_kind is null or p_kind = 'Todos' or t.kind = p_kind)
    and (p_genres is null or cardinality(p_genres) = 0 or t.genres @> p_genres)
    and (coalesce(p_min_rating, 0) <= 0 or t.vote_average >= p_min_rating)
    and (
      v_tokens is null
      or cardinality(v_tokens) = 0
      or not exists (
        select 1
        from unnest(v_tokens) as tok
        where tok <> ''
          and t.search_text not like (
            '%'
            || replace(replace(replace(tok, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_')
            || '%'
          ) escape chr(92)
      )
    )
  order by
    case when v_sort = 'rating' then t.vote_average end desc nulls last,
    case when v_sort = 'year' then t.year end desc nulls last,
    case when v_sort = 'title' then t.title end asc nulls last,
    t.popularity desc,
    t.vote_average desc,
    t.vote_count desc,
    t.title asc,
    t.id asc
  limit v_limit
  offset v_offset;
end;
$$;

revoke all on function public.query_catalog_titles(text[], text, text[], numeric, text, text, integer, integer) from public, anon;
grant execute on function public.query_catalog_titles(text[], text, text[], numeric, text, text, integer, integer) to authenticated;

create or replace function public.count_roulette_candidates(
  p_providers text[],
  p_kind text default null,
  p_genres text[] default null,
  p_hide_watched boolean default false,
  p_watched_ids text[] default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  if p_providers is null or cardinality(p_providers) = 0 then
    return 0;
  end if;

  select count(*)::integer
  into v_count
  from public.catalog_titles t
  where t.is_draw_eligible
    and t.services && p_providers
    and (p_kind is null or p_kind = 'Todos' or t.kind = p_kind)
    and (p_genres is null or cardinality(p_genres) = 0 or t.genres && p_genres)
    and (
      not coalesce(p_hide_watched, false)
      or p_watched_ids is null
      or cardinality(p_watched_ids) = 0
      or not (t.id = any(p_watched_ids))
    );

  return v_count;
end;
$$;

revoke all on function public.count_roulette_candidates(text[], text, text[], boolean, text[]) from public, anon;
grant execute on function public.count_roulette_candidates(text[], text, text[], boolean, text[]) to authenticated;

create or replace function public.draw_roulette_titles(
  p_providers text[],
  p_kind text default null,
  p_genres text[] default null,
  p_hide_watched boolean default false,
  p_watched_ids text[] default null,
  p_exclude_id text default null,
  p_limit integer default 20
)
returns table (
  id text,
  tmdb_id integer,
  endpoint text,
  title text,
  original_title text,
  kind text,
  year smallint,
  genres text[],
  services text[],
  vote_average numeric,
  vote_count integer,
  popularity double precision,
  synopsis text,
  poster_path text,
  backdrop_path text,
  color text,
  icon text,
  eligible_count bigint
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 30));
begin
  if p_providers is null or cardinality(p_providers) = 0 then
    return;
  end if;

  return query
  with filtered as (
    select
      t.id,
      t.tmdb_id,
      t.endpoint,
      t.title,
      t.original_title,
      t.kind,
      t.year,
      t.genres,
      t.services,
      t.vote_average,
      t.vote_count,
      t.popularity,
      t.synopsis,
      t.poster_path,
      t.backdrop_path,
      t.color,
      t.icon
    from public.catalog_titles t
    where t.is_draw_eligible
      and t.services && p_providers
      and (p_kind is null or p_kind = 'Todos' or t.kind = p_kind)
      and (p_genres is null or cardinality(p_genres) = 0 or t.genres && p_genres)
      and (
        not coalesce(p_hide_watched, false)
        or p_watched_ids is null
        or cardinality(p_watched_ids) = 0
        or not (t.id = any(p_watched_ids))
      )
  ),
  counted as (
    select count(*)::bigint as eligible_count from filtered
  ),
  sampled as (
    select
      f.*,
      c.eligible_count,
      case
        when p_exclude_id is not null and c.eligible_count > 1 and f.id = p_exclude_id then 1
        else 0
      end as exclude_rank
    from filtered f
    cross join counted c
    order by exclude_rank asc, random()
    limit v_limit
  )
  select
    s.id,
    s.tmdb_id,
    s.endpoint,
    s.title,
    s.original_title,
    s.kind,
    s.year,
    s.genres,
    s.services,
    s.vote_average,
    s.vote_count,
    s.popularity,
    s.synopsis,
    s.poster_path,
    s.backdrop_path,
    s.color,
    s.icon,
    s.eligible_count
  from sampled s
  order by s.exclude_rank asc, random();
end;
$$;

revoke all on function public.draw_roulette_titles(text[], text, text[], boolean, text[], text, integer) from public, anon;
grant execute on function public.draw_roulette_titles(text[], text, text[], boolean, text[], text, integer) to authenticated;

do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'catalog_sync_secret'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'catalog_sync_secret',
      'Shared secret for scheduled catalog sync edge function calls'
    );
  end if;
end;
$$;

create or replace function private.trigger_due_catalog_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_provider text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'project_url'
  limit 1;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'catalog_sync_secret'
  limit 1;

  if v_url is null or char_length(trim(v_url)) = 0 or v_secret is null or char_length(trim(v_secret)) = 0 then
    return;
  end if;

  select provider
  into v_provider
  from public.catalog_sync_state
  where (
    last_complete_sync_at is null
    or last_complete_sync_at < timezone('utc'::text, now()) - interval '7 days'
  )
    and (
      status <> 'syncing'
      or updated_at < timezone('utc'::text, now()) - interval '15 minutes'
    )
  order by last_complete_sync_at asc nulls first, provider asc
  limit 1;

  if v_provider is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/sync-catalog',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body := jsonb_build_object('provider', v_provider),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function private.trigger_due_catalog_sync() from public, anon, authenticated;

do $cron_setup$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'sync-catalog-weekly'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'sync-catalog-weekly',
    '*/10 * * * *',
    'select private.trigger_due_catalog_sync();'
  );
end;
$cron_setup$;
