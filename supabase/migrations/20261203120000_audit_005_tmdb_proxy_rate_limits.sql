-- Cota compartilhada e orçamento global para a Edge Function tmdb-proxy (AUD-005).
-- Tabela em esquema privado acessível apenas via service_role e função RPC dedicada.

create schema if not exists private;

create table if not exists private.tmdb_proxy_rate_limits (
  bucket_key text primary key check (char_length(bucket_key) between 1 and 160),
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_tmdb_proxy_rate_limits_window_start
  on private.tmdb_proxy_rate_limits (window_start);

alter table private.tmdb_proxy_rate_limits enable row level security;

revoke all on table private.tmdb_proxy_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table private.tmdb_proxy_rate_limits to service_role;

create or replace function public.consume_tmdb_proxy_quota(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  current_count integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := timezone('utc'::text, now());
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
begin
  if p_bucket_key is null or char_length(btrim(p_bucket_key)) = 0 or char_length(p_bucket_key) > 160 then
    raise exception 'Invalid bucket_key' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'Invalid limit' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 then
    raise exception 'Invalid window_seconds' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds);
  v_retry_after := greatest(
    1,
    ceil(extract(epoch from ((v_window_start + make_interval(secs => p_window_seconds)) - v_now)))::integer
  );

  insert into private.tmdb_proxy_rate_limits (bucket_key, window_start, request_count, updated_at)
  values (p_bucket_key, v_window_start, 1, v_now)
  on conflict (bucket_key) do update set
    request_count = case
      when private.tmdb_proxy_rate_limits.window_start < v_window_start then 1
      else least(private.tmdb_proxy_rate_limits.request_count + 1, p_limit + 1)
    end,
    window_start = case
      when private.tmdb_proxy_rate_limits.window_start < v_window_start then v_window_start
      else private.tmdb_proxy_rate_limits.window_start
    end,
    updated_at = v_now
  returning private.tmdb_proxy_rate_limits.request_count into v_count;

  if random() < 0.01 then
    delete from private.tmdb_proxy_rate_limits
    where updated_at < v_now - interval '1 day';
  end if;

  return query
  select
    (v_count <= p_limit) as allowed,
    least(v_count, p_limit) as current_count,
    v_retry_after as retry_after_seconds;
end;
$$;

revoke all on function public.consume_tmdb_proxy_quota(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_tmdb_proxy_quota(text, integer, integer) to service_role;
