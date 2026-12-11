import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  Loader2,
  UserPlus,
  Mail,
  ShieldAlert,
  Pencil,
  Trash2,
  MessageCircle,
  FileSignature,
  Download,
  Send,
  Clock,
  UserX,
  UserCheck,
  HardDrive,
  Eye,
  KeyRound,
} from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { useVerComoParceiro } from "@/hooks/use-ver-como-parceiro";
import { supabase } from "@/lib/supabase";
import { status2faDoEscritorio, redefinir2fa } from "@/lib/mfa/admin";
import { formatarBR } from "@/lib/fuso";
import { formatarTelefone, telefoneCompleto } from "@/lib/telefone";
import { TelefoneComPais } from "@/components/telefone-com-pais";
import { ClientOnly } from "@/components/client-only";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ResumoParceiros } from "@/components/parceiros/resumo-parceiros";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { mensagemDeErroEdge } from "@/lib/edge-function-error";
import { parceiroSemAceite } from "@/lib/legal/termos";
import { buscarPaginado } from "@/lib/supabase-paginado";
import { nomeDoEscritorio } from "@/lib/marca-escritorio";

export const Route = createFileRoute("/_authenticated/parceiros")({
  // Aba ativa na URL (?tab=convites|armazenamento|resumo) pra deep-link e
  // voltar/avancar — mesmo padrao do ?caso= em /conversas.
  validateSearch: (s: Record<string, unknown>): { tab?: string } => ({
    tab: typeof s.tab === "string" ? s.tab : undefined,
  }),
  component: ParceirosPage,
});

interface ParceiroRow {
  id: string;
  nome: string | null;
  email: string | null;
  oab: string | null;
  telefone: string | null;
  percentual_parceiro: number | null;
  ativo: boolean;
  // Desligado pela UI (RPC desligar_parceiro): conta bloqueada, historico
  // preservado. NULL = em atividade.
  desligado_em: string | null;
  created_at: string | null;
  onboarded_em: string | null;
  // Versão dos termos que aceitou (#249): sem a vigente, não recebe e-mail com
  // dado de cliente — só o aviso "assine os termos".
  termos_versao: string | null;
  // Modo de acesso. Quase sempre 'parceiro', mas alguem da equipe pode tambem
  // ser parceiro comercial (eh_parceiro=true com tipo='interno') — essa pessoa
  // aparece aqui pro repasse, mas nao se gerencia como parceiro (sem convite,
  // sem exclusao: a conta dela e da equipe).
  tipo: string;
}

function ehDaEquipe(p: ParceiroRow): boolean {
  return p.tipo === "interno";
}

// Selo do #249: parceiro sem aceite dos termos vigentes. A regra é a mesma das
// functions de e-mail e WhatsApp (`parceiroSemAceite`, @shared/termos).
function SeloSemAceite() {
  return (
    <Badge
      variant="outline"
      className="text-[10px] font-normal border-amber-500/50 text-amber-700 bg-amber-50"
      title="Enquanto não assinar os termos vigentes, recebe só um aviso por dia, sem dado de cliente."
    >
      sem aceite — não recebe os e-mails dos casos
    </Badge>
  );
}

interface AceiteRow {
  id: string;
  versao: string;
  documentos: Array<{ id: string; titulo: string; hash: string }> | null;
  dados_preenchidos: Record<string, string> | null;
  nome_assinatura: string;
  ip: string | null;
  user_agent: string | null;
  assinado_em: string;
}

function fmtDataHora(iso: string | null): string {
  if (!iso) return "—";
  try {
    return formatarBR(iso, { dateStyle: "short", timeStyle: "medium" });
  } catch {
    return iso;
  }
}

// Gera e baixa um comprovante de aceite (HTML autocontido, imprimível em PDF).
function baixarComprovante(a: AceiteRow, parceiroNome: string, escritorioNome: string) {
  const esc = (s: string) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const dados = a.dados_preenchidos || {};
  const docsRows = (a.documentos || [])
    .map(
      (d) =>
        `<tr><td>${esc(d.titulo)}</td><td style="font-family:monospace;font-size:11px;word-break:break-all">${esc(
          d.hash,
        )}</td></tr>`,
    )
    .join("");
  const dadosRows = Object.entries(dados)
    .map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`)
    .join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Comprovante de Aceite — ${esc(parceiroNome)}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;color:#222;max-width:720px;margin:32px auto;padding:0 16px;line-height:1.5}
h1{font-size:20px;border-bottom:3px solid #b8862e;padding-bottom:8px}
table{border-collapse:collapse;width:100%;margin:10px 0}td{border:1px solid #ddd;padding:6px 8px;font-size:13px;vertical-align:top}
.muted{color:#777;font-size:12px}</style></head><body>
<h1>Comprovante de Aceite Eletrônico</h1>
<p class="muted">${esc(escritorioNome)} · Plataforma Legal Connect</p>
<table>
<tr><td><b>Parceiro</b></td><td>${esc(parceiroNome)}</td></tr>
<tr><td><b>Assinatura (nome digitado)</b></td><td>${esc(a.nome_assinatura)}</td></tr>
<tr><td><b>Data/hora</b></td><td>${esc(fmtDataHora(a.assinado_em))}</td></tr>
<tr><td><b>Versão dos termos</b></td><td>${esc(a.versao)}</td></tr>
<tr><td><b>Endereço IP</b></td><td>${esc(a.ip || "—")}</td></tr>
<tr><td><b>Navegador</b></td><td class="muted">${esc(a.user_agent || "—")}</td></tr>
</table>
<h3>Dados informados</h3><table>${dadosRows || "<tr><td>—</td></tr>"}</table>
<h3>Documentos aceitos (hash SHA-256)</h3><table><tr><td><b>Documento</b></td><td><b>Hash</b></td></tr>${docsRows || "<tr><td>—</td></tr>"}</table>
<p class="muted">O hash identifica de forma única o texto exato de cada documento aceito, cuja versão está arquivada no repositório da plataforma.</p>
</body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `comprovante-aceite-${parceiroNome.replace(/\s+/g, "_")}-${a.versao}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const schema = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo").max(150),
  email: z.string().trim().email("E-mail inválido").max(150),
  oab: z.string().trim().min(3, "Informe o número da OAB").max(30),
  telefone: z.string().trim().refine(telefoneCompleto, "Telefone incompleto"),
  percentual: z.coerce.number().min(0, "0 a 100").max(100, "0 a 100"),
  observacoes: z.string().max(1000).optional().or(z.literal("")),
});

