#!/usr/bin/env node
// Seed LOCAL do portal do cliente: liga o módulo no Canário e cria uma conta de
// cliente (e2e+cliente@…) com um caso, linha do tempo (um andamento visível e um
// interno), uma perícia futura e um documento compartilhado. Para ver o portal
// rodando no app local. Idempotente. Só roda no Supabase LOCAL.
//
//   bun run local:copiar && bun run local:rbac        # base (Canário + contas)
//   node scripts/msc-sql.mjs --local --file planning/sql-migrations/migration_portal_cliente_0*.sql
//   node scripts/seed-portal-cliente-local.mjs
//
// Senha: STAGING_SYNTH_PASSWORD (.env.local).

import { execSync } from "node:child_process";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const envLocal = (nome) => {
  const arquivo = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
  return arquivo.match(new RegExp(`^${nome}=(.*)$`, "m"))?.[1]?.replace(/^"|"$/g, "").trim() || process.env[nome];
};

const st = JSON.parse(execSync("bunx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const API = st.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API)) {
  console.error(`alvo não é o Supabase local: ${API}`);
  process.exit(1);
}
const SENHA = envLocal("STAGING_SYNTH_PASSWORD");
if (!SENHA) { console.error("STAGING_SYNTH_PASSWORD ausente no .env.local / ambiente"); process.exit(1); }
const TERMOS = /TERMOS_VERSAO = "([^"]+)"/.exec(fs.readFileSync("supabase/functions/_shared/termos.ts", "utf8"))?.[1] ?? null;

const admin = createClient(API, st.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const EMAIL = "e2e+cliente@marasandraconnect.com";
const NOME = "Cliente Demo do Portal";
const falha = (oque, err) => { if (err) throw new Error(`${oque}: ${err.message ?? JSON.stringify(err)}`); };
const log = (...a) => console.log("  ·", ...a);

// 1. Canário + papel cliente + enum (as migrations do portal precisam estar aplicadas).
const { data: canario } = await admin.from("escritorios").select("id, nome").eq("slug", "canario").maybeSingle();
if (!canario) { console.error("Canário não encontrado — rode `bun run local:rbac` primeiro."); process.exit(1); }
const ESC = canario.id;
const { data: papelCliente } = await admin.from("papeis").select("id").eq("chave", "cliente").is("escritorio_id", null).maybeSingle();
if (!papelCliente) { console.error("papel 'cliente' não existe — aplique as migration_portal_cliente_*.sql no local."); process.exit(1); }

// 2. Liga o módulo do portal no Canário.
falha("módulo portal_cliente", (await admin.from("escritorio_integracoes").upsert(
  { escritorio_id: ESC, tipo: "portal_cliente", ativo: true, config: {}, updated_at: new Date().toISOString() },
  { onConflict: "escritorio_id,tipo" },
)).error);
log(`módulo portal_cliente ligado no ${canario.nome}`);

// 3. Conta do cliente (Auth + usuarios + membro cliente).
const { data: lista, error: eList } = await admin.auth.admin.listUsers({ perPage: 1000 });
falha("listUsers", eList);
let u = lista.users.find((x) => x.email?.toLowerCase() === EMAIL);
if (!u) {
  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: SENHA, email_confirm: true, user_metadata: { nome: NOME } });
  falha("createUser", error);
  u = data.user;
} else {
  falha("updateUser", (await admin.auth.admin.updateUserById(u.id, { password: SENHA, email_confirm: true, ban_duration: "none" })).error);
}
const UID = u.id;
const agora = new Date().toISOString();
const { data: jaUser } = await admin.from("usuarios").select("id").eq("id", UID).maybeSingle();
if (!jaUser) {
  falha("usuarios", (await admin.from("usuarios").insert({
    id: UID, email: EMAIL, nome: NOME, tipo: "cliente", ativo: true,
    onboarded_em: agora, aceitou_termos_em: agora, termos_versao: TERMOS, senha_definida_em: agora,
    escritorio_origem_id: ESC, escritorio_ativo_id: ESC,
  })).error);
} else {
  falha("usuarios (update)", (await admin.from("usuarios").update({
    tipo: "cliente", onboarded_em: agora, aceitou_termos_em: agora, termos_versao: TERMOS,
    senha_definida_em: agora, escritorio_ativo_id: ESC,
  }).eq("id", UID)).error);
}
// O gatilho usuarios->membros pode ter criado o membro com papel padrão (advogado)
// ao inserir usuarios.tipo='cliente'; o upsert força o papel cliente — que é a
// fonte da verdade do RBAC. (A migration 08 corrige o gatilho para novos casos.)
falha("membro cliente", (await admin.from("membros").upsert(
  { escritorio_id: ESC, usuario_id: UID, papel_id: papelCliente.id, status: "ativo" },
  { onConflict: "escritorio_id,usuario_id" },
)).error);
log(`conta ${EMAIL} (cliente no ${canario.nome})`);

