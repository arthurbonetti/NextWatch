begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(31);

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000001', '{"birth_date":"2005-01-01"}'),
  ('00000000-0000-4000-8000-000000000002', '{"birth_date":"2005-01-01"}');

select ok(not has_schema_privilege('authenticated', 'private', 'USAGE, CREATE'),
  'Authenticated não acessa o esquema privado');
select ok(not has_schema_privilege('anon', 'private', 'USAGE, CREATE'),
  'Anon não acessa o esquema privado');
select ok(not has_function_privilege('authenticated', 'private.apply_title_rating_delta(text, bigint, integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.sync_title_rating_stats()', 'EXECUTE'),
  'Authenticated não executa as funções privadas');
select ok(not has_function_privilege('anon', 'private.apply_title_rating_delta(text, bigint, integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.sync_title_rating_stats()', 'EXECUTE'),
  'Anon não executa as funções privadas');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select throws_ok($$insert into public.user_title_ratings (user_id, title_id, rating)
  values (auth.uid(), 'tmdb-tv-15015', 2)$$, '23514', null,
  'A avaliação exige progresso salvo do titular');
select throws_ok($$insert into public.user_series_progress (user_id, title_id, progress)
  values (auth.uid(), 'tmdb-tv-15015', '{"1":[1,1]}')$$, '23514', null,
  'O progresso rejeita episódios duplicados');
select throws_ok($$insert into public.user_series_progress (user_id, title_id, progress)
  values (auth.uid(), 'tmdb-tv-15015', '{"1000":[1]}')$$, '23514', null,
  'O progresso rejeita um número de temporada acima do limite');
insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'tmdb-movie-15015', '{"1":[1]}');
select throws_ok($$insert into public.user_title_ratings (user_id, title_id, rating)
  values (auth.uid(), 'tmdb-movie-15015', 4)$$, '23514', null,
  'Episódios regulares não tornam um filme elegível');
update public.user_series_progress set progress = '{"0":[1]}' where title_id = 'tmdb-movie-15015';
select lives_ok($$insert into public.user_title_ratings (user_id, title_id, rating)
  values (auth.uid(), 'tmdb-movie-15015', 4)$$,
  'A temporada zero torna o filme elegível');
insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'tmdb-tv-15015', '{"1":[1]}');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'tmdb-tv-15015', 2);

select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (2::bigint, 1, 2.00::numeric)', 'O trigger agrega a primeira nota');
select ok(not has_table_privilege('public.user_series_progress', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados no progresso');
select ok(not has_table_privilege('public.user_title_ratings', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados nas notas');
select ok(has_table_privilege('public.title_rating_stats', 'SELECT')
  and not has_table_privilege('public.title_rating_stats', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated tem somente leitura no agregado');
set local request.jwt.claim.sub = '';
select is_empty($$select 1 from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'A RLS do agregado exige um usuário autenticado');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is_empty($$select 1 from public.user_series_progress where title_id = 'tmdb-tv-15015'$$,
  'A segunda conta não lê o progresso da primeira');
select is_empty($$select 1 from public.user_title_ratings where title_id = 'tmdb-tv-15015'$$,
  'A segunda conta não lê a nota da primeira');
select throws_ok($$insert into public.user_title_ratings (user_id, title_id, rating)
  values ('00000000-0000-4000-8000-000000000001', 'aud-015-outro', 5)$$, '42501', null,
  'A segunda conta não insere notas em nome da primeira');

insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'tmdb-tv-15015', '{"1":[2]}');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'tmdb-tv-15015', 5);
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (7::bigint, 2, 3.50::numeric)', 'A segunda conta lê a média das duas notas');

insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'tmdb-tv-15015', '{"1":[2,3]}')
on conflict (user_id, title_id) do update set progress = excluded.progress;
select results_eq($$select progress from public.user_series_progress where title_id = 'tmdb-tv-15015'$$,
  $$values ('{"1":[2,3]}'::jsonb)$$, 'A segunda conta atualiza o próprio progresso via upsert');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'tmdb-tv-15015', 3)
on conflict (user_id, title_id) do update set rating = excluded.rating;
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (5::bigint, 2, 2.50::numeric)', 'O trigger recalcula a média após o upsert da nota');

delete from public.user_series_progress where title_id = 'tmdb-tv-15015';
select results_eq(
  $$select rating_sum, rating_count from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (2::bigint, 1)', 'O voto sai do agregado ao perder o progresso elegível');
select throws_ok($$update public.user_title_ratings set rating = 5 where title_id = 'tmdb-tv-15015'$$,
  '23514', null, 'O titular não edita uma nota sem progresso elegível');
delete from public.user_title_ratings where title_id = 'tmdb-tv-15015';
select is_empty($$select 1 from public.user_series_progress where title_id = 'tmdb-tv-15015'$$,
  'A segunda conta exclui o próprio progresso');
select is_empty($$select 1 from public.user_title_ratings where title_id = 'tmdb-tv-15015'$$,
  'A segunda conta exclui a própria nota');
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (2::bigint, 1, 2.00::numeric)', 'O trigger preserva apenas a nota restante no agregado');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select results_eq($$select progress from public.user_series_progress where title_id = 'tmdb-tv-15015'$$,
  $$values ('{"1":[1]}'::jsonb)$$, 'O progresso da primeira conta foi preservado');
delete from public.user_title_ratings where title_id = 'tmdb-tv-15015';
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'tmdb-tv-15015'$$,
  'values (0::bigint, 0, 0.00::numeric)', 'O trigger zera o agregado após a última exclusão');

set local role anon;
select ok(not has_table_privilege('public.user_series_progress', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'Anon não tem privilégios no progresso');
select ok(not has_table_privilege('public.user_title_ratings', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'Anon não tem privilégios nas notas');
select ok(not has_table_privilege('public.title_rating_stats', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'Anon não tem privilégios no agregado');
select throws_ok('select * from public.title_rating_stats', '42501', null, 'A leitura anônima do agregado é bloqueada');

select * from finish();
rollback;
