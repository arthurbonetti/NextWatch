-- Adiciona controle de sincronização incremental diária em public.catalog_sync_state
-- e atualiza o agendador para rodar lançamentos diariamente e catálogo completo a cada 7 dias.

alter table public.catalog_sync_state
  add column if not exists last_recent_sync_at timestamptz;

update public.catalog_sync_state
set last_recent_sync_at = last_complete_sync_at
where last_recent_sync_at is null
  and last_complete_sync_at is not null;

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
  v_mode text := 'full';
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

  -- Prioridade 1: varredura completa semanal (também executa poda de removidos)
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

  -- Prioridade 2: captura incremental diária de novos lançamentos e estreias
  if v_provider is null then
    v_mode := 'recent';
    select provider
    into v_provider
    from public.catalog_sync_state
    where (
      last_recent_sync_at is null
      or last_recent_sync_at < timezone('utc'::text, now()) - interval '1 day'
    )
      and (
        status <> 'syncing'
        or updated_at < timezone('utc'::text, now()) - interval '15 minutes'
      )
    order by last_recent_sync_at asc nulls first, provider asc
    limit 1;
  end if;

  if v_provider is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/sync-catalog',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body := jsonb_build_object('provider', v_provider, 'mode', v_mode),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function private.trigger_due_catalog_sync() from public, anon, authenticated;
