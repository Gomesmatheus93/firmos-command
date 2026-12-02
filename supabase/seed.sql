-- Dados de exemplo para desenvolvimento local (supabase db reset).
-- Pré-requisito: um usuário admin@piloto.local criado em Authentication > Users.
do $$
declare v_est uuid;
begin
  if not exists (select 1 from auth.users where email = 'admin@piloto.local') then
    raise notice 'Crie o usuário admin@piloto.local e rode este seed novamente.';
    return;
  end if;
  v_est := private.create_establishment('piloto', 'Espetinho Piloto', 'admin@piloto.local', 'Administrador', '#c2410c');
  insert into public.products (establishment_id, name, category, price_cents, track_stock, stock_qty, stock_min) values
    (v_est, 'Espetinho de carne',   'Espetinhos', 1000, true, 50, 10),
    (v_est, 'Espetinho de frango',  'Espetinhos',  900, true, 50, 10),
    (v_est, 'Espetinho de queijo',  'Espetinhos',  900, true, 30, 5),
    (v_est, 'Linguiça',             'Espetinhos',  900, true, 30, 5),
    (v_est, 'Farofa',               'Acompanhamentos', 500, false, 0, 0),
    (v_est, 'Vinagrete',            'Acompanhamentos', 400, false, 0, 0),
    (v_est, 'Cerveja 600ml',        'Bebidas', 1400, true, 48, 12),
    (v_est, 'Refrigerante lata',    'Bebidas',  600, true, 48, 12),
    (v_est, 'Água',                 'Bebidas',  400, true, 24, 6);
end $$;
