begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000001', '{"birth_date":"2005-01-01"}'),
  ('00000000-0000-4000-8000-000000000002', '{"birth_date":"2005-01-01"}');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
insert into public.user_subscriptions (user_id, subscription_id, provider, monthly_price)
values (auth.uid(), 'netflix', 'Netflix', 20);
insert into public.user_draw_history (user_id, tmdb_id, acao, client_event_id)
values (auth.uid(), 'movie-1', 'assistiu', 'local-1');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
insert into public.user_subscriptions (user_id, subscription_id, provider, monthly_price)
values (auth.uid(), 'netflix', 'Netflix', 30);
insert into public.user_draw_history (user_id, tmdb_id, acao, client_event_id)
values (auth.uid(), 'movie-2', 'ignorou', 'local-1');

select results_eq('select monthly_price from public.user_subscriptions', 'values (30::numeric)',
  'A segunda conta lê somente sua assinatura');
select results_eq('select tmdb_id from public.user_draw_history', $$values ('movie-2'::text)$$,
  'A segunda conta lê somente seu histórico');
select throws_ok($$insert into public.user_subscriptions (user_id, subscription_id, provider, monthly_price)
  values ('00000000-0000-4000-8000-000000000001', 'outra', 'Max', 10)$$, '42501', null,
  'Não se pode criar uma assinatura para outra conta');
select throws_ok($$insert into public.user_draw_history (user_id, tmdb_id, acao)
  values ('00000000-0000-4000-8000-000000000001', 'movie-2', 'salvou')$$, '42501', null,
  'Não se pode criar um histórico para outra conta');
select throws_ok($$update public.user_subscriptions set subscription_id = 'outra',
  user_id = '00000000-0000-4000-8000-000000000001'$$, '42501', null,
  'Não se pode transferir uma assinatura');
select throws_ok($$update public.user_draw_history set client_event_id = 'outro',
  user_id = '00000000-0000-4000-8000-000000000001'$$, '42501', null,
  'Não se pode transferir um evento');
select throws_ok($$insert into public.user_draw_history (user_id, tmdb_id, acao, client_event_id)
  values (auth.uid(), 'movie-2', 'ignorou', 'local-1')$$, '23505', null,
  'O mesmo evento só pode ser gravado uma vez por conta');
select throws_ok($$insert into public.user_draw_history (user_id, tmdb_id, acao)
  values (auth.uid(), 'movie-2', 'inválida')$$, '23514', null, 'Uma ação inválida é rejeitada');

select results_eq($$select acao from public.user_draw_history$$, $$values ('ignorou'::text)$$,
  'A ação legada é preservada');
select results_eq($$update public.user_draw_history set acao = 'sem ação' returning acao$$,
  $$values ('sem ação'::text)$$, 'A ação neutra é aceita para o próprio histórico');

-- Sem filtro no cliente, cada operação ainda deve alcançar exatamente a linha do dono.
select results_eq($$update public.user_subscriptions set active = true returning user_id$$,
  'select auth.uid()', 'A alteração de assinatura atinge somente o dono');
select results_eq($$update public.user_draw_history set acao = 'salvou' returning user_id$$,
  'select auth.uid()', 'A alteração de ação atinge somente o dono');
select results_eq('delete from public.user_subscriptions returning user_id',
  'select auth.uid()', 'A exclusão de assinatura atinge somente o dono');
select results_eq('delete from public.user_draw_history returning user_id',
  'select auth.uid()', 'A exclusão de histórico atinge somente o dono');

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select results_eq('select monthly_price from public.user_subscriptions', 'values (20::numeric)',
  'A assinatura da primeira conta foi preservada');
select results_eq('select acao from public.user_draw_history', $$values ('assistiu'::text)$$,
  'O histórico da primeira conta foi preservado');
select ok(not has_table_privilege('public.user_subscriptions', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados em assinaturas');
select ok(not has_table_privilege('public.user_draw_history', 'TRUNCATE, REFERENCES, TRIGGER'),
  'Authenticated só tem privilégios de dados no histórico');

set local role anon;
select throws_ok('select * from public.user_subscriptions', '42501', null,
  'A leitura anônima de assinaturas é bloqueada');
select throws_ok('select * from public.user_draw_history', '42501', null,
  'A leitura anônima do histórico é bloqueada');
select ok(not has_table_privilege('public.user_subscriptions', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'Anon não pode escrever em assinaturas');
select ok(not has_table_privilege('public.user_draw_history', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'Anon não pode escrever no histórico');

select * from finish();
rollback;
