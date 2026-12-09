-- Adiciona suporte a mês de renovação (billing_month) para planos anuais
-- em public.user_subscriptions e limpa billing_month quando o plano não é anual.

alter table public.user_subscriptions
  add column if not exists billing_month integer;

alter table public.user_subscriptions
  drop constraint if exists user_subscriptions_billing_month_check;

alter table public.user_subscriptions
  add constraint user_subscriptions_billing_month_check
    check (billing_month is null or billing_month between 1 and 12);

create or replace function private.sync_user_subscription_plan_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_provider text;
  v_plan_price numeric(10, 2);
  v_plan_billing_cycle text;
begin
  if new.plan_id is not null then
    select provider, monthly_price, billing_cycle
    into v_plan_provider, v_plan_price, v_plan_billing_cycle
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

  if new.price_mode <> 'plan' or coalesce(v_plan_billing_cycle, 'monthly') <> 'annual' then
    new.billing_month := null;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_user_subscription_plan_price() from public, anon, authenticated;

drop trigger if exists trg_user_subscriptions_sync_plan_price on public.user_subscriptions;
create trigger trg_user_subscriptions_sync_plan_price
  before insert or update of provider, plan_id, price_mode, monthly_price, billing_month
  on public.user_subscriptions
  for each row
  execute function private.sync_user_subscription_plan_price();
