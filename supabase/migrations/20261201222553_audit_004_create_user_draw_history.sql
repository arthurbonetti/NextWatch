-- O histórico de homologação já tem registros e uma chave numérica usada pelo app.
create table if not exists public.user_draw_history (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  tmdb_id text not null,
  sorteado_em timestamptz not null default timezone('utc'::text, now()),
  acao text not null,
  title text,
  kind text,
  tmdb_poster_path text,
  color text
);

-- Clientes anteriores não enviam a chave de evento. Seus IDs e registros são preservados.
alter table public.user_draw_history
  add column client_event_id text,
  add constraint user_draw_history_event_id_check
    check (char_length(btrim(client_event_id)) > 0 and char_length(client_event_id) <= 128),
  add constraint user_draw_history_user_event_key unique (user_id, client_event_id);

alter table public.user_draw_history
  drop constraint if exists user_draw_history_user_id_fkey,
  drop constraint if exists user_draw_history_tmdb_id_check,
  drop constraint if exists user_draw_history_acao_check,
  drop constraint if exists user_draw_history_title_check,
  drop constraint if exists user_draw_history_kind_check,
  drop constraint if exists user_draw_history_tmdb_poster_path_check,
  drop constraint if exists user_draw_history_color_check;

alter table public.user_draw_history
  add constraint user_draw_history_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade,
  add constraint user_draw_history_tmdb_id_check
    check (char_length(btrim(tmdb_id)) > 0 and char_length(tmdb_id) <= 128),
  add constraint user_draw_history_acao_check
    check (acao in ('assistiu', 'salvou', 'sorteou outro', 'ignorou')),
  add constraint user_draw_history_title_check
    check (char_length(title) between 1 and 500),
  add constraint user_draw_history_kind_check
    check (kind in ('Filme', 'Série', 'Anime')),
  add constraint user_draw_history_tmdb_poster_path_check
    check (tmdb_poster_path ~ '^/[a-zA-Z0-9._-]{1,120}$' and strpos(tmdb_poster_path, '..') = 0),
  add constraint user_draw_history_color_check
    check (color ~ '^#[0-9a-fA-F]{6}$');

create index if not exists user_draw_history_user_sorteado_idx
  on public.user_draw_history (user_id, sorteado_em desc);

alter table public.user_draw_history enable row level security;

revoke all on table public.user_draw_history from public, anon, authenticated;
grant select, insert, update, delete on table public.user_draw_history to authenticated;

-- A coluna IDENTITY gera o ID sem exigir acesso direto à sequência.
do $$
begin
  execute format('revoke all on sequence %s from public, anon, authenticated',
    pg_get_serial_sequence('public.user_draw_history', 'id')::regclass);
end $$;

drop policy if exists "Users can view their own draw history" on public.user_draw_history;
create policy "Users can view their own draw history" on public.user_draw_history
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert into their own draw history" on public.user_draw_history;
create policy "Users can insert into their own draw history" on public.user_draw_history
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own draw history" on public.user_draw_history;
create policy "Users can update their own draw history" on public.user_draw_history
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own draw history" on public.user_draw_history;
create policy "Users can delete their own draw history" on public.user_draw_history
  for delete to authenticated
  using ((select auth.uid()) = user_id);
