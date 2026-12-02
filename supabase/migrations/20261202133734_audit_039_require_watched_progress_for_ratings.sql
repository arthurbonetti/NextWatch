-- Match hasWatchedAnyPart: the direct mark is valid for any title, and regular
-- episodes count for TMDB series and serial titles in the bundled fallback catalog.
create function private.rating_progress_is_eligible(p_title_id text, p_progress jsonb)
returns boolean
language sql
immutable strict
set search_path = ''
as $$
  select p_progress @> '{"0":[1]}'::jsonb
    or (p_progress <> '{}'::jsonb and (p_title_id ~ '^tmdb-tv-[1-9][0-9]*$' or p_title_id in (
      'andor', 'arcane', 'aruanas', 'attack-on-titan',
      'bebe-rena', 'bridgerton', 'casa-do-dragao', 'chainsaw-man',
      'dark', 'demon-slayer', 'euphoria', 'fallout',
      'fleabag', 'foundation', 'frieren', 'ilha-de-ferro',
      'jujutsu-kaisen', 'justica', 'loki', 'lupin',
      'o-gambito-da-rainha', 'one-piece-live-action', 'os-outros', 'pluribus',
      'reacher', 'ruptura', 'senhor-dos-aneis-aneis-poder', 'silo',
      'slow-horses', 'sob-pressao', 'solo-leveling', 'stranger-things',
      'succession', 'ted-lasso', 'the-bear', 'the-boys',
      'the-crown', 'the-last-of-us', 'the-mandalorian', 'the-morning-show',
      'the-white-lotus', 'todas-as-flores', 'wanda-vision', 'wandinha'
    )));
$$;

alter table public.user_title_ratings
  add column counts_toward_stats boolean not null default false;

-- The progress trigger owns the eligibility flag. The rating trigger sets it
-- for inserts and for every update of the public rating fields.
revoke update on public.user_title_ratings from authenticated, service_role;
grant update (user_id, title_id, rating, updated_at)
  on public.user_title_ratings to authenticated, service_role;

create function private.require_rating_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is not null and caller <> new.user_id then
    raise insufficient_privilege using message = 'Cannot rate on behalf of another user';
  end if;

  -- Serialize against changes or removal of the progress used for this vote.
  perform 1
  from public.user_series_progress as p
  where p.user_id = new.user_id and p.title_id = new.title_id
    and private.rating_progress_is_eligible(p.title_id, p.progress)
  for share;

  if not found then
    raise check_violation using message = 'Eligible watched progress is required to rate this title';
  end if;
  new.counts_toward_stats := true;
  return new;
end;
$$;

create trigger trg_require_rating_progress
  before insert or update of user_id, title_id, rating, updated_at on public.user_title_ratings
  for each row execute function private.require_rating_progress();

create function private.sync_rating_eligibility_from_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  eligible boolean;
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE'
     and (old.user_id, old.title_id) is distinct from (new.user_id, new.title_id)) then
    update public.user_title_ratings
    set counts_toward_stats = false
    where user_id = old.user_id and title_id = old.title_id and counts_toward_stats;
  end if;

  if tg_op <> 'DELETE' then
    eligible := private.rating_progress_is_eligible(new.title_id, new.progress);
    update public.user_title_ratings
    set counts_toward_stats = eligible
    where user_id = new.user_id and title_id = new.title_id
      and counts_toward_stats is distinct from eligible;
  end if;
  return null;
end;
$$;

create trigger trg_sync_rating_eligibility_from_progress
  after insert or update of user_id, title_id, progress or delete on public.user_series_progress
  for each row execute function private.sync_rating_eligibility_from_progress();

revoke execute on function private.rating_progress_is_eligible(text, jsonb),
  private.require_rating_progress(), private.sync_rating_eligibility_from_progress()
  from public, anon, authenticated, service_role;

create or replace function private.sync_title_rating_stats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_title text;
  new_title text;
begin
  if tg_op <> 'INSERT' and old.counts_toward_stats then
    old_title := old.title_id;
  end if;
  if tg_op <> 'DELETE' and new.counts_toward_stats then
    new_title := new.title_id;
  end if;

  if old_title = new_title then
    if new.rating <> old.rating then
      perform private.apply_title_rating_delta(new_title, (new.rating - old.rating)::bigint, 0);
    end if;
  else
    if old_title is not null then
      perform private.apply_title_rating_delta(old_title, -(old.rating::bigint), -1);
    end if;
    if new_title is not null then
      perform private.apply_title_rating_delta(new_title, new.rating::bigint, 1);
    end if;
  end if;
  return null;
end;
$$;

-- Preserve old personal ratings. A legacy roulette mark can qualify after the
-- client reconciles it into progress. History alone may include undone marks.
delete from public.title_rating_stats;

update public.user_title_ratings as r
set counts_toward_stats = true
from public.user_series_progress as p
where p.user_id = r.user_id and p.title_id = r.title_id
  and private.rating_progress_is_eligible(p.title_id, p.progress);
