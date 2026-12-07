-- Portal do cliente (fase 0) — parte 1/6: valor de enum.
--
-- O cliente final (titular do caso) ganha um MODO DE ACESSO próprio, espelhando
-- o parceiro. O trigger private.tg_membros_para_usuarios faz
-- tipo_acesso::public.tipo_usuario, então o valor 'cliente' precisa existir no
-- enum ANTES de qualquer conta de cliente ser criada — por isso fica sozinho
-- nesta migration (ADD VALUE não pode ser usado na mesma transação em que nasce).
alter type public.tipo_usuario add value if not exists 'cliente';
