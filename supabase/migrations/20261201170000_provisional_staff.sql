-- =====================================================================
-- Acesso provisório de funcionários
-- O adm gera usuário + senha com validade. A conta é criada pelo cadastro
-- público (e-mail técnico <slug>.<codigo>@equipe.firmus.test, nunca usado
-- para envio) e em seguida vinculada à loja por claim_provisional_staff.
-- A validade é verificada em todas as checagens de acesso do banco.
-- =====================================================================

alter table public.profiles
  add column provisional boolean not null default false,
  add column login_code text,
  add column expires_at timestamptz;

-- Checagens de acesso passam a respeitar a validade
create or replace function public.auth_establishment() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.establishment_id
    from public.profiles p
    join public.establishments e on e.id = p.establishment_id
   where p.user_id = auth.uid() and p.active and e.active
     and (p.expires_at is null or p.expires_at > now())
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role = 'admin'
      from public.profiles p
      join public.establishments e on e.id = p.establishment_id
     where p.user_id = auth.uid() and p.active and e.active
       and (p.expires_at is null or p.expires_at > now())), false)
$$;

create or replace function public.can_cash() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role = 'admin' or p.can_manage_cash
      from public.profiles p
      join public.establishments e on e.id = p.establishment_id
     where p.user_id = auth.uid() and p.active and e.active
       and (p.expires_at is null or p.expires_at > now())), false)
$$;

create or replace function private.me() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles;
begin
  select p.* into v
    from public.profiles p
    join public.establishments e on e.id = p.establishment_id
   where p.user_id = auth.uid() and p.active and e.active;
  if not found then
    raise exception 'Sessão inválida ou usuário desativado. Entre novamente.' using errcode = '42501';
  end if;
  if v.expires_at is not null and v.expires_at <= now() then
    raise exception 'Seu acesso provisório expirou. Peça um novo ao administrador.' using errcode = '42501';
  end if;
  return v;
end $$;

-- Vincula à loja do adm uma conta provisória recém-criada.
-- Só aceita a conta cujo e-mail técnico corresponde à loja e ao código, criada há pouco e sem perfil.
create function public.claim_provisional_staff(p_user_id uuid, p_name text, p_code text, p_days int)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_slug text;
  v_email text;
  v_created timestamptz;
  v_expires timestamptz;
begin
  if p_name is null or length(btrim(p_name)) = 0 then raise exception 'Informe o nome do funcionário.'; end if;
  if p_code !~ '^[a-z0-9]{4,12}$' then raise exception 'Código inválido.'; end if;
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'Validade deve ser de 1 a 90 dias.'; end if;

  select slug into v_slug from public.establishments where id = me.establishment_id;
  select email, created_at into v_email, v_created from auth.users where id = p_user_id;
  if v_email is null or lower(v_email) <> v_slug || '.' || p_code || '@equipe.firmus.test' then
    raise exception 'Conta provisória inválida.';
  end if;
  if v_created < now() - interval '15 minutes' then
    raise exception 'Conta provisória expirou antes de ser vinculada. Gere outra.';
  end if;
  if exists (select 1 from public.profiles where user_id = p_user_id) then
    raise exception 'Esta conta já está vinculada.';
  end if;

  v_expires := now() + make_interval(days => p_days);
  insert into public.profiles (user_id, establishment_id, name, email, role, can_manage_cash, provisional, login_code, expires_at)
  values (p_user_id, me.establishment_id, btrim(p_name), lower(v_email), 'staff', false, true, p_code, v_expires);
  return v_expires;
end $$;

-- Renova (estende) ou encerra um acesso provisório
create function public.extend_provisional_staff(p_user_id uuid, p_days int)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  v_expires timestamptz;
begin
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'Validade deve ser de 1 a 90 dias.'; end if;
  v_expires := now() + make_interval(days => p_days);
  update public.profiles set expires_at = v_expires, active = true
   where user_id = p_user_id and establishment_id = me.establishment_id and provisional;
  if not found then raise exception 'Acesso provisório não encontrado.'; end if;
  return v_expires;
end $$;

create function public.end_provisional_staff(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.require_admin();
begin
  update public.profiles set active = false, expires_at = least(coalesce(expires_at, now()), now())
   where user_id = p_user_id and establishment_id = me.establishment_id and provisional;
  if not found then raise exception 'Acesso provisório não encontrado.'; end if;
end $$;

-- Conta técnica de equipe nunca cria loja própria pelo onboarding
create or replace function public.create_my_establishment(p_name text, p_slug text, p_business_type text,
                                                          p_admin_name text, p_primary_color text default '#c2410c')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_slug  text := lower(btrim(coalesce(p_slug, '')));
  v_est   uuid;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Entre novamente.' using errcode = '42501';
  end if;
  select email into v_email from auth.users where id = v_uid;
  if lower(coalesce(v_email, '')) like '%@equipe.firmus.test' then
    raise exception 'Esta é uma conta de equipe e não pode criar estabelecimento.';
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    raise exception 'Sua conta já está vinculada a um estabelecimento.';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Informe o nome do estabelecimento.';
  end if;
  if p_admin_name is null or length(btrim(p_admin_name)) = 0 then
    raise exception 'Informe o seu nome.';
  end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,39}$' then
    raise exception 'Endereço inválido: use de 3 a 40 letras minúsculas, números ou hífen.';
  end if;
  if coalesce(p_primary_color, '') !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Cor inválida.';
  end if;

  begin
    insert into public.establishments (slug, name, primary_color, business_type, onboarding_done)
    values (v_slug, btrim(p_name), lower(p_primary_color), nullif(btrim(coalesce(p_business_type, '')), ''), false)
    returning id into v_est;
  exception when unique_violation then
    raise exception 'O endereço "%" já está em uso. Escolha outro.', v_slug;
  end;

  insert into public.profiles (user_id, establishment_id, name, email, role, can_manage_cash)
  values (v_uid, v_est, btrim(p_admin_name), lower(v_email), 'admin', true);
  return v_est;
end $$;

revoke all on function public.claim_provisional_staff(uuid, text, text, int),
  public.extend_provisional_staff(uuid, int), public.end_provisional_staff(uuid) from public, anon;
grant execute on function public.claim_provisional_staff(uuid, text, text, int),
  public.extend_provisional_staff(uuid, int), public.end_provisional_staff(uuid) to authenticated;