type FormValues = z.infer<typeof schema>;

// Formata bytes pra leitura humana (base 1024, como o dashboard do Supabase).
function formatarBytes(n: number): string {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + " GB";
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(0) + " kB";
  return n + " B";
}

interface UsoStorageRow {
  parceiro_id: string | null;
  nome: string | null;
  arquivos: number;
  bytes: number;
}

function ParceirosPage() {
  const { usuario, isAdmin, pode, escritorio } = useAuth();
  const navigate = useNavigate();
  const { entrarVerComo } = useVerComoParceiro();
  // "Ver como parceiro" (só admin, leitura): entra no modo e vai pro kanban.
  function verComoParceiro(p: ParceiroRow) {
    entrarVerComo({ parceiroId: p.id, parceiroNome: p.nome ?? "Parceiro" });
    navigate({ to: "/tarefas" });
  }
  const [parceiros, setParceiros] = useState<ParceiroRow[]>([]);
  const [loading, setLoading] = useState(true);

  // ---- Abas ----
  // A aba vem da URL; valor desconhecido cai em "ativos" (a lista principal).
  const search = Route.useSearch();
  const tab = search.tab === "convites" || search.tab === "armazenamento" || search.tab === "resumo" ? search.tab : "ativos";
  function irParaAba(v: string) {
    navigate({
      to: "/parceiros",
      search: v === "ativos" ? {} : { tab: v },
      replace: true,
    });
  }

  // Dialog do convite: acao rara saiu do topo da pagina (era um form
  // permanentemente aberto de ~130 linhas).
  const [convidarAberto, setConvidarAberto] = useState(false);

  // ---- Uso de armazenamento por parceiro ----
  // Degrau 1 (so medir e mostrar — ver migration_uso_storage_parceiro.sql).
  // null = carregando; erro fica separado pra NAO virar "0 MB" silencioso.
  // Carrega SO quando a aba abre (lazy) — a RPC varre storage.objects.
  const [usoStorage, setUsoStorage] = useState<UsoStorageRow[] | null>(null);
  const [usoStorageErro, setUsoStorageErro] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== "armazenamento" || usoStorage !== null || usoStorageErro !== null) return;
    let vivo = true;
    supabase.rpc("uso_storage_parceiro").then(({ data, error }) => {
      if (!vivo) return;
      if (error) {
        setUsoStorageErro(error.message);
        return;
      }
      setUsoStorage((data as UsoStorageRow[]) ?? []);
    });
    return () => {
      vivo = false;
    };
  }, [tab, usoStorage, usoStorageErro]);
  const [submitting, setSubmitting] = useState(false);
  const [reenviandoId, setReenviandoId] = useState<string | null>(null);

  // ---- Editar parceiro ----
  // Usado pra trocar email de teste (naira+nome@gmail.com) pelo email real
  // do parceiro, ou corrigir nome/oab/telefone. Backend cuida de auth.users
  // + envia novo magic link se email mudou.
  const [editAberto, setEditAberto] = useState(false);
  const [editAlvo, setEditAlvo] = useState<ParceiroRow | null>(null);
  // 2FA por parceiro (só admin vê/redefine), dentro do diálogo de edição.
  const [status2fa, setStatus2fa] = useState<Map<string, boolean>>(new Map());
  const [confirmarReset2fa, setConfirmarReset2fa] = useState(false);
  const [resetando2fa, setResetando2fa] = useState(false);
  const [editNome, setEditNome] = useState("");
  const [editEmail, setEditEmail] = useState("");
  // E-mails em cópia, digitados separados por vírgula. O principal é o login.
  const [editEmailsCopia, setEditEmailsCopia] = useState("");
  const [editOab, setEditOab] = useState("");
  const [editTelefone, setEditTelefone] = useState("");
  const [editPercentual, setEditPercentual] = useState("30");
  const [editSalvando, setEditSalvando] = useState(false);
  const [editEnviarLink, setEditEnviarLink] = useState(false);

  // ---- Excluir parceiro ----
  // Cancelar convite = apagar o parceiro. Só para quem não tem caso nem
  // histórico; o servidor (excluir-parceiro) recusa os outros com 409 e a tela
  // oferece Desligar no lugar (#202).
  const [excluirAlvo, setExcluirAlvo] = useState<ParceiroRow | null>(null);
  // Quantos casos cada convidado já tem. null = não deu para contar: a
  // lixeira some (na dúvida, não oferecer apagar).
  const [casosPorParceiro, setCasosPorParceiro] = useState<Map<string, number> | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  // ---- Desligar / reativar parceiro (soft delete, issue #202) ----
  // E o caminho normal pra parceiro que saiu: bloqueia o login e derruba as
  // sessoes, mas casos, comentarios, documentos e repasses ficam no nome
  // dele. Reversivel. A exclusao fisica (acima) fica so pra convite pendente.
  const [desligarAlvo, setDesligarAlvo] = useState<ParceiroRow | null>(null);
  const [desligando, setDesligando] = useState(false);
  const [reativando, setReativando] = useState<string | null>(null);

  async function desligarConfirmado() {
    if (!desligarAlvo) return;
    setDesligando(true);
    try {
      const { data, error } = await supabase.rpc("desligar_parceiro", {
        p_usuario_id: desligarAlvo.id,
      });
      if (error) throw error;
      const r = (data || {}) as { casos_preservados?: number };
      toast.success(
        `${desligarAlvo.nome ?? "Parceiro"} desligado.` +
          (r.casos_preservados
            ? ` ${r.casos_preservados} caso(s) continuam no nome dele, só pra consulta da equipe.`
            : ""),
      );
      setDesligarAlvo(null);
      await loadParceiros();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao desligar parceiro");
    } finally {
      setDesligando(false);
    }
  }

  async function reativarParceiro(p: ParceiroRow) {
    setReativando(p.id);
    try {
      const { error } = await supabase.rpc("reativar_parceiro", { p_usuario_id: p.id });
      if (error) throw error;
      toast.success(`${p.nome ?? "Parceiro"} reativado.`);
      await loadParceiros();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao reativar parceiro");
    } finally {
      setReativando(null);
    }
  }

  // ---- Ativar WhatsApp (onboarding por código) ----
  // Gera um código (RPC whatsapp_gerar_codigo_ativacao) que é enviado ao
  // WhatsApp do parceiro; ele responde o código pra vincular o LID. O código
  // tambem volta aqui pra mostrar ao interno (suporte).
  const [ativarAlvo, setAtivarAlvo] = useState<ParceiroRow | null>(null);
  const [ativando, setAtivando] = useState(false);
  const [codigoGerado, setCodigoGerado] = useState<string | null>(null);
  const [codigoParceiro, setCodigoParceiro] = useState("");

  // Aceite de termos (interno consulta/baixa o comprovante).
  const [aceiteAlvo, setAceiteAlvo] = useState<ParceiroRow | null>(null);
  const [aceites, setAceites] = useState<Array<AceiteRow>>([]);
  const [carregandoAceites, setCarregandoAceites] = useState(false);

  useEffect(() => {
    if (!aceiteAlvo) return;
    setCarregandoAceites(true);
    setAceites([]);
    (async () => {
      const { data, error } = await supabase
        .from("aceites_termos")
        .select(
          "id, versao, documentos, dados_preenchidos, nome_assinatura, ip, user_agent, assinado_em",
        )
        .eq("usuario_id", aceiteAlvo.id)
        .order("assinado_em", { ascending: false });
      if (!error) setAceites((data || []) as Array<AceiteRow>);
      setCarregandoAceites(false);
    })();
  }, [aceiteAlvo]);

  const isInterno = usuario?.tipo === "interno";

  useEffect(() => {
    if (usuario && (!isInterno || !pode("parceiros:gerenciar"))) {
      toast.error("Acesso restrito a quem gerencia parceiros.");
      navigate({ to: "/casos" });
    }
  }, [usuario, isInterno, pode, navigate]);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: "",
      email: "",
      oab: "",
      telefone: "",
      percentual: 30,
      observacoes: "",
    },
  });

  function abrirEditar(p: ParceiroRow) {
    setEditAlvo(p);
    setEditNome(p.nome ?? "");
    setEditEmail(p.email ?? "");
    setEditEmailsCopia(((p as { emails_copia?: string[] }).emails_copia ?? []).join(", "));
    setEditOab(p.oab ?? "");
    setEditTelefone(p.telefone ?? "");
    setEditPercentual(String(p.percentual_parceiro ?? 30));
    setEditEnviarLink(false);
    setConfirmarReset2fa(false);
    if (isAdmin) {
      status2faDoEscritorio().then(setStatus2fa).catch((e) => console.warn("status 2fa:", e));
    }
    setEditAberto(true);
  }

  // ---- Redefinir 2FA do parceiro (perdeu o aparelho) ----
  async function resetar2faParceiro() {
    if (!editAlvo) return;
    setResetando2fa(true);
    try {
      const n = await redefinir2fa(editAlvo.id);
      toast.success(
        `Verificação em duas etapas de ${editAlvo.nome ?? "parceiro"} redefinida` +
          (n ? ` (${n} fator(es) removido(s))` : "") + ".",
      );
      setConfirmarReset2fa(false);
      if (isAdmin) setStatus2fa(await status2faDoEscritorio());
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao redefinir 2FA");
    } finally {
      setResetando2fa(false);
    }
  }

  async function salvarEdit() {
    if (!editAlvo) return;
    if (!editNome.trim()) {
      toast.error("Nome obrigatório");
      return;
    }
    if (!editEmail.trim()) {
      toast.error("Email obrigatório");
      return;
    }
    setEditSalvando(true);
    try {
      const emailMudou = editEmail.trim().toLowerCase() !== (editAlvo.email ?? "").toLowerCase();
      const resp = await supabase.functions.invoke("update-parceiro", {
        body: {
          usuario_id: editAlvo.id,
          nome: editNome.trim(),
          email: editEmail.trim().toLowerCase(),
          oab: editOab.trim(),
          telefone: editTelefone.trim(),
          percentual: Number(editPercentual) || 30,
          emails_copia: editEmailsCopia
            .split(/[,;\n]/)
            .map((e) => e.trim().toLowerCase())
            .filter((e) => e.length > 0),
          // envia magic link se o email mudou OU se a Naira marcou o checkbox
          enviar_link: emailMudou || editEnviarLink,
          redirect_to:
            typeof window !== "undefined" ? `${window.location.origin}/login` : undefined,
        },
      });
      if (resp.error) throw resp.error;
      const data = resp.data as { link_enviado?: boolean; warning?: string } | null;
      if (emailMudou || editEnviarLink) {
        if (data?.link_enviado) {
          toast.success(
            `Parceiro atualizado. Magic link enviado pro ${emailMudou ? "novo email" : "email do parceiro"}.`,
          );
        } else {
          toast.warning(
            `Parceiro atualizado, mas o magic link não foi enviado: ${data?.warning ?? "erro desconhecido"}`,
          );
        }
      } else {
        toast.success("Parceiro atualizado.");
      }
      setEditAberto(false);
      setEditAlvo(null);
      await loadParceiros();
    } catch (err) {
      console.error(err);
      toast.error(await mensagemDeErroEdge(err, "Erro ao atualizar parceiro"));
    } finally {
      setEditSalvando(false);
    }
  }

  async function excluirParceiroConfirmado() {
    if (!excluirAlvo) return;
    setExcluindo(true);
    try {
      const resp = await supabase.functions.invoke("excluir-parceiro", {
        body: { usuario_id: excluirAlvo.id, confirmar: true },
      });
      if (resp.error) throw resp.error;
      const data = resp.data as {
        excluido?: boolean;
        auth_excluido?: boolean;
        warning?: string;
      } | null;
      if (data?.warning) {
        toast.warning(data.warning);
      } else {
        toast.success("Parceiro " + (excluirAlvo.nome ?? "") + " excluído.");
      }
      setExcluirAlvo(null);
      await loadParceiros();
    } catch (err) {
      console.error(err);
      toast.error(await mensagemDeErroEdge(err, "Erro ao excluir parceiro"));
    } finally {
      setExcluindo(false);
    }
  }

  async function ativarWhatsappConfirmado() {
    if (!ativarAlvo) return;
    setAtivando(true);
    try {
      const { data, error } = await supabase.rpc("whatsapp_gerar_codigo_ativacao", {
        p_parceiro_id: ativarAlvo.id,
      });
      if (error) throw error;
      const codigo = typeof data === "string" ? data : String(data ?? "");
      if (!codigo) throw new Error("Código não retornado.");
      setCodigoParceiro(ativarAlvo.nome ?? "parceiro");
      setCodigoGerado(codigo);
      setAtivarAlvo(null);
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao gerar código de ativação");
    } finally {
      setAtivando(false);
    }
  }

  async function loadParceiros() {
    setLoading(true);
    const { data, error } = await supabase
      .from("usuarios_escritorio")
      .select(
        "id, nome, email, emails_copia, oab, telefone, percentual_parceiro, ativo, desligado_em, created_at, onboarded_em, termos_versao, tipo",
      )
      .eq("eh_parceiro", true)
      .order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      toast.error("Falha ao carregar parceiros.");
    } else {
      const lista = (data as ParceiroRow[]) ?? [];
      setParceiros(lista);
      // Casos dos convites pendentes (a lixeira só vale para quem não tem).
      const convites = lista.filter((p) => !p.onboarded_em).map((p) => p.id);
      try {
        const linhas = convites.length
          ? await buscarPaginado<{ parceiro_id: string }>((ini, fim) =>
              supabase.from("casos").select("parceiro_id").in("parceiro_id", convites).order("id").range(ini, fim),
            )
          : [];
        const mapa = new Map<string, number>();
        for (const l of linhas) mapa.set(l.parceiro_id, (mapa.get(l.parceiro_id) ?? 0) + 1);
        setCasosPorParceiro(mapa);
      } catch (e) {
        console.error(e);
        setCasosPorParceiro(null);
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    if (isInterno) loadParceiros();
  }, [isInterno]);

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/login` : undefined;

      const resp = await supabase.functions.invoke("convidar-usuario", {
        body: {
          nome: values.nome.trim(),
          email: values.email.trim().toLowerCase(),
          tipo: "parceiro",
          oab: values.oab.trim(),
          telefone: values.telefone.trim(),
          percentual_parceiro: values.percentual,
          observacoes: values.observacoes?.trim() || null,
          redirect_to: redirectTo,
        },
      });

      if (resp.error) throw resp.error;
      const data = resp.data as { ok?: boolean; ja_existia?: boolean; error?: string };
      if (data?.error) throw new Error(data.error);

      if (data?.ja_existia) {
        toast.success(
          `Parceiro ${values.email} já existia. Use "Reenviar convite" se precisar de novo link.`,
        );
      } else {
        toast.success(
          `Convite enviado para ${values.email}. O parceiro vai receber um link de acesso por e-mail.`,
        );
      }
      form.reset();
      setConvidarAberto(false);
      await loadParceiros();
    } catch (err) {
      console.error(err);
      const msg =
        (err as { message?: string })?.message ??
        "Não foi possível enviar o convite. Verifique o e-mail e tente novamente.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function reenviarConvite(p: ParceiroRow) {
    if (!p.email || !p.nome) {
      toast.error("Parceiro sem nome ou e-mail — edite antes de reenviar.");
      return;
    }
    setReenviandoId(p.id);
    try {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/login` : undefined;
      const resp = await supabase.functions.invoke("convidar-usuario", {
        body: {
          nome: p.nome,
          email: p.email,
          tipo: "parceiro",
          oab: p.oab ?? "",
          telefone: p.telefone ?? "",
          percentual_parceiro: p.percentual_parceiro,
          redirect_to: redirectTo,
          reenviar_link: true,
        },
      });
      if (resp.error) throw resp.error;
      const data = resp.data as {
        error?: string;
        ja_existia?: boolean;
        link_enviado?: boolean;
        warning?: string;
      };
      if (data?.error) throw new Error(data.error);
      if (data?.ja_existia && !data?.link_enviado) {
        throw new Error(data?.warning || "Não foi possível reenviar o link.");
      }
      toast.success(`Novo link de acesso enviado para ${p.email}.`);
      await loadParceiros();
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? "Falha ao reenviar convite.";
      toast.error(msg);
    } finally {
      setReenviandoId(null);
    }
  }

  if (!isInterno) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-2 text-muted-foreground">
        <ShieldAlert className="h-8 w-8" />
        <p className="text-sm">Acesso restrito à equipe interna.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Parceiros</h1>
          <p className="text-sm text-muted-foreground">
            Advogados captadores que indicam casos ao escritório.
          </p>
        </div>
        <Button onClick={() => setConvidarAberto(true)}>
          <UserPlus className="h-4 w-4 mr-2" />
          Convidar parceiro
        </Button>
      </div>

      <ClientOnly
        fallback={
          <div className="flex h-96 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        }
      >
        {/* Convite em dialog: quem convida clica no botao do cabecalho */}
        <Dialog open={convidarAberto} onOpenChange={setConvidarAberto}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="h-4 w-4" />
                Convidar novo parceiro
              </DialogTitle>
              <DialogDescription>
                O parceiro receberá um e-mail com link para definir a senha e acessar o sistema.
              </DialogDescription>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="nome"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Nome completo *</FormLabel>
                      <FormControl>
                        <Input placeholder="Nome do advogado parceiro" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>E-mail *</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="parceiro@exemplo.com"
                          autoComplete="off"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="oab"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>OAB *</FormLabel>
                      <FormControl>
                        <Input placeholder="OAB/SP 000000" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="telefone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Telefone *</FormLabel>
                      <FormControl>
                        <TelefoneComPais value={field.value} onChange={field.onChange} onBlur={field.onBlur} somenteBrasil />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="percentual"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>% de repasse ao parceiro *</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={1}
                          placeholder="30"
                          value={field.value}
                          onChange={(e) => field.onChange(e.target.value)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="observacoes"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Observações sobre o parceiro</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={3}
                          placeholder="Especialidade, área de atuação, observações internas..."
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={submitting}>
                    {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    <Mail className="h-4 w-4 mr-2" />
                    Enviar convite
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>

        <Tabs value={tab} onValueChange={irParaAba}>
          {/* Tabs numa linha unica com scroll horizontal em telas estreitas
              (mesmo padrao de casos.$id). */}
          <TabsList className="w-full flex justify-start overflow-x-auto">
            <TabsTrigger value="ativos" className="flex items-center gap-1.5 shrink-0">
              <UserCheck className="h-4 w-4" />
              <span>Ativos</span>
              <Badge variant="secondary" className="px-1.5 text-[10px]">
                {parceiros.filter((p) => p.onboarded_em).length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="convites" className="flex items-center gap-1.5 shrink-0">
              <Clock className="h-4 w-4" />
              <span>Convites</span>
              {parceiros.filter((p) => !p.onboarded_em).length > 0 && (
                <Badge
                  variant="outline"
                  className="px-1.5 text-[10px] border-amber-500/50 text-amber-700 bg-amber-50"
                >
                  {parceiros.filter((p) => !p.onboarded_em).length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="armazenamento" className="flex items-center gap-1.5 shrink-0">
              <HardDrive className="h-4 w-4" />
              <span>Armazenamento</span>
            </TabsTrigger>
            <TabsTrigger value="resumo" className="flex items-center gap-1.5 shrink-0">
              <Mail className="h-4 w-4" />
              <span>Resumo semanal</span>
            </TabsTrigger>
          </TabsList>

          {/* Parceiros aguardando aceite (sem onboarded_em) */}
          <TabsContent value="convites">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-4 w-4 text-amber-600" />
                  Aguardando aceite do convite
                </CardTitle>
                <CardDescription>
                  Convite enviado por e-mail. O parceiro ainda não acessou pela primeira vez nem
                  aceitou os termos. Você pode reenviar o link ou ajustar os dados.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="flex h-24 items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : parceiros.filter((p) => !p.onboarded_em).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    Nenhum convite pendente.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {parceiros
                      .filter((p) => !p.onboarded_em)
                      .map((p) => (
                        <li
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium">
                              {p.nome ?? "(sem nome)"}
                              <Badge
                                variant="outline"
                                className="ml-2 text-[10px] font-normal border-amber-500/50 text-amber-700 bg-amber-50"
                              >
                                convite pendente
                              </Badge>
                            </p>
                            <div className="mt-1">
                              <SeloSemAceite />
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {p.email ?? "(sem e-mail)"}
                              {p.oab && <> · OAB {p.oab}</>}
                              {p.percentual_parceiro != null && <> · {p.percentual_parceiro}%</>}
                              {(casosPorParceiro?.get(p.id) ?? 0) > 0 && (
                                <> · {casosPorParceiro?.get(p.id)} caso(s)</>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => reenviarConvite(p)}
                              disabled={reenviandoId === p.id}
                            >
                              {reenviandoId === p.id ? (
                                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5 mr-1" />
                              )}
                              Reenviar
                            </Button>
                            {/* `update-parceiro` exige admin na function */}
                            {isAdmin && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => abrirEditar(p)}
                                aria-label="Editar dados do convite"
                                title="Editar dados antes de reenviar"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {/* Com caso: Desligar (preserva o histórico). Sem caso:
                                a lixeira apaga o convite — só quem tem
                                parceiros:excluir; o servidor recusa com 409 quem
                                tiver histórico (#202). */}
                            {(casosPorParceiro?.get(p.id) ?? 0) > 0 && !ehDaEquipe(p) && p.ativo && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDesligarAlvo(p)}
                                aria-label="Desligar parceiro"
                                title={`Tem ${casosPorParceiro?.get(p.id)} caso(s): desligar bloqueia o acesso e mantém o histórico`}
                                className="text-muted-foreground hover:text-destructive"
                                data-convite-desligar
                              >
                                <UserX className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {pode("parceiros:excluir") && casosPorParceiro !== null && !casosPorParceiro.get(p.id) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setExcluirAlvo(p)}
                                aria-label="Cancelar convite"
                                title="Cancelar convite (apaga o parceiro)"
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Parceiros ativos */}
          <TabsContent value="ativos">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Parceiros ativos</CardTitle>
                <CardDescription>
                  {(() => {
                    const ativos = parceiros.filter((p) => p.onboarded_em).length;
                    return `${ativos} ${ativos === 1 ? "parceiro" : "parceiros"} já fizeram o primeiro acesso.`;
                  })()}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="flex h-32 items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : parceiros.filter((p) => p.onboarded_em).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    {parceiros.length === 0
                      ? "Nenhum parceiro cadastrado ainda. Use o formulário acima para convidar o primeiro."
                      : "Nenhum parceiro fez o primeiro acesso ainda."}
                  </p>
                ) : (
                  <>
                    {/* Mobile: cards */}
                    <div className="md:hidden space-y-3">
                      {parceiros
                        .filter((p) => p.onboarded_em)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="rounded-lg border border-border bg-card p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-medium text-sm">{p.nome ?? "—"}</div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {p.email ?? "—"}
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                                {parceiroSemAceite(p) && <SeloSemAceite />}
                                {ehDaEquipe(p) && (
                                  <Badge
                                    variant="outline"
                                    className="border-[var(--gold)] text-[var(--gold)]"
                                  >
                                    Equipe
                                  </Badge>
                                )}
                                {p.ativo ? (
                                  <Badge variant="secondary">Ativo</Badge>
                                ) : (
                                  <Badge variant="outline">
                                    {p.desligado_em ? "Desligado" : "Inativo"}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                              <span>OAB: {p.oab ?? "—"}</span>
                              <span>
                                Repasse:{" "}
                                {p.percentual_parceiro != null ? `${p.percentual_parceiro}%` : "—"}
                              </span>
                              <span>Tel: {formatarTelefone(p.telefone) || "—"}</span>
                            </div>
                            <div className="flex justify-end gap-0.5 border-t border-border pt-1.5">
                              {isAdmin && p.ativo && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => verComoParceiro(p)}
                                  aria-label={"Ver como " + (p.nome ?? "parceiro")}
                                  title="Ver o painel do parceiro (somente leitura)"
                                  className="text-muted-foreground hover:text-[var(--gold)]"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setAtivarAlvo(p)}
                                disabled={!p.telefone}
                                aria-label="Ativar WhatsApp"
                                className="text-muted-foreground hover:text-green-600"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setAceiteAlvo(p)}
                                aria-label="Ver aceite de termos"
                                className="text-muted-foreground hover:text-[var(--gold)]"
                              >
                                <FileSignature className="h-3.5 w-3.5" />
                              </Button>
                              {isAdmin && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => abrirEditar(p)}
                                  aria-label="Editar parceiro"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {!ehDaEquipe(p) &&
                                (p.ativo ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setDesligarAlvo(p)}
                                    aria-label="Desligar parceiro"
                                    className="text-muted-foreground hover:text-destructive"
                                  >
                                    <UserX className="h-3.5 w-3.5" />
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => reativarParceiro(p)}
                                    disabled={reativando === p.id}
                                    aria-label="Reativar parceiro"
                                    className="text-muted-foreground hover:text-green-600"
                                  >
                                    {reativando === p.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <UserCheck className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                ))}
                            </div>
                          </div>
                        ))}
                    </div>
                    {/* Desktop: tabela */}
                    <div className="hidden md:block overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Nome</TableHead>
                            <TableHead>E-mail</TableHead>
                            <TableHead>OAB</TableHead>
                            <TableHead className="w-16">Repasse</TableHead>
                            <TableHead>Telefone</TableHead>
                            <TableHead className="w-24">Status</TableHead>
                            <TableHead className="w-36 text-right">Ações</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {parceiros
                            .filter((p) => p.onboarded_em)
                            .map((p) => (
                              <TableRow key={p.id}>
                                <TableCell className="font-medium">{p.nome ?? "—"}</TableCell>
                                <TableCell className="text-muted-foreground">
                                  {p.email ?? "—"}
                                </TableCell>
                                <TableCell>{p.oab ?? "—"}</TableCell>
                                <TableCell>
                                  {p.percentual_parceiro != null
                                    ? `${p.percentual_parceiro}%`
                                    : "—"}
                                </TableCell>
                                <TableCell>{formatarTelefone(p.telefone) || "—"}</TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {parceiroSemAceite(p) && <SeloSemAceite />}
                                    {ehDaEquipe(p) && (
                                      <Badge
                                        variant="outline"
                                        className="border-[var(--gold)] text-[var(--gold)]"
                                        title="Também é da equipe interna — a conta dela se gerencia em Equipe"
                                      >
                                        Equipe
                                      </Badge>
                                    )}
                                    {p.ativo ? (
                                      <Badge variant="secondary">Ativo</Badge>
                                    ) : (
                                      <Badge variant="outline">
                                        {p.desligado_em ? "Desligado" : "Inativo"}
                                      </Badge>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-0.5">
                                    {isAdmin && p.ativo && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => verComoParceiro(p)}
                                        aria-label={"Ver como " + (p.nome ?? "parceiro")}
                                        title="Ver o painel do parceiro (somente leitura)"
                                        className="text-muted-foreground hover:text-[var(--gold)]"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                      </Button>
                                    )}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setAtivarAlvo(p)}
                                      disabled={!p.telefone}
                                      aria-label="Ativar WhatsApp"
                                      title={
                                        p.telefone
                                          ? "Ativar WhatsApp (envia código ao parceiro)"
                                          : "Parceiro sem telefone cadastrado"
                                      }
                                      className="text-muted-foreground hover:text-green-600"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setAceiteAlvo(p)}
                                      aria-label="Ver aceite de termos"
                                      title="Ver/baixar aceite de termos"
                                      className="text-muted-foreground hover:text-[var(--gold)]"
                                    >
                                      <FileSignature className="h-3.5 w-3.5" />
                                    </Button>
                                    {isAdmin && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => abrirEditar(p)}
                                        aria-label="Editar parceiro"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </Button>
                                    )}
                                    {!ehDaEquipe(p) &&
                                      (p.ativo ? (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => setDesligarAlvo(p)}
                                          aria-label="Desligar parceiro"
                                          title="Desligar (bloqueia o acesso; histórico fica)"
                                          className="text-muted-foreground hover:text-destructive"
                                        >
                                          <UserX className="h-3.5 w-3.5" />
                                        </Button>
                                      ) : (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => reativarParceiro(p)}
                                          disabled={reativando === p.id}
                                          aria-label="Reativar parceiro"
                                          title="Reativar (volta a entrar e a ver os casos dele)"
                                          className="text-muted-foreground hover:text-green-600"
                                        >
                                          {reativando === p.id ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <UserCheck className="h-3.5 w-3.5" />
                                          )}
                                        </Button>
                                      ))}
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Uso de armazenamento por parceiro (degrau 1: medir e mostrar) */}
          <TabsContent value="armazenamento">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HardDrive className="h-4 w-4" />
                  Uso de armazenamento
                </CardTitle>
                <CardDescription>
                  {usoStorage && usoStorage.length > 0
                    ? `${formatarBytes(usoStorage.reduce((s, r) => s + r.bytes, 0))} em documentos, por parceiro indicador do caso.`
                    : "Espaço ocupado pelos documentos, por parceiro indicador do caso."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {usoStorageErro ? (
                  <p className="text-sm text-destructive py-4 text-center">
                    Não foi possível carregar o uso de armazenamento: {usoStorageErro}
                  </p>
                ) : usoStorage === null ? (
                  <div className="flex h-20 items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : usoStorage.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    Nenhum documento no armazenamento ainda.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {usoStorage.map((r) => {
                      const total = usoStorage.reduce((s, x) => s + x.bytes, 0);
                      const pct = total > 0 ? Math.round((100 * r.bytes) / total) : 0;
                      return (
                        <li key={r.parceiro_id ?? "sem-parceiro"}>
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate font-medium">
                              {r.nome ?? "(sem parceiro)"}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {formatarBytes(r.bytes)} · {r.arquivos}{" "}
                              {r.arquivos === 1 ? "arquivo" : "arquivos"} · {pct}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
                            <div
                              className="h-1.5 rounded-full bg-primary"
                              style={{ width: `${Math.max(pct, 1)}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Resumo periódico por e-mail: config do escritório + escolha por parceiro */}
          <TabsContent value="resumo">
            {tab === "resumo" && <ResumoParceiros />}
          </TabsContent>
        </Tabs>

        {/* Dialog: aceite de termos do parceiro (interno only) */}
        <Dialog open={aceiteAlvo !== null} onOpenChange={(o) => !o && setAceiteAlvo(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Aceite de termos — {aceiteAlvo?.nome ?? "—"}</DialogTitle>
              <DialogDescription>
                Registro do aceite eletrônico (LGPD). Use "Baixar comprovante" para
                guardar/imprimir.
              </DialogDescription>
            </DialogHeader>

            {carregandoAceites ? (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : aceites.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Este parceiro ainda não assinou os termos.
              </p>
            ) : (
              <div className="space-y-3">
                {aceites.map((a) => (
                  <div key={a.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">Versão {a.versao}</span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => baixarComprovante(a, aceiteAlvo?.nome ?? "parceiro", nomeDoEscritorio(escritorio))}
                      >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        Baixar comprovante
                      </Button>
                    </div>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">Assinatura</dt>
                      <dd className="font-serif">{a.nome_assinatura}</dd>
                      <dt className="text-muted-foreground">Data/hora</dt>
                      <dd>{fmtDataHora(a.assinado_em)}</dd>
                      <dt className="text-muted-foreground">IP</dt>
                      <dd>{a.ip || "—"}</dd>
                      <dt className="text-muted-foreground">Documentos</dt>
                      <dd>{(a.documentos || []).map((d) => d.titulo).join(", ") || "—"}</dd>
                    </dl>
                  </div>
                ))}
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setAceiteAlvo(null)}>
                Fechar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dialog: editar parceiro (interno only) */}
        <Dialog
          open={editAberto}
          onOpenChange={(o) => {
            if (!editSalvando) setEditAberto(o);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Editar parceiro</DialogTitle>
              <DialogDescription>
                Atualize dados do parceiro. Se trocar o email, um novo magic link será enviado pro
                novo endereço automaticamente - útil pra testar com seu próprio email agora e migrar
                pro email real depois.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Nome completo</Label>
                <Input
                  value={editNome}
                  onChange={(e) => setEditNome(e.target.value)}
                  placeholder="Nome do advogado parceiro"
                />
              </div>
              <div>
                <Label className="text-xs">E-mail</Label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="parceiro@exemplo.com"
                  autoComplete="off"
                />
                {editAlvo &&
                  editEmail.trim().toLowerCase() !== (editAlvo.email ?? "").toLowerCase() && (
                    <p className="text-xs text-[var(--gold)] mt-1 font-medium">
                      Email mudou - será enviado novo magic link ao salvar.
                    </p>
                  )}
              </div>
              <div>
                <Label className="text-xs">E-mails em cópia</Label>
                <Input
                  value={editEmailsCopia}
                  onChange={(e) => setEditEmailsCopia(e.target.value)}
                  placeholder="secretaria@escritorio.com, socio@escritorio.com"
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Separe por vírgula. Recebem cópia dos avisos (andamentos, comentários). O acesso
                  ao sistema continua sendo só pelo e-mail principal — é ele que recebe o link de
                  login.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">OAB</Label>
                  <Input
                    value={editOab}
                    onChange={(e) => setEditOab(e.target.value)}
                    placeholder="OAB/SP 000000"
                  />
                </div>
                <div>
                  <Label className="text-xs">Telefone</Label>
                  <TelefoneComPais value={editTelefone} onChange={setEditTelefone} somenteBrasil />
                </div>
                <div>
                  <Label className="text-xs">% de repasse ao parceiro</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step={1}
                    value={editPercentual}
                    onChange={(e) => setEditPercentual(e.target.value)}
                    placeholder="30"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <Checkbox
                  checked={editEnviarLink}
                  onCheckedChange={(c) => setEditEnviarLink(c === true)}
                />
                <span className="text-sm">Enviar novo link de acesso por e-mail ao salvar</span>
              </label>
              {editAlvo && isAdmin && (
                <div className="rounded border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">Verificação em duas etapas</span>
                    <Badge
                      variant="outline"
                      className={
                        "text-xs " +
                        (status2fa.get(editAlvo.id)
                          ? "border-emerald-300 text-emerald-700"
                          : "border-amber-300 text-amber-700")
                      }
                    >
                      {status2fa.get(editAlvo.id) ? "ativa" : "sem 2FA"}
                    </Badge>
                  </div>
                  {!confirmarReset2fa ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConfirmarReset2fa(true)}
                      disabled={!status2fa.get(editAlvo.id)}
                    >
                      <KeyRound className="h-4 w-4 mr-2" />
                      Redefinir 2FA
                    </Button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Apaga o fator atual; o parceiro cadastra um novo no próximo login. Use quando ele perdeu o
                        aparelho. Fica registrado na auditoria.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={resetar2faParceiro}
                          disabled={resetando2fa}
                        >
                          {resetando2fa && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                          Confirmar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmarReset2fa(false)}
                          disabled={resetando2fa}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditAberto(false)} disabled={editSalvando}>
                Cancelar
              </Button>
              <Button onClick={salvarEdit} disabled={editSalvando}>
                {editSalvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                Salvar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* AlertDialog: desligar parceiro (soft delete) */}
        <AlertDialog
          open={desligarAlvo !== null}
          onOpenChange={(o) => !o && !desligando && setDesligarAlvo(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Desligar {desligarAlvo?.nome ?? "parceiro"}?</AlertDialogTitle>
              <AlertDialogDescription>
                A pessoa não consegue mais entrar nem ver os casos dela. Nada é apagado: casos,
                comentários, documentos e repasses continuam no nome dela, visíveis só pra equipe.
                Dá pra reativar depois.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={desligando}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  desligarConfirmado();
                }}
                disabled={desligando}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {desligando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Desligar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* AlertDialog: confirmar exclusao destrutiva */}
        <AlertDialog
          open={excluirAlvo !== null}
          onOpenChange={(o) => {
            if (!excluindo && !o) setExcluirAlvo(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir {excluirAlvo?.nome ?? "parceiro"}?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm">
                  <p>
                    Esta ação é <strong>irreversível</strong>: o convite é cancelado e o cadastro e
                    o login do parceiro são apagados.
                  </p>
                  <p className="text-muted-foreground">
                    Só vale para quem ainda não tem caso nem histórico no escritório. Para quem já
                    tem, use <strong>Desligar</strong>: bloqueia o acesso e mantém tudo no nome dele.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  excluirParceiroConfirmado();
                }}
                disabled={excluindo}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {excluindo && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                Sim, excluir parceiro
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* AlertDialog: confirmar envio do código de ativação WhatsApp */}
        <AlertDialog
          open={ativarAlvo !== null}
          onOpenChange={(o) => {
            if (!ativando && !o) setAtivarAlvo(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Ativar WhatsApp de {ativarAlvo?.nome ?? "parceiro"}?
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm">
                  <p>
                    Vamos enviar um <strong>código de ativação</strong> para o WhatsApp do parceiro
                    no número <strong>{formatarTelefone(ativarAlvo?.telefone) || "—"}</strong>.
                  </p>
                  <p className="text-muted-foreground">
                    O parceiro deve <strong>responder o código</strong> na conversa com o bot para
                    vincular o WhatsApp dele. O código expira em 15 minutos.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={ativando}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  ativarWhatsappConfirmado();
                }}
                disabled={ativando}
              >
                {ativando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                <MessageCircle className="h-3.5 w-3.5 mr-2" />
                Enviar código
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Dialog: mostra o código gerado (suporte) */}
        <Dialog
          open={codigoGerado !== null}
          onOpenChange={(o) => {
            if (!o) setCodigoGerado(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Código enviado ✅</DialogTitle>
              <DialogDescription>
                Enviamos o código de ativação para o WhatsApp de {codigoParceiro}.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center gap-2 py-4">
              <span className="text-xs uppercase tracking-wide text-muted-foreground">
                Código gerado
              </span>
              <span className="font-mono text-4xl font-bold tracking-[0.3em]">{codigoGerado}</span>
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Peça para o parceiro <strong>responder esse código</strong> na conversa do WhatsApp
                com o bot. Expira em 15 minutos.
              </p>
            </div>
            <DialogFooter>
              <Button onClick={() => setCodigoGerado(null)}>Entendi</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </ClientOnly>
    </div>
  );
}
