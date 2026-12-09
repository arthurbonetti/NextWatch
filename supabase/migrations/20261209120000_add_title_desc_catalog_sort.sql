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
    case when v_sort = 'title_desc' then t.title end desc nulls last,
    t.popularity desc,
    t.vote_average desc,
    t.vote_count desc,
    t.title asc,
    t.id asc
  limit v_limit
  offset v_offset;
end;
$$;
