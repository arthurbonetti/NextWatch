begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

insert into auth.users (id, raw_user_meta_data)
values ('00000000-0000-4000-8000-000000000001', '{"birth_date":"2005-01-01"}');

insert into public.catalog_titles (id, tmdb_id, endpoint, title, kind, services, vote_average, icon)
select 'daily-test-' || n, n, 'movie', 'Obra ' || n, 'Filme',
  case when n <= 30 then array['daily-test-primary'] else array['daily-test-other'] end,
  case n when 33 then 6.9 when 34 then 0 else 7.0 end, 'movie'
from generate_series(1, 34) as titles(n);

select ok(not has_function_privilege('anon', 'public.get_daily_catalog_titles(text[], integer)', 'EXECUTE'),
  'A consulta exige autenticação');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';

select is(
  (select count(distinct id) from public.get_daily_catalog_titles(array['daily-test-primary'], 20792)),
  8::bigint, 'Retorna oito títulos distintos');

select is_empty($$
  select id from public.get_daily_catalog_titles(array['daily-test-primary'], 20792)
  where not ('daily-test-primary' = any(services))
$$, 'Usa os serviços selecionados');

select results_eq(
  $$select id from public.get_daily_catalog_titles(array['daily-test-primary', 'daily-test-other'], 20792)$$,
  $$select id from public.get_daily_catalog_titles(array['daily-test-other', 'daily-test-primary'], 20792)$$,
  'Repete a seleção e a ordem no mesmo dia');

select isnt(
  (select array_agg(id order by id) from public.get_daily_catalog_titles(array['daily-test-primary'], 20792)),
  (select array_agg(id order by id) from public.get_daily_catalog_titles(array['daily-test-primary'], 20793)),
  'Muda os títulos selecionados entre dois dias');

select cmp_ok((
  select count(distinct daily.id) from generate_series(20792, 20805) as days(day)
  cross join lateral public.get_daily_catalog_titles(array['daily-test-primary'], days.day) as daily
), '>', 12::bigint, 'A rotação alcança obras fora da amostra de doze destaques');

select is(
  (select count(*) from public.get_daily_catalog_titles(array['daily-test-other'], 20792)),
  2::bigint, 'Inclui nota 7,0 e exclui 6,9 e obras sem nota');

select * from finish();
rollback;
