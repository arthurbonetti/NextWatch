begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(24);

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');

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
insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'aud-015', '{"1":[1]}');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'aud-015', 2);

select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'aud-015'$$,
  'values (2::bigint, 1, 2.00::numeric)', 'O trigger agrega a primeira nota');
select ok(not has_table_privilege('public.user_series_progress', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados no progresso');
select ok(not has_table_privilege('public.user_title_ratings', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados nas notas');
select ok(has_table_privilege('public.title_rating_stats', 'SELECT')
  and not has_table_privilege('public.title_rating_stats', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated tem somente leitura no agregado');
set local request.jwt.claim.sub = '';
select is_empty($$select 1 from public.title_rating_stats where title_id = 'aud-015'$$,
  'A RLS do agregado exige um usuário autenticado');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is_empty($$select 1 from public.user_series_progress where title_id = 'aud-015'$$,
  'A segunda conta não lê o progresso da primeira');
select is_empty($$select 1 from public.user_title_ratings where title_id = 'aud-015'$$,
  'A segunda conta não lê a nota da primeira');
select throws_ok($$insert into public.user_title_ratings (user_id, title_id, rating)
  values ('00000000-0000-4000-8000-000000000001', 'aud-015-outro', 5)$$, '42501', null,
  'A segunda conta não insere notas em nome da primeira');

insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'aud-015', '{"1":[2]}');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'aud-015', 5);
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'aud-015'$$,
  'values (7::bigint, 2, 3.50::numeric)', 'A segunda conta lê a média das duas notas');

insert into public.user_series_progress (user_id, title_id, progress)
values (auth.uid(), 'aud-015', '{"1":[2,3]}')
on conflict (user_id, title_id) do update set progress = excluded.progress;
select results_eq($$select progress from public.user_series_progress where title_id = 'aud-015'$$,
  $$values ('{"1":[2,3]}'::jsonb)$$, 'A segunda conta atualiza o próprio progresso via upsert');
insert into public.user_title_ratings (user_id, title_id, rating)
values (auth.uid(), 'aud-015', 3)
on conflict (user_id, title_id) do update set rating = excluded.rating;
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'aud-015'$$,
  'values (5::bigint, 2, 2.50::numeric)', 'O trigger recalcula a média após o upsert da nota');

delete from public.user_series_progress where title_id = 'aud-015';
delete from public.user_title_ratings where title_id = 'aud-015';
select is_empty($$select 1 from public.user_series_progress where title_id = 'aud-015'$$,
  'A segunda conta exclui o próprio progresso');
select is_empty($$select 1 from public.user_title_ratings where title_id = 'aud-015'$$,
  'A segunda conta exclui a própria nota');
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'aud-015'$$,
  'values (2::bigint, 1, 2.00::numeric)', 'O trigger preserva apenas a nota restante no agregado');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select results_eq($$select progress from public.user_series_progress where title_id = 'aud-015'$$,
  $$values ('{"1":[1]}'::jsonb)$$, 'O progresso da primeira conta foi preservado');
delete from public.user_title_ratings where title_id = 'aud-015';
select results_eq(
  $$select rating_sum, rating_count, average_rating from public.title_rating_stats where title_id = 'aud-015'$$,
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
