create function public.get_daily_catalog_titles(p_providers text[], p_day integer)
returns setof public.catalog_titles
language sql
stable
security invoker
set search_path = ''
as $$
  select t.*
  from public.catalog_titles as t
  where t.services && p_providers
    and p_day is not null
  order by md5(p_day::text || ':' || t.id), t.id
  limit 8;
$$;

revoke all on function public.get_daily_catalog_titles(text[], integer) from public, anon;
grant execute on function public.get_daily_catalog_titles(text[], integer) to authenticated;
