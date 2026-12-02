-- Bucket público para logos. Caminho obrigatório: <establishment_id>/<arquivo>.
-- Só o administrador ativo daquele estabelecimento grava na própria pasta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create policy "logos: adm insere na pasta da loja" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_admin()
              and (storage.foldername(name))[1] = public.auth_establishment()::text);

create policy "logos: adm altera na pasta da loja" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_admin()
         and (storage.foldername(name))[1] = public.auth_establishment()::text);

create policy "logos: adm remove na pasta da loja" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_admin()
         and (storage.foldername(name))[1] = public.auth_establishment()::text);
