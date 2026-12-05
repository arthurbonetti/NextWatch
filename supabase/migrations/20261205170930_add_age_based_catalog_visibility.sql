begin;

create table public.user_content_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date not null,
  maximum_rating smallint,
  updated_at timestamptz not null default now(),
  constraint user_content_preferences_birth_date_check
    check (birth_date between date '0001-01-01' and (now() at time zone 'America/Sao_Paulo')::date),
  constraint user_content_preferences_maximum_rating_check
    check (
      maximum_rating in (0, 6, 10, 12, 14, 16, 18)
      and maximum_rating <= extract(year from age((now() at time zone 'America/Sao_Paulo')::date, birth_date))
    )
);

-- Lock out concurrent signups until both the backfill and the trigger are in place.
lock table auth.users in share row exclusive mode;

insert into public.user_content_preferences (user_id, birth_date)
select id, date '2005-01-01' from auth.users;

alter table public.user_content_preferences enable row level security;
revoke all on public.user_content_preferences from public, anon, authenticated;
grant select on public.user_content_preferences to authenticated;
grant update (maximum_rating) on public.user_content_preferences to authenticated;

create policy "Read own content preferences"
  on public.user_content_preferences for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Update own content preferences"
  on public.user_content_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function private.touch_content_preferences()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger touch_content_preferences
  before update of maximum_rating on public.user_content_preferences
  for each row execute function private.touch_content_preferences();

create function private.initialize_user_content_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  supplied_birth_date text := new.raw_user_meta_data->>'birth_date';
begin
  if supplied_birth_date is null or supplied_birth_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'A valid birth date is required' using errcode = '22007';
  end if;

  insert into public.user_content_preferences (user_id, birth_date)
  values (new.id, supplied_birth_date::date);

  return new;
end;
$$;

revoke all on function private.initialize_user_content_preferences() from public, anon, authenticated;
create trigger initialize_user_content_preferences
  after insert on auth.users
  for each row execute function private.initialize_user_content_preferences();

alter table public.catalog_titles
  add column content_rating smallint check (content_rating in (0, 6, 10, 12, 14, 16, 18)),
  add column content_rating_checked_at timestamptz;

create index idx_catalog_titles_pending_content_rating
  on public.catalog_titles (content_rating_checked_at asc nulls first, popularity desc, id)
  where services <> '{}'::text[];

create function public.get_my_maximum_content_rating()
returns smallint
language sql
stable
security invoker
set search_path = ''
as $$
  select least(
    18,
    p.maximum_rating,
    extract(year from age((now() at time zone 'America/Sao_Paulo')::date, p.birth_date))
  )::smallint
  from public.user_content_preferences p
  where p.user_id = (select auth.uid());
$$;

revoke all on function public.get_my_maximum_content_rating() from public, anon;
grant execute on function public.get_my_maximum_content_rating() to authenticated;

drop policy "Authenticated users can view catalog titles" on public.catalog_titles;
create policy "Authenticated users can view age-appropriate catalog titles"
  on public.catalog_titles for select to authenticated
  using (coalesce(content_rating, 18) <= (select public.get_my_maximum_content_rating()));

create function private.trigger_catalog_content_rating_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_url text;
  sync_secret text;
begin
  if not exists (
    select 1 from public.catalog_titles
    where services <> '{}'::text[]
      and (content_rating_checked_at is null or content_rating_checked_at < now() - interval '30 days')
  ) then
    return;
  end if;

  select decrypted_secret into project_url from vault.decrypted_secrets where name = 'project_url' limit 1;
  select decrypted_secret into sync_secret from vault.decrypted_secrets where name = 'catalog_sync_secret' limit 1;

  if nullif(btrim(project_url), '') is null or nullif(btrim(sync_secret), '') is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/sync-catalog',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', sync_secret),
    body := '{"mode":"ratings"}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function private.trigger_catalog_content_rating_sync() from public, anon, authenticated;

select cron.schedule(
  'nextwatch-catalog-content-ratings',
  '*/2 * * * *',
  'select private.trigger_catalog_content_rating_sync()'
);

commit;
