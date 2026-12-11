import { createFileRoute } from "@tanstack/react-router";
import { Selecao } from "@/components/ui/selecao";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  KeyRound,
  Loader2,
  MoreVertical,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  SlidersHorizontal,
} from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase";
import { lerContagem } from "@/lib/leitura";
import { dataBR } from "@/lib/fuso";
import { ClientOnly } from "@/components/client-only";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PermissoesSheet } from "@/components/equipe/permissoes-sheet";
import { status2faDoEscritorio, redefinir2fa } from "@/lib/mfa/admin";

export const Route = createFileRoute("/_authenticated/equipe")({
  component: EquipePage,
});

interface InternoRow {
  id: string;
  nome: string | null;
  email: string | null;
  ativo: boolean;
  eh_admin: boolean | null;
  onboarded_em: string | null;
  desligado_em: string | null;
  /** Papel no escritório ativo: admin, advogado, assistente, financeiro. */
  papel: string;
  papel_nome: string;
}

interface PapelInterno {
  chave: string;
  nome: string;
  descricao: string | null;
}

function EquipePage() {
  const { usuario, escritorio, pode, isAdmin } = useAuth();
  // Só admin (Naira/Mara) entra aqui. Os demais internos nem veem o item
  // na sidebar; se caírem pela URL, levam aviso + redirect.
  // A página é de quem GERENCIA A EQUIPE — a mesma permissão que as RPCs
  // exigem. Não se soma `isAdmin`: desde os ajustes por pessoa
  // (migration_rbac_20) um não-admin pode receber `equipe:gerenciar`, e a tela
  // tem de abrir para ele, senão o servidor deixa e a tela nega.
  const isInterno = pode("equipe:gerenciar");

  const [lista, setLista] = useState<Array<InternoRow>>([]);
  // Ajuste de permissões por pessoa (só admin; a RPC confere e audita).
  const [permissoesDe, setPermissoesDe] = useState<InternoRow | null>(null);
  const [carregando, setCarregando] = useState(true);
  // 2FA por pessoa (só admin vê/redefine). Mapa usuario_id -> tem fator.
  const [status2fa, setStatus2fa] = useState<Map<string, boolean>>(new Map());
  const [reset2faAlvo, setReset2faAlvo] = useState<InternoRow | null>(null);
  const [resetando2fa, setResetando2fa] = useState(false);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);

  const [papeis, setPapeis] = useState<Array<PapelInterno>>([]);
  const [papelConvite, setPapelConvite] = useState("advogado");

  // A equipe é o que está em `membros` do escritório ATIVO (RBAC multi-tenant):
  // papel e status moram no vínculo, não mais nas colunas de `usuarios`. A RLS
  // já entrega só os vínculos deste escritório.
  const carregar = useCallback(async () => {
    setCarregando(true);
    const [membrosResp, papeisResp] = await Promise.all([
      supabase
        .from("membros")
        .select(
          "status, desativado_em, papel:papeis!inner(chave, nome, tipo_acesso), usuario:usuarios!membros_usuario_id_fkey(id, nome, email, onboarded_em)",
        )
        .eq("papel.tipo_acesso", "interno"),
      supabase.from("papeis").select("chave, nome, descricao").eq("tipo_acesso", "interno").order("ordem"),
    ]);
    if (membrosResp.error) {
      // Falha de consulta não é "equipe vazia".
      console.error(membrosResp.error);
      toast.error("Não consegui carregar a equipe.");
    } else {
      type Linha = {
        status: string;
        desativado_em: string | null;
        papel: { chave: string; nome: string } | null;
        usuario: { id: string; nome: string | null; email: string | null; onboarded_em: string | null } | null;
      };
      const linhas = ((membrosResp.data ?? []) as unknown as Array<Linha>)
        .filter((m) => m.usuario)
        .map<InternoRow>((m) => ({
          id: m.usuario!.id,
          nome: m.usuario!.nome,
          email: m.usuario!.email,
          onboarded_em: m.usuario!.onboarded_em,
          ativo: m.status === "ativo",
          desligado_em: m.status === "desativado" ? (m.desativado_em ?? new Date(0).toISOString()) : null,
          eh_admin: m.papel?.chave === "admin",
          // `membros.papel_id` é NOT NULL: sem papel aqui significa join que
          // não veio, não pessoa sem papel. Chutar "advogado" mostrava um
          // papel que a pessoa pode não ter — melhor dizer que não se sabe.
          papel: m.papel?.chave ?? "",
          papel_nome: m.papel?.nome ?? "sem papel",
        }))
        .sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"));
      setLista(linhas);
    }
    if (!papeisResp.error) setPapeis((papeisResp.data ?? []) as Array<PapelInterno>);
    // Status de 2FA só para admin (a RPC recusa os demais). Não fatal.
    if (isAdmin) {
      try {
        setStatus2fa(await status2faDoEscritorio());
      } catch (e) {
        console.warn("status 2fa:", e);
      }
    }
    setCarregando(false);
  }, [isAdmin]);

  useEffect(() => {
    if (isInterno) carregar();
  }, [isInterno, carregar]);

  async function convidar() {
    const emailNorm = email.trim().toLowerCase();
    if (nome.trim().length < 3) {
      toast.error("Informe o nome completo");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailNorm)) {
      toast.error("E-mail inválido");
      return;
    }
    setEnviando(true);
    try {
      const redirectTo = typeof window !== "undefined"
        ? `${window.location.origin}/login`
        : undefined;
      const resp = await supabase.functions.invoke("convidar-usuario", {
        body: {
          nome: nome.trim(),
          email: emailNorm,
          tipo: "interno",
          papel: papelConvite,
          redirect_to: redirectTo,
        },
      });
      if (resp.error) throw resp.error;
      const r = (resp.data || {}) as { error?: string; ja_existia?: boolean };
      if (r.error) {
        toast.error(r.error);
        return;
      }
      const rv = r as { vinculado?: boolean };
      toast.success(
        rv.vinculado
          ? `${emailNorm} já tinha conta: foi adicionado(a) a este escritório.`
          : r.ja_existia
          ? "Esse e-mail já tem cadastro."
          : `Convite enviado para ${emailNorm}. Peça para verificar a caixa de entrada.`,
      );
      setNome("");
      setEmail("");
      carregar();
    } catch (err) {
      console.error(err);
      toast.error(
        (err as { message?: string }).message || "Erro ao convidar interno",
      );
    } finally {
      setEnviando(false);
    }
  }

  // ---- Admin: promover / remover ----
  const [mudandoAdmin, setMudandoAdmin] = useState<string | null>(null);
  async function definirAdmin(u: InternoRow, valor: boolean) {
    setMudandoAdmin(u.id);
    try {
      const { error } = await supabase.rpc("definir_admin", {
        p_usuario_id: u.id,
        p_valor: valor,
      });
      if (error) throw error;
      toast.success(
        valor
          ? `${u.nome ?? "Pessoa"} agora é administrador(a).`
          : `${u.nome ?? "Pessoa"} deixou de ser administrador(a).`,
      );
      carregar();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao alterar papel de admin");
    } finally {
      setMudandoAdmin(null);
    }
  }

  // ---- Papel (admin, advogado, assistente, financeiro) ----
  async function definirPapel(u: InternoRow, papel: PapelInterno) {
    setMudandoAdmin(u.id);
    try {
      const { error } = await supabase.rpc("definir_papel", { p_usuario_id: u.id, p_papel: papel.chave });
      if (error) throw error;
      toast.success(`${u.nome ?? "Pessoa"} agora é ${papel.nome.toLowerCase()}.`);
      carregar();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao alterar o papel");
    } finally {
      setMudandoAdmin(null);
    }
  }

  // ---- Desligar da equipe (com migração das tarefas abertas) ----
  const [desligarAlvo, setDesligarAlvo] = useState<InternoRow | null>(null);
  const [desligarAbertas, setDesligarAbertas] = useState<number | null>(null);
  const [desligarNovoResp, setDesligarNovoResp] = useState<string>("");
  const [desligando, setDesligando] = useState(false);

  async function abrirDesligar(u: InternoRow) {
    setDesligarAlvo(u);
    setDesligarAbertas(null);
    setDesligarNovoResp("");
    // `lerContagem` e não `count ?? 0`: falha na contagem virava "0 abertas", a
    // tela deixava de pedir quem assume, e só o banco recusava depois
    // (`Há N tarefa(s) aberta(s)`) — a tela mentia e o erro aparecia fora de
    // hora. Agora a falha aparece aqui, com nome (src/lib/leitura.ts).
    try {
      setDesligarAbertas(
        await lerContagem(
          supabase
            .from("tarefas")
            .select("id", { count: "exact", head: true })
            .eq("responsavel_id", u.id)
            .eq("status", "a_fazer"),
          "tarefas abertas da pessoa",
        ),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "não consegui contar as tarefas abertas");
      setDesligarAlvo(null);
    }
  }

  async function desligarConfirmado() {
    if (!desligarAlvo) return;
    if ((desligarAbertas ?? 0) > 0 && !desligarNovoResp) {
      toast.error("Escolha quem assume as tarefas abertas.");
      return;
    }
    setDesligando(true);
    try {
      const { data, error } = await supabase.rpc("desligar_interno", {
        p_usuario_id: desligarAlvo.id,
        p_novo_responsavel_id: desligarNovoResp || null,
      });
      if (error) throw error;
      const r = (data || {}) as { tarefas_movidas?: number; eventos_movidos?: number };
      const partes: string[] = [];
      if (r.tarefas_movidas) partes.push(`${r.tarefas_movidas} tarefa(s) transferida(s)`);
      if (r.eventos_movidos) partes.push(`${r.eventos_movidos} evento(s) de agenda`);
      toast.success(
        `${desligarAlvo.nome ?? "Pessoa"} desligada da equipe.` +
          (partes.length ? ` ${partes.join(" e ")}.` : ""),
      );
      setDesligarAlvo(null);
      carregar();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao desligar");
    } finally {
      setDesligando(false);
    }
  }

  // ---- Reativar ----
  const [reativando, setReativando] = useState<string | null>(null);
  async function reativar(u: InternoRow) {
    setReativando(u.id);
    try {
      const { error } = await supabase.rpc("reativar_interno", { p_usuario_id: u.id });
      if (error) throw error;
      toast.success(`${u.nome ?? "Pessoa"} reativada.`);
      carregar();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao reativar");
    } finally {
      setReativando(null);
    }
  }

  // ---- Redefinir 2FA (perdeu o aparelho) ----
  async function resetar2faConfirmado() {
    if (!reset2faAlvo) return;
    setResetando2fa(true);
    try {
      const n = await redefinir2fa(reset2faAlvo.id);
      toast.success(
        `Verificação em duas etapas de ${reset2faAlvo.nome ?? "pessoa"} redefinida` +
          (n ? ` (${n} fator(es) removido(s))` : "") + ".",
      );
      setReset2faAlvo(null);
      carregar();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao redefinir 2FA");
    } finally {
      setResetando2fa(false);
    }
  }

  const [mostrarDesligados, setMostrarDesligados] = useState(false);
  const ativos = lista.filter((u) => !u.desligado_em);
  const desligados = lista.filter((u) => !!u.desligado_em);
  // Quem pode assumir as tarefas: ativos da equipe, menos a pessoa desligada.
  const candidatos = ativos.filter((u) => u.id !== desligarAlvo?.id && u.ativo);

  if (!isInterno) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-center">
        <ShieldAlert className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Área restrita a administradores.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight flex items-center gap-2">
          <Users className="h-7 w-7 text-[var(--gold)]" />
          Equipe interna
        </h1>
        <p className="text-sm text-muted-foreground">
          Convide pessoas da equipe{escritorio ? ` de ${escritorio.escritorio_nome}` : ""}, defina o papel de
          cada uma e desligue quem saiu (as tarefas abertas passam pra outra pessoa).
        </p>
      </div>

      <ClientOnly
        fallback={
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Convidar novo interno</CardTitle>
            <CardDescription>
              Cria o acesso e envia um link de login por e-mail. O interno já
              entra com acesso total (sem onboarding de parceiro).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_12rem_auto] sm:items-end">
              <div>
                <Label className="text-xs">Nome completo</Label>
                <Input
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Nome da pessoa"
                />
              </div>
              <div>
                <Label className="text-xs">E-mail</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@escritorio.com.br"
                />
              </div>
              <div>
                <Label className="text-xs">Papel</Label>
                <Selecao
  value={papelConvite}
  aria-label="Papel do convidado"
  onChange={setPapelConvite}
  opcoes={[
    ...papeis.map((p) => ({ value: p.chave, label: p.nome })),
  ]}
