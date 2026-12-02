-- Cria um novo estabelecimento com seu primeiro administrador.
-- 1) Antes, crie o usuário em Authentication > Users > Add user
--    (e-mail + senha, marque "Auto Confirm User").
-- 2) Ajuste os valores abaixo e rode no SQL Editor do Supabase.
select private.create_establishment(
  'espetinho-do-ze',        -- slug (usado em ?loja=espetinho-do-ze): minúsculas, números e hífen
  'Espetinho do Zé',        -- nome exibido
  'ze@exemplo.com',         -- e-mail do usuário criado no passo 1
  'Zé',                     -- nome do administrador
  '#c2410c'                 -- cor principal (hex)
);
