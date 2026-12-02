-- Quantidade de comandas numeradas exibidas (01..N) na tela Comandas. Padrão: 50.
alter table public.establishments
  add column tab_count int not null default 50 check (tab_count between 1 and 500);

create function public.set_tab_count(p_count int)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  if p_count is null or p_count < 1 or p_count > 500 then
    raise exception 'Informe uma quantidade entre 1 e 500.';
  end if;
  update public.establishments set tab_count = p_count where id = me.establishment_id;
end $$;

revoke all on function public.set_tab_count(int) from public, anon;
grant execute on function public.set_tab_count(int) to authenticated;