/>
              </div>
              <Button onClick={convidar} disabled={enviando}>
                {enviando
                  ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  : <UserPlus className="h-4 w-4 mr-2" />}
                Convidar
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Usuários internos ({ativos.length})
            </CardTitle>
            <CardDescription>
              Pessoas com acesso interno a este escritório. Administrador vê
              Equipe, Auditoria e as integrações e webhooks das Configurações.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {carregando
              ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              )
              : ativos.length === 0
              ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Nenhum usuário interno.
                </p>
              )
              : (
                <ul className="divide-y">
                  {ativos.map((u) => {
                    const souEu = u.id === usuario?.id;
                    return (
                      <li
                        key={u.id}
                        className="flex items-center justify-between gap-2 py-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {u.nome || "(sem nome)"}
                            {souEu && (
                              <span className="text-xs text-muted-foreground">
                                {" "}(você)
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {u.email}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {u.eh_admin && (
                            <Badge className="text-xs bg-gold-soft/60 text-foreground hover:bg-gold-soft/60 border border-gold/40">
                              <ShieldCheck className="h-3 w-3 mr-1" />
                              admin
                            </Badge>
                          )}
                          {/* Todo papel aparece, inclusive advogado. Até 28/09 a
                              etiqueta escondia "advogado" — herança de quando
                              interno ERA advogado por padrão e a etiqueta
                              marcava a exceção. Com o RBAC, advogado é um papel
                              entre quatro, e esconder a etiqueta fazia
                              "é advogado" parecer "está sem papel". Admin já
                              tem a etiqueta dourada acima; não repete. */}
                          {!u.eh_admin && (
                            <Badge variant="outline" className="text-xs">
                              {u.papel_nome.toLowerCase()}
                            </Badge>
                          )}
                          {!u.onboarded_em && (
                            <Badge variant="outline" className="text-xs">
                              convite pendente
                            </Badge>
                          )}
                          <Badge
                            variant={u.ativo ? "secondary" : "outline"}
                            className="text-xs"
                          >
                            {u.ativo ? "ativo" : "inativo"}
                          </Badge>
                          {isAdmin && (
                            status2fa.get(u.id) ? (
                              <Badge variant="outline" className="text-xs border-emerald-300 text-emerald-700">
                                <ShieldCheck className="h-3 w-3 mr-1" />
                                2FA
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs border-amber-300 text-amber-700">
                                sem 2FA
                              </Badge>
                            )
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                aria-label={`Ações de ${u.nome ?? "usuário"}`}
                                disabled={mudandoAdmin === u.id}
                              >
                                {mudandoAdmin === u.id
                                  ? <Loader2 className="h-4 w-4 animate-spin" />
                                  : <MoreVertical className="h-4 w-4" />}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => setPermissoesDe(u)}
                                disabled={souEu}
                              >
                                <SlidersHorizontal className="h-4 w-4" />
                                Permissões
                                {souEu && (
                                  <span className="text-xs text-muted-foreground ml-1">
                                    (não de si)
                                  </span>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {u.eh_admin ? (
                                <DropdownMenuItem
                                  disabled={souEu}
                                  onSelect={() => definirAdmin(u, false)}
                                >
                                  <Shield className="h-4 w-4" />
                                  Remover admin
                                  {souEu && (
                                    <span className="text-xs text-muted-foreground ml-1">
                                      (não de si)
                                    </span>
                                  )}
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onSelect={() => definirAdmin(u, true)}>
                                  <ShieldCheck className="h-4 w-4" />
                                  Tornar admin
                                </DropdownMenuItem>
                              )}
                              {papeis
                                .filter((p) => p.chave !== "admin" && p.chave !== u.papel)
                                .map((p) => (
                                  <DropdownMenuItem
                                    key={p.chave}
                                    disabled={souEu}
                                    onSelect={() => definirPapel(u, p)}
                                    title={p.descricao ?? undefined}
                                  >
                                    <UserCog className="h-4 w-4" />
                                    Tornar {p.nome.toLowerCase()}
                                  </DropdownMenuItem>
                                ))}
                              {isAdmin && (
                                <DropdownMenuItem onSelect={() => setReset2faAlvo(u)}>
                                  <KeyRound className="h-4 w-4" />
                                  Redefinir 2FA
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                disabled={souEu}
                                className="text-destructive focus:text-destructive"
                                onSelect={() => abrirDesligar(u)}
                              >
                                <UserMinus className="h-4 w-4" />
                                Desligar da equipe
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

            {/* Desligados: ficam no histórico (nome nas tarefas/comentários),
                sem acesso. Dá pra reativar. */}
            {desligados.length > 0 && (
              <div className="mt-4 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setMostrarDesligados((v) => !v)}
                  className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
                >
                  {mostrarDesligados
                    ? <ChevronDown className="h-3.5 w-3.5" />
                    : <ChevronRight className="h-3.5 w-3.5" />}
                  Desligados
                  <Badge variant="outline" className="font-normal">{desligados.length}</Badge>
                </button>
                {mostrarDesligados && (
                  <ul className="divide-y mt-2">
                    {desligados.map((u) => (
                      <li key={u.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <p className="text-sm truncate text-muted-foreground">
                            {u.nome || "(sem nome)"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {u.email} · desligado(a) em{" "}
                            {dataBR(u.desligado_em!)}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => reativar(u)}
                          disabled={reativando === u.id}
                        >
                          {reativando === u.id
                            ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                            : <RotateCcw className="h-3.5 w-3.5 mr-1" />}
                          Reativar
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Dialog: desligar da equipe */}
        <AlertDialog
          open={desligarAlvo !== null}
          onOpenChange={(o) => {
            if (!desligando && !o) setDesligarAlvo(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Desligar {desligarAlvo?.nome ?? "esta pessoa"} da equipe?
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    A pessoa perde o acesso na hora (login bloqueado). A conta{" "}
                    <strong>não é apagada</strong>: o nome continua no histórico de
                    tarefas concluídas, comentários e andamentos. Dá pra reativar depois.
                  </p>
                  {desligarAbertas === null ? (
                    <p className="flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Contando tarefas abertas…
                    </p>
                  ) : desligarAbertas === 0 ? (
                    <p>Ela não tem tarefas abertas. Nada a transferir.</p>
                  ) : (
                    <div className="space-y-1.5">
                      <p>
                        Ela tem <strong>{desligarAbertas}</strong> tarefa(s) aberta(s) (a
                        fazer). Escolha quem assume:
                      </p>
                      <Selecao
  value={desligarNovoResp}
  aria-label="Quem assume as tarefas"
  onChange={setDesligarNovoResp}
  opcoes={[
    ...candidatos.map((c) => ({ value: c.id, label: c.nome || c.email || c.id })),
  ]}
  placeholder="Quem assume as tarefas"
/>
                      <p className="text-xs">
                        Tarefas já concluídas/canceladas e eventos de agenda passados ficam
                        no nome dela. Eventos futuros também vão pra pessoa escolhida.
                      </p>
                    </div>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={desligando}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  desligarConfirmado();
                }}
                disabled={
                  desligando ||
                  desligarAbertas === null ||
                  (desligarAbertas > 0 && !desligarNovoResp)
                }
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {desligando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Desligar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Dialog: redefinir 2FA (quando a pessoa perdeu o aparelho) */}
        <AlertDialog
          open={reset2faAlvo !== null}
          onOpenChange={(o) => {
            if (!resetando2fa && !o) setReset2faAlvo(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Redefinir a verificação em duas etapas de {reset2faAlvo?.nome ?? "esta pessoa"}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Os fatores atuais são apagados. No próximo login a pessoa cadastra um autenticador novo.
                Use quando ela perdeu o aparelho. A ação fica registrada na auditoria.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={resetando2fa}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  resetar2faConfirmado();
                }}
                disabled={resetando2fa}
              >
                {resetando2fa && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Redefinir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Ajuste de permissões por pessoa: a lista vem do banco e cada
            mudança passa pela RPC, que confere as travas e audita. */}
        <PermissoesSheet
          pessoa={
            permissoesDe
              ? {
                  id: permissoesDe.id,
                  nome: permissoesDe.nome,
                  email: permissoesDe.email,
                  papel_nome: permissoesDe.papel_nome,
                }
              : null
          }
          onFechar={() => setPermissoesDe(null)}
          onMudou={carregar}
        />
      </ClientOnly>
    </div>
  );
}
