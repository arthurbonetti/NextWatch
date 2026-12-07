-- Catálogo de planos oficiais de streaming (public.streaming_plans), estado do monitor
-- (public.streaming_plan_sync_state), vínculo de user_subscriptions com atualização
-- automática de preço e agendamento diário via pg_cron + pg_net + Vault.

create table if not exists public.streaming_plans (
  id text primary key check (id ~ '^[a-z0-9-]{1,64}$'),
  provider text not null check (
    provider in (
      'Netflix', 'Disney+', 'Max', 'Prime Video',
      'Apple TV+', 'Globoplay', 'Crunchyroll'
    )
  ),
  name text not null check (char_length(trim(name)) between 1 and 80),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
  monthly_price numeric(10, 2) not null check (monthly_price > 0 and monthly_price <= 10000),
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  source_url text,
  last_verified_at timestamptz,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create unique index if not exists idx_streaming_plans_one_default_per_provider
  on public.streaming_plans (provider)
  where is_default = true and is_active = true;

create index if not exists idx_streaming_plans_provider_active
  on public.streaming_plans (provider, sort_order)
  where is_active = true;

alter table public.streaming_plans enable row level security;

revoke all on table public.streaming_plans from public, anon, authenticated;
grant select on table public.streaming_plans to authenticated;
grant all on table public.streaming_plans to service_role;

drop policy if exists "Authenticated users can view active streaming plans" on public.streaming_plans;
create policy "Authenticated users can view active streaming plans"
  on public.streaming_plans
  for select
  to authenticated
  using ((select auth.uid()) is not null and is_active = true);

create table if not exists public.streaming_plan_sync_state (
  provider text primary key check (
    provider in (
      'Netflix', 'Disney+', 'Max', 'Prime Video',
      'Apple TV+', 'Globoplay', 'Crunchyroll'
    )
  ),
  source_mode text not null default 'live' check (source_mode in ('live', 'curated')),
  source_url text,
  status text not null default 'idle' check (status in ('idle', 'ok', 'unchanged', 'curated', 'error')),
  last_checked_at timestamptz,
  last_changed_at timestamptz,
  last_error text,
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.streaming_plan_sync_state enable row level security;

revoke all on table public.streaming_plan_sync_state from public, anon, authenticated;
grant all on table public.streaming_plan_sync_state to service_role;

insert into public.streaming_plans (
  id, provider, name, billing_cycle, monthly_price, is_default, is_active, sort_order, source_url
)
values
  ('netflix-padrao-anuncios', 'Netflix', 'Padrão com anúncios', 'monthly', 25.90, false, true, 1, 'https://help.netflix.com/pt/node/24926'),
  ('netflix-padrao', 'Netflix', 'Padrão', 'monthly', 51.90, true, true, 2, 'https://help.netflix.com/pt/node/24926'),
  ('netflix-premium', 'Netflix', 'Premium', 'monthly', 71.90, false, true, 3, 'https://help.netflix.com/pt/node/24926'),

  ('disney-padrao-anuncios', 'Disney+', 'Padrão com Anúncios', 'monthly', 29.90, false, true, 1, 'https://www.disneyplus.com/pt-br'),
  ('disney-padrao', 'Disney+', 'Padrão', 'monthly', 49.90, true, true, 2, 'https://www.disneyplus.com/pt-br'),
  ('disney-premium', 'Disney+', 'Premium', 'monthly', 69.90, false, true, 3, 'https://www.disneyplus.com/pt-br'),

  ('max-basico-anuncios', 'Max', 'Básico com Anúncios', 'monthly', 29.90, false, true, 1, 'https://www.hbomax.com/br/pt'),
  ('max-standard', 'Max', 'Standard', 'monthly', 44.90, true, true, 2, 'https://www.hbomax.com/br/pt'),
  ('max-platinum', 'Max', 'Platinum', 'monthly', 55.90, false, true, 3, 'https://www.hbomax.com/br/pt'),
  ('max-basico-anuncios-anual', 'Max', 'Básico com Anúncios Anual (12x)', 'annual', 22.90, false, true, 4, 'https://www.hbomax.com/br/pt'),
  ('max-standard-anual', 'Max', 'Standard Anual (12x)', 'annual', 34.90, false, true, 5, 'https://www.hbomax.com/br/pt'),
  ('max-platinum-anual', 'Max', 'Platinum Anual (12x)', 'annual', 44.90, false, true, 6, 'https://www.hbomax.com/br/pt'),

  ('prime-mensal', 'Prime Video', 'Amazon Prime Mensal', 'monthly', 19.90, true, true, 1, 'https://www.amazon.com.br/prime'),
  ('prime-anual', 'Prime Video', 'Amazon Prime Anual (12x)', 'annual', 13.90, false, true, 2, 'https://www.amazon.com.br/prime'),

  ('apple-tv-mensal', 'Apple TV+', 'Mensal', 'monthly', 34.90, true, true, 1, 'https://www.apple.com/br/apple-tv/'),
  ('apple-one-individual', 'Apple TV+', 'Apple One Individual', 'monthly', 47.90, false, true, 2, 'https://www.apple.com/br/apple-tv/'),
  ('apple-one-familiar', 'Apple TV+', 'Apple One Familiar', 'monthly', 64.90, false, true, 3, 'https://www.apple.com/br/apple-tv/'),

  ('globoplay-padrao-anuncios', 'Globoplay', 'Padrão com Anúncios', 'monthly', 29.90, true, true, 1, 'https://globoplay.globo.com/assine/'),
  ('globoplay-padrao-anual', 'Globoplay', 'Padrão Anual (12x)', 'annual', 19.90, false, true, 2, 'https://globoplay.globo.com/assine/'),
  ('globoplay-premium', 'Globoplay', 'Premium', 'monthly', 39.90, false, true, 3, 'https://globoplay.globo.com/assine/'),
  ('globoplay-premium-anual', 'Globoplay', 'Premium Anual (12x)', 'annual', 24.90, false, true, 4, 'https://globoplay.globo.com/assine/'),

  ('crunchyroll-fan', 'Crunchyroll', 'Fan', 'monthly', 19.90, true, true, 1, 'https://www.crunchyroll.com/pt-br/premium'),
  ('crunchyroll-mega-fan', 'Crunchyroll', 'Mega Fan', 'monthly', 24.90, false, true, 2, 'https://www.crunchyroll.com/pt-br/premium')
on conflict (id) do nothing;

insert into public.streaming_plan_sync_state (provider, source_mode, source_url, status)
values
  ('Netflix', 'live', 'https://help.netflix.com/pt/node/24926', 'idle'),
  ('Disney+', 'live', 'https://www.disneyplus.com/pt-br', 'idle'),
  ('Max', 'live', 'https://www.hbomax.com/br/pt', 'idle'),
  ('Prime Video', 'live', 'https://www.amazon.com.br/prime', 'idle'),
  ('Apple TV+', 'live', 'https://www.apple.com/br/apple-tv/', 'idle'),
  ('Globoplay', 'curated', 'https://globoplay.globo.com/assine/', 'curated'),
  ('Crunchyroll', 'curated', 'https://www.crunchyroll.com/pt-br/premium', 'curated')
on conflict (provider) do nothing;

alter table public.user_subscriptions
  add column if not exists plan_id text references public.streaming_plans(id) on update cascade on delete set null,
  add column if not exists price_mode text not null default 'custom';

alter table public.user_subscriptions
  drop constraint if exists user_subscriptions_price_mode_check,
  drop constraint if exists user_subscriptions_plan_price_mode_check;

alter table public.user_subscriptions
  add constraint user_subscriptions_price_mode_check
    check (price_mode in ('plan', 'custom')),
  add constraint user_subscriptions_plan_price_mode_check
    check (price_mode = 'custom' or plan_id is not null);

create index if not exists idx_user_subscriptions_plan_id
  on public.user_subscriptions (plan_id)
  where plan_id is not null;

-- Coloca todas as assinaturas ativas existentes sem plano no plano padrão de cada streaming
-- e sincroniza o valor mensal para o preço atual desse plano.
update public.user_subscriptions as sub
set
  plan_id = plan.id,
  price_mode = 'plan',
  monthly_price = plan.monthly_price,
  updated_at = timezone('utc'::text, now())
from public.streaming_plans as plan
where sub.active = true
  and sub.plan_id is null
  and plan.provider = sub.provider
  and plan.is_default = true
  and plan.is_active = true;

create schema if not exists private;

create or replace function private.sync_user_subscription_plan_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_provider text;
  v_plan_price numeric(10, 2);
begin
  if new.plan_id is not null then
    select provider, monthly_price
    into v_plan_provider, v_plan_price
    from public.streaming_plans
    where id = new.plan_id;

    if v_plan_provider is null or v_plan_provider <> new.provider then
      raise exception 'Plano inválido para o provedor informado.'
        using errcode = '23514';
    end if;

    if new.price_mode = 'plan' then
      new.monthly_price := v_plan_price;
    end if;
  elsif new.price_mode = 'plan' then
    raise exception 'Assinaturas vinculadas ao plano exigem plan_id.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.sync_user_subscription_plan_price() from public, anon, authenticated;

drop trigger if exists trg_user_subscriptions_sync_plan_price on public.user_subscriptions;
create trigger trg_user_subscriptions_sync_plan_price
  before insert or update of provider, plan_id, price_mode, monthly_price
  on public.user_subscriptions
  for each row
  execute function private.sync_user_subscription_plan_price();

create or replace function private.propagate_streaming_plan_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.monthly_price is distinct from old.monthly_price then
    update public.user_subscriptions
    set
      monthly_price = new.monthly_price,
      updated_at = timezone('utc'::text, now())
    where plan_id = new.id
      and price_mode = 'plan';
  end if;

  return new;
end;
$$;

revoke all on function private.propagate_streaming_plan_price() from public, anon, authenticated;

drop trigger if exists trg_streaming_plans_propagate_price on public.streaming_plans;
create trigger trg_streaming_plans_propagate_price
  after update of monthly_price
  on public.streaming_plans
  for each row
  execute function private.propagate_streaming_plan_price();

create or replace function private.trigger_streaming_plans_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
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

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/sync-streaming-plans',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function private.trigger_streaming_plans_sync() from public, anon, authenticated;

do $cron_setup$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'sync-streaming-plans-daily'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'sync-streaming-plans-daily',
    '15 6 * * *',
    'select private.trigger_streaming_plans_sync();'
  );
end;
$cron_setup$;
