revoke all on table public.user_series_progress, public.user_title_ratings, public.title_rating_stats
  from public, anon, authenticated;

grant select, insert, update, delete on table public.user_series_progress, public.user_title_ratings
  to authenticated;
grant select on table public.title_rating_stats to authenticated;

revoke all on schema private from public, anon, authenticated;

revoke execute on function private.apply_title_rating_delta(text, bigint, integer), private.sync_title_rating_stats()
  from public, anon, authenticated;
