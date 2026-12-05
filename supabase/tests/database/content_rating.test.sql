begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

select throws_ok($$
  insert into auth.users (id) values ('00000000-0000-4000-8000-000000000051')
$$, '22007', null, 'Cadastro exige data de nascimento');
select throws_ok($$
  insert into auth.users (id, raw_user_meta_data)
  values ('00000000-0000-4000-8000-000000000051', '{"birth_date":"2010-02-30"}')
$$, '22008', null, 'Cadastro rejeita datas impossíveis');
select throws_ok($$
  insert into auth.users (id, raw_user_meta_data)
  values ('00000000-0000-4000-8000-000000000051', '{"birth_date":"2999-01-01"}')
$$, '23514', null, 'Cadastro rejeita datas futuras');

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000051', jsonb_build_object(
    'birth_date', ((now() at time zone 'America/Sao_Paulo')::date - interval '16 years')::date
  )),
  ('00000000-0000-4000-8000-000000000052', '{"birth_date":"2005-01-01"}');

update auth.users set raw_user_meta_data = '{"birth_date":"1990-01-01"}'
where id = '00000000-0000-4000-8000-000000000051';

insert into public.catalog_titles
  (id, tmdb_id, endpoint, title, kind, services, vote_average, vote_count, icon, content_rating)
values
  ('content-rating-livre', 1, 'movie', 'Livre', 'Filme', array['content-rating-provider'], 8, 100, 'movie', 0),
  ('content-rating-14', 2, 'movie', '14 anos', 'Filme', array['content-rating-provider'], 8, 100, 'movie', 14),
  ('content-rating-16', 3, 'tv', '16 anos', 'Série', array['content-rating-provider'], 8, 100, 'live-tv', 16),
  ('content-rating-18', 4, 'movie', '18 anos', 'Filme', array['content-rating-provider'], 8, 100, 'movie', 18),
  ('content-rating-unknown', 5, 'movie', 'Sem classificação', 'Filme', array['content-rating-provider'], 8, 100, 'movie', null);

select ok(not has_function_privilege('anon', 'public.get_my_maximum_content_rating()', 'EXECUTE'),
  'Limite é retornado apenas para usuários autenticados');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000051';

select is((select count(*) from public.user_content_preferences), 1::bigint, 'Usuário lê apenas as próprias preferências');
select is(public.get_my_maximum_content_rating(), 16::smallint, 'Idade vem da data registrada no cadastro');
select throws_ok($$
  update public.user_content_preferences set birth_date = '1990-01-01'
$$, '42501', null, 'Usuário não pode alterar a data que controla o limite');
select throws_ok($$
  update public.user_content_preferences set maximum_rating = 18
$$, '23514', null, 'Usuário de 16 anos não pode selecionar 18');
select throws_ok($$
  update public.user_content_preferences set maximum_rating = 15
$$, '23514', null, 'Apenas classificações oficiais são aceitas');
select is_empty($$
  update public.user_content_preferences set maximum_rating = 0
  where user_id = '00000000-0000-4000-8000-000000000052' returning user_id
$$, 'Usuário não pode alterar o limite de outra conta');
select results_eq(
  $$select id from public.catalog_titles where services @> array['content-rating-provider'] order by id$$,
  $$values ('content-rating-14'), ('content-rating-16'), ('content-rating-livre')$$,
  'A consulta direta oculta 18 e títulos sem classificação');
select is(
  public.get_catalog_summary(array['content-rating-provider'])->>'totalCount', '3',
  'Resumo do catálogo conta apenas os títulos permitidos');
select is(
  (select count(*) from public.query_catalog_titles(array['content-rating-provider'])), 3::bigint,
  'Explorar pagina apenas os títulos permitidos');
select is(
  public.count_roulette_candidates(array['content-rating-provider']), 3,
  'Contagem de candidatos respeita o limite');
select results_eq(
  $$select id from public.draw_roulette_titles(array['content-rating-provider']) order by id$$,
  $$values ('content-rating-14'), ('content-rating-16'), ('content-rating-livre')$$,
  'A roleta sorteia somente títulos permitidos');
select results_eq(
  $$select id from public.get_daily_catalog_titles(array['content-rating-provider'], 1) order by id$$,
  $$values ('content-rating-14'), ('content-rating-16'), ('content-rating-livre')$$,
  'Sugestões diárias respeitam o limite');

select lives_ok($$update public.user_content_preferences set maximum_rating = 14$$, 'Adolescente pode baixar o limite');
select is(public.get_my_maximum_content_rating(), 14::smallint, 'O novo limite entra em vigor imediatamente');
select is(
  (select count(*) from public.query_catalog_titles(array['content-rating-provider'])), 2::bigint,
  'Explorar é atualizado quando o limite é salvo');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000052';

update public.user_content_preferences set maximum_rating = 18;
select results_eq(
  $$select public.get_my_maximum_content_rating(), count(*) from public.query_catalog_titles(array['content-rating-provider'])$$,
  $$values (18::smallint, 5::bigint)$$, 'Adulto pode selecionar e visualizar até 18 anos');

select * from finish();
rollback;
