-- Torna privado o bucket `avatars`, reforça propriedade e cota por conta na admissão (AUD-012 e AUD-013).

-- Garante que nenhum registro legado em user_profiles aponte para pasta de outro titular.
update public.user_profiles
set
  avatar_type = 'initials',
  avatar_preset = null,
  avatar_path = null
where avatar_path is not null
  and split_part(avatar_path, '/', 1) <> user_id::text;

alter table public.user_profiles
  drop constraint if exists user_profiles_avatar_owner_check;

alter table public.user_profiles
  add constraint user_profiles_avatar_owner_check
  check (avatar_path is null or split_part(avatar_path, '/', 1) = user_id::text);

-- Converte o bucket `avatars` para privado mantendo limite de 5 MB e MIME types restritos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Políticas de storage.objects restritas ao titular autenticado e à sua pasta (<auth.uid()>/).
drop policy if exists "Users can view their own avatar files" on storage.objects;
create policy "Users can view their own avatar files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can upload their own avatar files" on storage.objects;
create policy "Users can upload their own avatar files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and coalesce(array_length(storage.foldername(name), 1), 0) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/avatar-[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$')
    and (
      select count(*)
      from storage.objects as existing
      where existing.bucket_id = 'avatars'
        and (storage.foldername(existing.name))[1] = (select auth.uid())::text
    ) < 5
  );

drop policy if exists "Users can update their own avatar files" on storage.objects;
create policy "Users can update their own avatar files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and coalesce(array_length(storage.foldername(name), 1), 0) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/avatar-[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$')
  )
  with check (
    bucket_id = 'avatars'
    and coalesce(array_length(storage.foldername(name), 1), 0) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/avatar-[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$')
  );

drop policy if exists "Users can delete their own avatar files" on storage.objects;
create policy "Users can delete their own avatar files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