// 4. Registro de cliente ligado ao login + caso.
let { data: cliente } = await admin.from("clientes").select("id").eq("escritorio_id", ESC).eq("usuario_id", UID).maybeSingle();
if (!cliente) {
  const r = await admin.from("clientes").insert({
    escritorio_id: ESC, nome: NOME, cpf: "52998224725", usuario_id: UID,
    telefone: "(11) 90000-0000", created_at: agora, updated_at: agora, tags: [],
  }).select("id").single();
  falha("clientes", r.error);
  cliente = r.data;
}
let { data: caso } = await admin.from("casos").select("id").eq("cliente_id", cliente.id).maybeSingle();
if (!caso) {
  const r = await admin.from("casos").insert({
    escritorio_id: ESC, cliente_id: cliente.id, tipo_beneficio: "Aposentadoria por idade",
    fase: "admin", status: "em_andamento", created_at: agora, updated_at: agora,
  }).select("id").single();
  falha("casos", r.error);
  caso = r.data;
}
const CASO = caso.id;

// 5. Linha do tempo: um andamento visível ao cliente e um interno (não aparece).
const { count: temAndamento } = await admin.from("andamentos").select("id", { count: "exact", head: true }).eq("caso_id", CASO);
if (!temAndamento) {
  falha("andamento visível", (await admin.from("andamentos").insert({
    caso_id: CASO, escritorio_id: ESC, origem: "interno", titulo: "Pedido protocolado no INSS",
    descricao: "Entramos com o seu pedido de aposentadoria. Agora é aguardar a análise.",
    visivel_parceiro: false, visivel_cliente: true, data_evento: agora, metadata: {},
  })).error);
  falha("andamento interno", (await admin.from("andamentos").insert({
    caso_id: CASO, escritorio_id: ESC, origem: "interno", titulo: "Estratégia interna definida",
    descricao: "Nota interna da equipe — não deve aparecer para o cliente.",
    visivel_parceiro: false, visivel_cliente: false, data_evento: agora, metadata: {},
  })).error);
}

// 6. Perícia futura (daqui a 10 dias).
const { count: temPericia } = await admin.from("agenda_eventos").select("id", { count: "exact", head: true }).eq("caso_id", CASO).eq("tipo", "pericia");
if (!temPericia) {
  const inicio = new Date(Date.now() + 10 * 86_400_000);
  const fim = new Date(inicio.getTime() + 3_600_000);
  falha("perícia", (await admin.from("agenda_eventos").insert({
    escritorio_id: ESC, caso_id: CASO, tipo: "pericia", titulo: "Perícia médica (INSS)",
    local: "Agência do INSS — Centro, São Paulo/SP", start_at: inicio.toISOString(), end_at: fim.toISOString(),
  })).error);
}

// 7. Documento compartilhado (visível e com download).
const { data: jaDoc } = await admin.from("documentos").select("id, storage_path").eq("caso_id", CASO).eq("nome_arquivo", "Comprovante de protocolo.pdf").maybeSingle();
const caminho = jaDoc?.storage_path ?? `${CASO}/portal-demo.txt`;
falha("upload", (await admin.storage.from("documentos").upload(
  caminho, new Blob(["Comprovante de protocolo (documento de demonstração do portal do cliente)."], { type: "text/plain" }),
  { upsert: true, contentType: "text/plain" },
)).error);
if (!jaDoc) {
  falha("documento", (await admin.from("documentos").insert({
    caso_id: CASO, escritorio_id: ESC, tipo: "procuracao", nome_arquivo: "Comprovante de protocolo.pdf",
    storage_path: caminho, visivel_parceiro: false, visivel_cliente: true, download_cliente: true,
  })).error);
}

console.log(`\nPronto. Entre em http://localhost:8080 com ${EMAIL} (senha: STAGING_SYNTH_PASSWORD) → cai no /portal.`);
