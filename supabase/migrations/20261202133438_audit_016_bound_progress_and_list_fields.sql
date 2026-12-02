-- The episode budget leaves room for long-running TMDB series with one season.
-- Season 0 / episode 1 is the direct watched mark. Keep limits aligned with progressRepo.ts.
create function private.is_valid_watch_progress(p_progress jsonb)
returns boolean
language plpgsql
immutable strict
set search_path = ''
as $$
declare
  season record;
  season_count integer := 0;
  episode_count integer;
  total_episodes integer := 0;
begin
  if jsonb_typeof(p_progress) <> 'object' or octet_length(p_progress::text) > 80 * 1024 then
    return false;
  end if;

  for season in select key, value from jsonb_each(p_progress) loop
    season_count := season_count + 1;
    if season_count > 128 or season.key !~ '^(0|[1-9][0-9]{0,2})$'
       or jsonb_typeof(season.value) <> 'array' then
      return false;
    end if;

    episode_count := jsonb_array_length(season.value);
    total_episodes := total_episodes + episode_count;
    if episode_count not between 1 and 5000 or total_episodes > 10000 then
      return false;
    end if;

    if season.key = '0' then
      if season.value <> '[1]'::jsonb then
        return false;
      end if;
    elsif not (
      select count(distinct episode) = episode_count and bool_and(
        case when jsonb_typeof(episode) = 'number'
          then episode::numeric between 1 and 10000 and episode::numeric = trunc(episode::numeric)
          else false
        end
      )
      from jsonb_array_elements(season.value) as episodes(episode)
    ) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create function private.list_text_fits(p_items text[])
returns boolean
language sql
immutable strict
set search_path = ''
as $$
  select not exists (
    select from unnest(p_items) as items(item)
    where char_length(item) > 64
  );
$$;

revoke execute on function private.is_valid_watch_progress(jsonb), private.list_text_fits(text[])
  from public, anon, authenticated;
grant execute on function private.is_valid_watch_progress(jsonb), private.list_text_fits(text[])
  to authenticated, service_role;

alter table public.user_series_progress
  add constraint user_series_progress_bounded_check
  check (private.is_valid_watch_progress(progress)) not valid;

alter table public.user_my_list
  add constraint user_my_list_array_text_check
  check (private.list_text_fits(genres) and (services is null or private.list_text_fits(services))) not valid;

-- Preserve valid marks from legacy rows, favoring the lowest seasons and episodes.
update public.user_series_progress as legacy
set progress = (
  with seasons as (
    select key, value
    from jsonb_each(legacy.progress)
    where key ~ '^(0|[1-9][0-9]{0,2})$' and jsonb_typeof(value) = 'array'
  ), clean_seasons as (
    select key, array(
      select distinct number::integer
      from (
        select case when jsonb_typeof(episode) = 'number' then episode::numeric end as number
        from jsonb_array_elements(value) as episodes(episode)
      ) as numbers
      where number between 1 and (case when key = '0' then 1 else 10000 end)
        and number = trunc(number)
      order by 1
      limit 5000
    ) as episodes
    from seasons
  ), bounded_seasons as (
    select key, episodes
    from clean_seasons
    where cardinality(episodes) > 0
    order by key::integer
    limit 128
  ), budget as (
    select key, episodes,
      sum(cardinality(episodes)) over (order by key::integer) - cardinality(episodes) as used
    from bounded_seasons
  )
  select coalesce(jsonb_object_agg(key, episodes[1:(10000 - used)::integer]), '{}'::jsonb)
  from budget
  where used < 10000
)
where not private.is_valid_watch_progress(legacy.progress);

update public.user_my_list
set genres = array(select left(item, 64) from unnest(genres) with ordinality as g(item, pos) order by pos),
    services = case when services is not null then
      array(select left(item, 64) from unnest(services) with ordinality as s(item, pos) order by pos)
    end
where not private.list_text_fits(genres)
   or not private.list_text_fits(services);

alter table public.user_series_progress validate constraint user_series_progress_bounded_check;
alter table public.user_my_list validate constraint user_my_list_array_text_check;
