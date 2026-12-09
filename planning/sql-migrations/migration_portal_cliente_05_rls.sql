-- Portal do cliente (fase 0) — parte 5/6: RLS.
--
-- NOTA: casos_select é SUBSTITUÍDA adiante no mesmo lote (migration 18, que
-- soma `and contato_cliente` ao ramo do cliente) e documentos_select pela 16
-- (ramo uploaded_by = auth.uid()). Reexecutar ESTA isolada reverteria o gate de
-- contato — partir sempre da versão da 16/18.
--
-- Adiciona o ramo do cliente nas policies PERMISSIVAS de leitura (OR), espelhando
-- o ramo do parceiro, e ESTENDE a restritiva do andamento para o cliente também
-- furar o "só interno". Reaplicável: ALTER POLICY grava o mesmo valor sem erro.

-- casos: o cliente vê o caso cujo cliente_id é dele.
alter policy casos_select on public.casos
  using (
    ((parceiro_id = auth.uid()) and (select public.parceiro_ativo()))
    or (select public.is_interno())
    or public.sou_este_cliente(cliente_id)
  );

-- clientes: o cliente vê o próprio registro.
alter policy clientes_select on public.clientes
  using (
    (select public.is_interno())
    or (created_by = auth.uid())
    or (exists (select 1 from public.casos
                 where casos.cliente_id = clientes.id
                   and casos.parceiro_id = auth.uid()
                   and (select public.parceiro_ativo())))
    or public.sou_este_cliente(id)
  );

-- andamentos: o cliente vê andamento do caso dele marcado visivel_cliente.
alter policy andamentos_select on public.andamentos
  using (
    (select public.is_interno())
    or (public.caso_do_parceiro(caso_id) and visivel_parceiro)
    or (public.caso_do_cliente(caso_id) and visivel_cliente)
  );

-- escudo LGPD do andamento (RESTRITIVA): o que é do cliente também fura o "só interno".
alter policy perm_andamentos_ler_internos_select on public.andamentos
  using (
    (visivel_parceiro is true)
    or (visivel_cliente is true)
    or (select private.tem_permissao('andamentos:ler_internos'::text, null::text))
  );

-- documentos: o cliente vê documento do caso dele marcado visivel_cliente.
alter policy documentos_select on public.documentos
  using (
    (select public.is_interno())
    or (public.caso_do_parceiro(caso_id) and visivel_parceiro)
    or (public.caso_do_cliente(caso_id) and visivel_cliente)
  );

-- storage: download do arquivo do cliente (espelha documentos_select_visivel_parceiro).
drop policy if exists documentos_select_visivel_cliente on storage.objects;
create policy documentos_select_visivel_cliente on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documentos'
    and exists (
      select 1 from public.documentos d
       where d.storage_path = objects.name
         and d.visivel_cliente = true
         and d.download_cliente = true   -- o freio do DOWNLOAD é no banco, não só o botão escondido
         and public.caso_do_cliente(d.caso_id)
    )
  );
