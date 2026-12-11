-- Fecha o furo do DOWNLOAD do parceiro (achado da revisão do Portal do cliente).
--
-- A marca `documentos.download_parceiro` devia travar o DOWNLOAD do arquivo
-- (não só esconder o botão): documento pode ser VISÍVEL ao parceiro mas NÃO
-- baixável. Mas a policy de storage `documentos_select_visivel_parceiro` só
-- conferia `visivel_parceiro` — então o parceiro baixava por URL assinada um doc
-- visível-mas-não-baixável. Já corrigido para o CLIENTE
-- (documentos_select_visivel_cliente); aqui fecha o mesmo furo, PRÉ-EXISTENTE,
-- do parceiro (muda o comportamento do parceiro — ok da Naira).
--
-- Recriado FIEL à definição viva (pg_policies): mantém o braço is_interno (a
-- equipe baixa tudo) e o `casos.parceiro_id = auth.uid()` inline como está —
-- só ACRESCENTA `d.download_parceiro = true` no braço do parceiro.
alter policy documentos_select_visivel_parceiro on storage.objects
  using (
    bucket_id = 'documentos'
    and (
      (select public.is_interno())
      or exists (
        select 1 from public.documentos d
         where d.storage_path = objects.name
           and d.visivel_parceiro = true
           and d.download_parceiro = true
           and exists (
             select 1 from public.casos c
              where c.id = d.caso_id and c.parceiro_id = auth.uid()
           )
      )
    )
  );
