-- Adiciona os planos anuais oficiais ausentes (Disney+, Apple TV+ e Crunchyroll)
-- em public.streaming_plans e ajusta sort_order do Apple One.

insert into public.streaming_plans (
  id, provider, name, billing_cycle, monthly_price, is_default, is_active, sort_order, source_url
)
values
  ('disney-padrao-anual', 'Disney+', 'Padrão Anual (12x)', 'annual', 33.99, false, true, 4, 'https://www.disneyplus.com/pt-br'),
  ('disney-premium-anual', 'Disney+', 'Premium Anual (12x)', 'annual', 48.99, false, true, 5, 'https://www.disneyplus.com/pt-br'),
  ('apple-tv-anual', 'Apple TV+', 'Anual', 'annual', 23.25, false, true, 2, 'https://www.apple.com/br/apple-tv/'),
  ('crunchyroll-fan-anual', 'Crunchyroll', 'Fan Anual', 'annual', 11.91, false, true, 3, 'https://www.crunchyroll.com/pt-br/premium'),
  ('crunchyroll-mega-fan-anual', 'Crunchyroll', 'Mega Fan Anual', 'annual', 14.91, false, true, 4, 'https://www.crunchyroll.com/pt-br/premium')
on conflict (id) do nothing;

update public.streaming_plans
set
  sort_order = case id
    when 'apple-one-individual' then 3
    when 'apple-one-familiar' then 4
    else sort_order
  end,
  updated_at = timezone('utc'::text, now())
where id in ('apple-one-individual', 'apple-one-familiar');
