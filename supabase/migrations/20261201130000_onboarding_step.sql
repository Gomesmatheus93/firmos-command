-- Guarda em que passo do onboarding o adm parou (1 = Marca, 2 = Cardápio, 3 = Pronto),
-- para continuar de onde parou ao sair, recarregar ou trocar de aparelho.
alter table public.establishments
  add column onboarding_step int not null default 1 check (onboarding_step between 1 and 3);

create function public.set_onboarding_step(p_step int)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  update public.establishments
     set onboarding_step = greatest(1, least(3, coalesce(p_step, 1)))
   where id = me.establishment_id;
end $$;

revoke all on function public.set_onboarding_step(int) from public, anon;
grant execute on function public.set_onboarding_step(int) to authenticated;
