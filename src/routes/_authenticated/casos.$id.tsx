import { createFileRoute, useParams, useNavigate, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  AtSign,
  Phone,
  User as UserIcon,
  Loader2,
  FileText,
  FileDown,
  FileSignature,
  Plus,
  Send,
  Download,
  Eye,
  EyeOff,
  ClipboardList,
  MessageSquare,
  DollarSign,
  Scale,
  Activity,
  Sparkles,
  FileCheck,
  AlertCircle,
  Trash2,
  CheckCircle2,
  XCircle,
  Pencil,
  Search,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Copy,
  KeyRound,
  Paperclip,
  X,
  ListTodo,
  ListOrdered,
  Lock,
  Unlock,
  Clock,
} from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { useIntegracoesEscritorio } from "@/hooks/use-integracoes";
import { EnviarAssinaturaDialog, PainelAssinaturas } from "@/components/assinaturas/assinaturas-caso";
import { GerarContratoDialog } from "@/components/assinaturas/gerar-contrato-dialog";
import { useAssinaturasCaso } from "@/hooks/use-assinaturas";
import { EM_CURSO, formatoAssinavel } from "@/lib/assinaturas";
import { useTiposBeneficio } from "@/hooks/use-tipos-beneficio";
import { DESTAQUE_CLASSE, useFocoItem } from "@/hooks/use-foco-item";
import { notificarEquipe } from "@/lib/notificar";
import {
  dataBR,
  dataHoraBR,
  diaDoEventoBR,
  diasCorridosBR,
  fimDoDiaBR,
  formatarBR,
  hojeChaveBR,
  horaDoEventoBR,
  inputDateBRParaIso,
  inputDateTimeBRParaIso,
  isoParaInputDateTimeBR,
  partesBR,
} from "@/lib/fuso";
import { descreverSolicitante } from "@/lib/documentos/solicitante";
import { iaAnalise } from "@/lib/ia/client";
import { supabase } from "@/lib/supabase";
import { Switch } from "@/components/ui/switch";
import { formatarTelefone } from "@/lib/telefone";
import { TelefoneComPais } from "@/components/telefone-com-pais";
import { SeletorDestinatario } from "@/components/seletor-destinatario";
import {
  sugerirDestinatario,
  DESTINATARIO_TODOS,
} from "@/lib/conversas/destinatario";
import {
  TIPOS_DOCUMENTO_LABEL,
  TIPOS_DOCUMENTO_OPTIONS,
  nomeArquivoPorTipo,
} from "@/lib/documentos/tipos";
import { parseCnj } from "@/lib/processos/cnj";
import {
  DESTAQUE_CLASSE_GLOBAL,
  useDestaque,
} from "@/lib/destaque/destaque-context";
import { MAX_FILE_SIZE_MB, validateFileSize, validateFileSizes } from "@/lib/upload-limits";
import {
  abrirDrivePicker,
  abrirDrivePickerPasta,
  deletarArquivoDrive,
  isGoogleDriveConfigured,
  listarArquivosDaPasta,
  obterAccessToken,
  renomearArquivoDrive,
  uploadDocumentoDriveSeNecessario,
  type DrivePickedFile,
} from "@/lib/google-drive";
import { BlocoPericiaCaso } from "@/components/bloco-pericia-caso";
import {
  CpfCliente,
  SenhaMeuInss,
  SenhaMeuInssProvider,
  useSenhaMeuInss,
} from "@/components/casos/identidade-cliente";
import { maskCPF, maskCPFParceiro } from "@/lib/cpf";
import { copiarTexto } from "@/lib/copiar";
import { ClientOnly } from "@/components/client-only";
import { Selecao } from "@/components/ui/selecao";
import { DrivePickerDialog, type DriveImportedFile } from "@/components/drive-picker-dialog";
import { EditarSolicitacaoDialog } from "@/components/documentos/editar-solicitacao-dialog";
import { SEM_PROCESSO, processoDoToken, tokenDaFrente } from "@/lib/processos/token";
import { CumprirTrocaSenhaDialog } from "@/components/documentos/cumprir-troca-senha-dialog";
import {
  buscarPedidoSenhaAberto,
  ehPedidoSenhaMeuInss,
  mensagemErroSenha,
  pedirTrocaSenhaCliente,
  pedirTrocaSenhaMeuInss,
  prazoSugeridoSenha,
  type PedidoSenhaAberto,
} from "@/lib/documentos/senha-meu-inss";
import { mensagemDaFuncao } from "@/lib/funcao-erro";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CasoTarefasTab } from "@/components/tarefas/caso-tarefas-tab";
import { EtiquetasCliente } from "@/components/etiquetas-cliente";
import { Markdown } from "@/components/markdown";
import { listarInternosAtivos } from "@/lib/tarefas/queries";
import { ArquivosCumprimento } from "@/components/documentos/arquivos-cumprimento";
import { PastasExternas } from "@/components/documentos/pastas-externas";
import { quemJuntou } from "@/lib/documentos/autor";
import { VisualizadorDocumento } from "@/components/documentos/visualizador-documento";
import { useVisualizadorDocumento } from "@/hooks/use-visualizador-documento";
import {
  rotuloSolicitacao,
  subirArquivosCumprimento,
  tiposDaSolicitacao,
  type ArquivoCumprimento,
  type ItemSolicitacao,
} from "@/lib/documentos/cumprimento";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { PainelDatasCaso } from "@/components/casos/painel-datas-caso";

export const Route = createFileRoute("/_authenticated/casos/$id")({
  component: CasoDetalhePage,
  // Deep-link pra aba (?tab=) e item a destacar (?foco=<id>) — usado pelo sino.
  validateSearch: (search: Record<string, unknown>): { tab?: string; foco?: string } => {
    const out: { tab?: string; foco?: string } = {};
    if (typeof search.tab === "string") out.tab = search.tab;
    if (typeof search.foco === "string") out.foco = search.foco;
    return out;
  },
});

// ===========================================================================
// Tipos (alinhados ao schema real)
// ===========================================================================

interface Cliente {
  id: string;
  nome: string;
  cpf: string;
  data_nascimento: string | null;
  telefone: string | null;
  email: string | null;
  email_secundario: string | null;
  endereco: string | null;
  observacoes: string | null;
  ti_customer_id: number | null;
  usuario_id: string | null;
  // Login do portal (usuarios.email) quando o cliente tem acesso — é o e-mail
  // "de verdade" (pra onde vão as notificações). O card e o diálogo leem daqui,
  // não de clientes.email, para não divergirem.
  usuario?: { email: string | null } | null;
}

interface ParceiroLite {
  id: string;
  nome: string | null;
  email: string | null;
}

interface Caso {
  id: string;
  cliente_id: string;
  parceiro_id: string | null;
  tipo_beneficio: string;
  fase: string;
  status: string;
  rmi_estimada: number | null;
  atrasados_estimados: number | null;
  tramitacao_id: string | null;
  observacoes: string | null;
  // Liga/desliga TODO o contato com o cliente neste caso (portal, pedidos, avisos).
  contato_cliente: boolean;
  // Pedido de autorização de contato pendente (equipe → parceiro). Null = sem pedido.
  contato_pedido_em: string | null;
  contato_pedido_por: string | null;
  // Dono do caso: toda tarefa automática do caso nasce pra essa pessoa
  // (public.responsavel_tarefa_caso). Null = cai no padrão do escritório.
  responsavel_id: string | null;
  // Pasta do Drive vinculada (Fase 52). Null = sem vinculo.
  gdrive_folder_id?: string | null;
  gdrive_folder_name?: string | null;
  created_at: string;
  updated_at: string;
}

interface Andamento {
  id: string;
  caso_id: string;
  origem: string;
  titulo: string | null;
  descricao: string | null;
  data_evento: string | null;
  criado_por: string | null;
  // Join com usuarios: quem lançou o andamento. Null nos automáticos
  // (DataJud/DJEN) e nos importados antigos, que não têm autor humano.
  autor?: { id: string; nome: string | null } | null;
  metadata: Record<string, unknown> | null;
  visivel_parceiro: boolean;
  visivel_cliente: boolean;
  processo_admin_id: string | null;
  processo_judicial_id: string | null;
  created_at: string;
}

interface Documento {
  id: string;
  caso_id: string;
  tipo: string;
  tipo_personalizado: string | null;
  nome_arquivo: string;
  storage_path: string;
  tamanho_bytes: number | null;
  uploaded_by: string | null;
  /** Quem juntou o arquivo (join por `uploaded_by`). */
  autor?: { id: string; nome: string | null; email: string | null; tipo: string | null } | null;
  visivel_parceiro: boolean;
  // Parceiro pode VISUALIZAR docs com visivel_parceiro=true. Mas so BAIXAR
  // quando o interno autoriza (download_parceiro=true). Default false.
  download_parceiro: boolean;
  // ID do arquivo no Drive (se foi importado de la) - usado pra dedupe de sync
  gdrive_file_id?: string | null;
  // Caminho da subpasta no Drive (ex.: "Diversos"). Null = raiz/manual.
  pasta_relativa?: string | null;
  // Solicitação que este documento cumpre (N:1) — um cumprimento pode ter
  // vários arquivos (frente/verso, várias páginas).
  solicitacao_id?: string | null;
  // Envio do cliente pelo portal: null = a conferir; preenchido = equipe conferiu.
  conferido_em?: string | null;
  created_at: string;
}

interface SolicitacaoDocumento {
  id: string;
  caso_id: string;
  tipo: string;
  descricao: string | null;
  status: string;
  origem: string;
  // "Enviar até" do parceiro (fatal − 3, fim do dia BRT); null = sem prazo.
  prazo_at: string | null;
  comentario: string | null;
  // Um pedido pode ter varios documentos (lista [{tipo, label}]); null =
  // pedido antigo de um documento so (le a coluna `tipo`).
  tipos?: ItemSolicitacao[] | null;
  documento_id: string | null;
  solicitado_por: string | null;
  solicitante?: { id: string; nome: string | null } | null;
  data_solicitacao: string;
  data_atendimento: string | null;
  // Frente do pedido e dono da tarefa que nasce dele (card #357).
  processo_admin_id: string | null;
  processo_judicial_id: string | null;
  responsavel_id: string | null;
  // Aparece no portal do cliente (Documentos pedidos).
  visivel_cliente: boolean;
}

interface AnaliseTecnica {
  id: string;
  caso_id: string;
  versao: number;
  resultado_json: Record<string, unknown> | null;
  beneficio_recomendado: string | null;
  revisoes_aplicaveis: Array<string> | null;
  rmi_estimada: number | null;
  valor_estimado_acao: number | null;
  modelo_ia: string | null;
  tokens_input: number | null;
  tokens_output: number | null;
  custo_brl: number | null;
  resumo_parceiro: string | null;
  criado_por: string | null;
  created_at: string;
}

interface ComentarioRow {
  id: string;
  caso_id: string;
  parent_id: string | null;
  autor_id: string;
  texto: string;
  created_at: string;
  // Join virtual com usuarios (vem de select aninhado)
  autor?: {
    id: string;
    nome: string | null;
    email: string | null;
    tipo: string;
  } | null;
  // Direcionamento da conversa: quem foi marcado no "Para:". null = todos.
  destinatario_id?: string | null;
  destinatario?: {
    id: string;
    nome: string | null;
    tipo: string;
  } | null;
}

interface Repasse {
  id: string;
  caso_id: string;
  parceiro_id: string;
  valor: number;
  status: string;
  data_pagamento: string | null;
  created_at: string;
}

interface ProcessoAdmin {
  id: string;
  caso_id: string;
  numero_requerimento: string | null;
  data_protocolo: string | null;
  decisao: string | null;
  data_decisao: string | null;
  // NB — número do benefício que o INSS dá na decisão (#397).
  numero_beneficio?: string | null;
  tramitacao_id: string | null;
  ultima_sync: string | null;
  created_at: string;
  parent_id: string | null;
  parent_tipo: "admin" | "judicial" | null;
  etapa_tipo: string | null;
  tipo_beneficio: string | null;
}

interface ProcessoJudicial {
  id: string;
  caso_id: string;
  numero_processo: string | null;
  vara: string | null;
  comarca: string | null;
  uf: string | null;
  data_distribuicao: string | null;
  // Situação marcada pela equipe (#397): o painel do caso sugere "parece
  // encerrado" pelas movimentações, mas quem decide é a pessoa.
  situacao?: "em_andamento" | "encerrado";
  encerrado_em?: string | null;
  legalmail_id: string | null;
  ultima_sync: string | null;
  created_at: string;
  parent_id: string | null;
  parent_tipo: "admin" | "judicial" | null;
  etapa_tipo: string | null;
}

// Tribunais relevantes para o previdenciario: Justica Federal (TRFs) + TJs.
const TRIBUNAIS_FEDERAIS = [
  "TRF1 - Tribunal Regional Federal da 1ª Região",
  "TRF2 - Tribunal Regional Federal da 2ª Região",
  "TRF3 - Tribunal Regional Federal da 3ª Região",
  "TRF4 - Tribunal Regional Federal da 4ª Região",
  "TRF5 - Tribunal Regional Federal da 5ª Região",
  "TRF6 - Tribunal Regional Federal da 6ª Região",
];
const TRIBUNAIS_ESTADUAIS = [
  "TJAC - Tribunal de Justiça do Acre",
  "TJAL - Tribunal de Justiça de Alagoas",
  "TJAP - Tribunal de Justiça do Amapá",
  "TJAM - Tribunal de Justiça do Amazonas",
  "TJBA - Tribunal de Justiça da Bahia",
  "TJCE - Tribunal de Justiça do Ceará",
  "TJDFT - Tribunal de Justiça do Distrito Federal e Territórios",
  "TJES - Tribunal de Justiça do Espírito Santo",
  "TJGO - Tribunal de Justiça de Goiás",
  "TJMA - Tribunal de Justiça do Maranhão",
  "TJMT - Tribunal de Justiça de Mato Grosso",
  "TJMS - Tribunal de Justiça de Mato Grosso do Sul",
  "TJMG - Tribunal de Justiça de Minas Gerais",
  "TJPA - Tribunal de Justiça do Pará",
  "TJPB - Tribunal de Justiça da Paraíba",
  "TJPR - Tribunal de Justiça do Paraná",
  "TJPE - Tribunal de Justiça de Pernambuco",
  "TJPI - Tribunal de Justiça do Piauí",
  "TJRJ - Tribunal de Justiça do Rio de Janeiro",
  "TJRN - Tribunal de Justiça do Rio Grande do Norte",
  "TJRS - Tribunal de Justiça do Rio Grande do Sul",
  "TJRO - Tribunal de Justiça de Rondônia",
  "TJRR - Tribunal de Justiça de Roraima",
  "TJSC - Tribunal de Justiça de Santa Catarina",
  "TJSP - Tribunal de Justiça de São Paulo",
  "TJSE - Tribunal de Justiça de Sergipe",
  "TJTO - Tribunal de Justiça do Tocantins",
];
const TRIBUNAIS = [...TRIBUNAIS_FEDERAIS, ...TRIBUNAIS_ESTADUAIS];

// No normalizado da arvore de processos (admin OU judicial num mesmo formato).
type ProcTipo = "admin" | "judicial";
interface ProcNode {
  tipo: ProcTipo;
  id: string;
  parent_id: string | null;
  parent_tipo: "admin" | "judicial" | null;
  etapa_tipo: string | null;
  numero: string | null;
  admin?: ProcessoAdmin;
  judicial?: ProcessoJudicial;
}

// ===========================================================================
// Constantes (alinhadas aos enums reais)
// ===========================================================================

const FASES_CASO = [
  { value: "analise", label: "Em análise" },
  { value: "admin", label: "Administrativo" },
  { value: "judicial", label: "Judicial" },
  { value: "finalizado", label: "Finalizado" },
];

const STATUS_CASO = [
  { value: "aguardando_documentos", label: "Aguardando documentos" },
  { value: "em_analise", label: "Em análise" },
  { value: "em_revisao", label: "Em revisão" },
  { value: "em_andamento", label: "Em andamento" },
  { value: "concluido_exito", label: "Concluído com êxito" },
  { value: "concluido_sem_exito", label: "Concluído sem êxito" },
  { value: "arquivado", label: "Arquivado" },
];

const ORIGEM_LABEL: Record<string, string> = {
  interno: "Interno",
  tramitacao: "Tramitação Inteligente",
  legalmail: "Legalmail",
  djen: "Diário (DJEN)",
  datajud: "Movimentação (DataJud)",
  inss_email: "E-mail INSS",
  sistema: "Sistema",
};

// Traduz o "grau" que o DataJud carimba no fim do título do movimento
// (ex.: "Outras Decisões (JE)") pra algo legível pra quem não é da área.
const GRAU_LABEL: Record<string, string> = {
  JE: "Juizado Especial",
  G1: "1º grau",
  G2: "2º grau",
  TR: "Turma Recursal",
  TRU: "Turma Recursal",
  SUP: "Instância superior",
};
function rotuloTituloAndamento(titulo: string | null): string {
  if (!titulo) return "";
  return titulo.replace(/\s*\(([A-Z]{2,3})\)\s*$/, (m, g) =>
    GRAU_LABEL[g] ? ` · ${GRAU_LABEL[g]}` : m,
  );
}


// Ordem de exibicao dos documentos na aba Documentos do caso.
// Cada tipo recebe um indice de grupo (1-9). A lista de documentos eh
// ordenada por esse indice (depois por nome dentro do mesmo grupo).
// Grupos:
//   1. Documentos pessoais
//   2. Comprovantes de endereco
//   3. Procuracao/Substabelecimento/Declaracoes
//   4. CNIS
//   5. Documentos profissionais (CTPS, PPP, LTCAT)
//   6. Laudos medicos
//   7. Laudos do INSS
//   8. Holerites e comprovantes de pagamento
//   9. Outros (default)
const DOC_TYPE_GROUP: Record<string, number> = {
  // 1. Documentos pessoais
  rg_cpf: 1,
  certidao_nascimento: 1,
  certidao_casamento: 1,
  certidao_obito: 1,
  // 2. Comprovantes de endereco
  comprovante_residencia: 2,
  // 3. Procuracao / Substabelecimento / Declaracoes
  procuracao: 3,
  substabelecimento: 3,
  contrato_honorarios: 3,
  declaracao_uniao_estavel: 3,
  declaracao_atividade_rural: 3,
  declaracao_hipossuficiencia: 3,
  declaracao_ausencia_duplicidade: 3,
  // 4. CNIS
  cnis: 4,
  // 5. Documentos profissionais
  ctps: 5,
  ppp: 5,
  ltcat: 5,
  // 6. Laudos medicos
  laudo_medico: 6,
  atestado_medico: 6,
  cat: 6,
  // 7. Laudos do INSS
  hiscre: 7,
  carta_concessao_inss: 7,
  ctc: 7,
  // 8. Holerites e comprovantes de pagamento
  holerite: 8,
  carne_gps: 8,
  // 9. Outros (default para qualquer tipo nao listado, inclusive "outro")
  outro: 9,
};

function getDocGroup(tipo: string): number {
  return DOC_TYPE_GROUP[tipo] !== undefined ? DOC_TYPE_GROUP[tipo] : 9;
}

// Grupos exibidos como accordion (recolhem por padrao porque tendem a ter
// muitos arquivos do mesmo tipo). Os demais grupos seguem como lista plana.
const GRUPOS_ACCORDION = new Set<number>([6, 7, 8]);

const GRUPO_LABELS: Record<number, string> = {
  6: "Laudos médicos",
  7: "Laudos do INSS",
  8: "Holerites e comprovantes de pagamento",
};

// Remove prefixo numerico do nome do arquivo na exibicao.
// Ex.: "01 - RG e CPF.pdf" -> "RG e CPF.pdf"
//      "08 - Relatorio.pdf" -> "Relatorio.pdf"
// O arquivo original no Storage NAO e renomeado, so o que aparece na UI.
function displayNomeArquivo(nome: string | null | undefined): string {
  if (!nome) return "";
  return nome.replace(/^\d+\s*[-_.]\s*/, "").trim();
}

// Extrai o prefixo numerico do nome do arquivo (ex.: "03 - Procuracao.pdf"
// -> 3). Retorna null se o arquivo nao tem prefixo. Arquivos numerados vem
// de pastas do Drive organizadas manualmente pelo escritorio, entao a
// numeracao e a ordem de exibicao desejada.
function prefixoNumerico(nome: string | null | undefined): number | null {
  if (!nome) return null;
  const m = nome.match(/^(\d+)\s*[-_.]\s*/);
  return m ? parseInt(m[1], 10) : null;
}

// Feature de Repasses PAUSADA na UI (tabela/componente/logica mantidos no
// backend). Trocar para true quando formos retomar. Ver todo list.
const REPASSES_ATIVO = false;

const STATUS_REPASSE_LABEL: Record<string, string> = {
  previsto: "Previsto",
  a_pagar: "A pagar",
  pago: "Pago",
};

const ORIGEM_SOLICITACAO_LABEL: Record<string, string> = {
  interna: "Interna (escritório)",
  externa: "Externa (parceiro/cliente)",
  // Origens de template agora aparecem pro parceiro — sem o rótulo, o badge
  // mostrava o valor cru "template:exigencia".
  "template:exigencia": "Exigência INSS",
  "template:exigencia_judicial": "Exigência Judicial",
};

// ===========================================================================
// Helpers
// ===========================================================================

// Colunas `date` chegam como "YYYY-MM-DD". new Date() leria isso como meia-noite
// UTC e, no fuso do Brasil (-3), a data exibida cairia um dia pra trás. Por isso
// o caso date-only é formatado na mão, sem passar por Date.
const SO_DATA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatDate(iso: string | null): string {
  if (!iso) return "-";
  const so = SO_DATA_RE.exec(iso);
  if (so) return `${so[3]}/${so[2]}/${so[1]}`;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return dataBR(d);
}

// Idade em anos completos. Aceita "YYYY-MM-DD" (date) ou timestamp.
function calcularIdade(iso: string | null): number | null {
  if (!iso) return null;
  const so = SO_DATA_RE.exec(iso);
  let ano: number, mes: number, dia: number;
  if (so) {
    ano = Number(so[1]);
    mes = Number(so[2]);
    dia = Number(so[3]);
  } else {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    ({ ano, mes, dia } = partesBR(d));
  }
  const hoje = partesBR(new Date());
  let idade = hoje.ano - ano;
  // Ainda não fez aniversário este ano → desconta 1.
  if (hoje.mes < mes || (hoje.mes === mes && hoje.dia < dia)) idade--;
  return idade >= 0 && idade < 130 ? idade : null;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return dataHoraBR(d);
}

// Andamento de DJEN/Legalmail só tem a data: sem hora inventada (e sem cair
// na véspera, ver diaDoEventoBR).
function formatDataEvento(iso: string): string {
  if (isNaN(new Date(iso).getTime())) return "-";
  const hora = horaDoEventoBR(iso);
  return formatDate(diaDoEventoBR(iso)) + (hora ? " " + hora : "");
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes < 0) return "-";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function formatMoney(v: number | null): string {
  if (v === null || v === undefined) return "-";
  return v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

// ===========================================================================
// Componente principal
// ===========================================================================

function CasoDetalhePage() {
  const params = useParams({ from: "/_authenticated/casos/$id" });
  const casoId = params.id;
  const search = Route.useSearch();
  const { usuario, pode, podeEscrever } = useAuth();
  const isInterno = usuario?.tipo === "interno";

  // Aba ativa controlada — permite deep-link via ?tab= (ex.: clicar numa
  // notificacao de andamento abre o caso ja na aba Andamentos).
  const [aba, setAba] = useState(search.tab || "visao_geral");
  useEffect(() => {
    if (search.tab) setAba(search.tab);
  }, [search.tab]);

  const [loading, setLoading] = useState(true);
  // Recarga apos salvar: os dados antigos continuam na tela e isto avisa que
  // ja tem coisa nova a caminho.
  const [recarregando, setRecarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const jaCarregouRef = useRef(false);

  const [caso, setCaso] = useState<Caso | null>(null);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [parceiro, setParceiro] = useState<ParceiroLite | null>(null);
  const [parceirosDisponiveis, setParceirosDisponiveis] = useState<Array<ParceiroLite>>([]);
  const [andamentos, setAndamentos] = useState<Array<Andamento>>([]);
  const [documentos, setDocumentos] = useState<Array<Documento>>([]);
  const [solicitacoes, setSolicitacoes] = useState<Array<SolicitacaoDocumento>>([]);
  const [analises, setAnalises] = useState<Array<AnaliseTecnica>>([]);
  const [comentarios, setComentarios] = useState<Array<ComentarioRow>>([]);
  const [repasses, setRepasses] = useState<Array<Repasse>>([]);
  const [processosAdmin, setProcessosAdmin] = useState<Array<ProcessoAdmin>>([]);
  const [processosJudiciais, setProcessosJudiciais] = useState<Array<ProcessoJudicial>>([]);
  // Os dois SELECTs de processo deram certo? Com o processo obrigatório no
  // pedido de documento (card #357), lista vazia por erro de leitura não pode
  // passar por "cliente sem processo".
  const [processosCarregados, setProcessosCarregados] = useState(false);

  const carregar = useCallback(async () => {
    // Primeira carga bloqueia a tela. Recarga depois de salvar mantem os dados
    // que ja estao na tela e sinaliza pelo `recarregando`: antes ela era muda e
    // a tela ficava ~3,4 s mostrando dado velho DEPOIS do toast de "salvo"
    // (Naira, 2026-09-07).
    if (!jaCarregouRef.current) {
      setLoading(true);
    } else {
      setRecarregando(true);
    }
    setErro(null);
    try {
      // Tudo que depende so do casoId vai numa onda so. Eram 13 idas ao banco
      // em serie (~3,7 s medidos no staging); em duas ondas fica ~0,6 s.
      const [
        casoResp,
        parceirosResp,
        andamentosResp,
        documentosResp,
        solicResp,
        analisesResp,
        comentariosResp,
        repassesResp,
        procAdminResp,
        procJudResp,
      ] = await Promise.all([
        supabase.from("casos").select("*").eq("id", casoId).maybeSingle(),
        // Lista de parceiros disponiveis (para edicao do caso). So interno usa.
        supabase
          .from("usuarios_escritorio")
          .select("id, nome, email")
          .eq("eh_parceiro", true)
          .order("nome", { ascending: true }),
        supabase
          .from("andamentos")
          .select("*, autor:criado_por(id, nome)")
          .eq("caso_id", casoId)
          .order("data_evento", { ascending: false }),
        supabase
          .from("documentos")
          // `autor`: quem juntou (Naira, 20/10) — a equipe precisa distinguir o
          // que veio do parceiro do que ela mesma subiu. `uploaded_by` sempre
          // foi gravado; faltava mostrar.
          .select("*, autor:usuarios!documentos_uploaded_by_fkey(id, nome, email, tipo)")
          .eq("caso_id", casoId)
          .order("created_at", { ascending: false }),
        supabase
          .from("solicitacoes_documento")
          .select("*, solicitante:usuarios!solicitacoes_documento_solicitado_por_fkey(id, nome)")
          .eq("caso_id", casoId)
          .order("data_solicitacao", { ascending: false }),
        isInterno
          ? supabase
              .from("analises_tecnicas")
              .select("*")
              .eq("caso_id", casoId)
              .order("versao", { ascending: false })
          : Promise.resolve(null),
        supabase
          .from("comentarios")
          .select(
            "id, caso_id, parent_id, autor_id, texto, created_at, destinatario_id, autor:autor_id(id, nome, email, tipo), destinatario:destinatario_id(id, nome, tipo)",
          )
          .eq("caso_id", casoId)
          .order("created_at", { ascending: true }),
        supabase
          .from("repasses")
          .select("*")
          .eq("caso_id", casoId)
          .order("created_at", { ascending: false }),
        // Processos sao carregados tambem para o parceiro porque a aba
        // Andamentos depende disso pra renderizar os cards "Administrativos" e
        // "Judiciais" (a separacao de andamentos por processo). RLS ja
        // restringe parceiro aos processos dos casos dele.
        supabase
          .from("processos_admin")
          .select("*")
          .eq("caso_id", casoId)
          .order("created_at", { ascending: false }),
        supabase
          .from("processos_judiciais")
          .select("*")
          .eq("caso_id", casoId)
          .order("created_at", { ascending: false }),
      ]);

      if (casoResp.error) throw casoResp.error;
      const casoData = casoResp.data as Caso | null;
      if (!casoData) {
        setErro("Caso não encontrado ou você não tem permissão para visualizá-lo.");
        return;
      }
      setCaso(casoData);

      // Segunda onda: so o que depende do cliente_id/parceiro_id, que acabaram
      // de chegar no caso.
      const [clienteResp, parceiroResp] = await Promise.all([
        supabase
          .from("clientes")
          .select(
            "id, nome, cpf, data_nascimento, telefone, email, email_secundario, endereco, observacoes, ti_customer_id, usuario_id, usuario:usuario_id(email)",
          )
          .eq("id", casoData.cliente_id)
          .maybeSingle(),
        casoData.parceiro_id
          ? supabase
              .from("usuarios")
              .select("id, nome, email")
              .eq("id", casoData.parceiro_id)
              .maybeSingle()
          : Promise.resolve(null),
      ]);

      if (clienteResp.error) throw clienteResp.error;
      setCliente((clienteResp.data || null) as Cliente | null);

      if (parceiroResp) {
        if (parceiroResp.error) throw parceiroResp.error;
        setParceiro((parceiroResp.data || null) as ParceiroLite | null);
      } else {
        setParceiro(null);
      }

      if (parceirosResp.error) {
        console.error("erro listar parceiros", parceirosResp.error);
      } else {
        setParceirosDisponiveis((parceirosResp.data || []) as Array<ParceiroLite>);
      }

      if (andamentosResp.error) throw andamentosResp.error;
      setAndamentos((andamentosResp.data || []) as Array<Andamento>);

      if (documentosResp.error) throw documentosResp.error;
      setDocumentos((documentosResp.data || []) as Array<Documento>);

      if (!solicResp.error) {
        setSolicitacoes((solicResp.data || []) as Array<SolicitacaoDocumento>);
      }

      if (analisesResp && !analisesResp.error) {
        setAnalises((analisesResp.data || []) as Array<AnaliseTecnica>);
      }

      if (!comentariosResp.error) {
        setComentarios((comentariosResp.data || []) as unknown as Array<ComentarioRow>);
      }

      if (!repassesResp.error) {
        setRepasses((repassesResp.data || []) as Array<Repasse>);
      }

      if (!procAdminResp.error) {
        setProcessosAdmin((procAdminResp.data || []) as Array<ProcessoAdmin>);
      }

      if (!procJudResp.error) {
        setProcessosJudiciais((procJudResp.data || []) as Array<ProcessoJudicial>);
      }

      setProcessosCarregados(!procAdminResp.error && !procJudResp.error);
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      setErro(errObj.message || "Erro ao carregar o caso");
    } finally {
      setLoading(false);
      setRecarregando(false);
      jaCarregouRef.current = true;
    }
  }, [casoId, isInterno]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (erro || !caso || !cliente) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/casos">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Voltar
          </Link>
        </Button>
        <Card>
          <CardContent className="py-12 text-center">
            <AlertCircle className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">{erro || "Caso não encontrado"}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <ClientOnly
      fallback={
        <div className="flex h-96 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <SenhaMeuInssProvider clienteId={cliente.id}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/casos">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Voltar
            </Link>
          </Button>
          {recarregando && (
            <span
              className="flex items-center gap-2 text-xs text-muted-foreground"
              aria-live="polite"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Atualizando…
            </span>
          )}
        </div>

        <CasoHeader
          caso={caso}
          cliente={cliente}
          parceiro={parceiro}
          isInterno={isInterno}
          usuarioId={usuario ? usuario.id : null}
          processosJudiciais={processosJudiciais}
          onChange={carregar}
        />

        {/* Datas que controlam o prazo do caso (#397): entrada, protocolo
            adm, indeferimento + NB e o relógio até o protocolo judicial. */}
        {isInterno && (
          <PainelDatasCaso
            casoId={casoId}
            entradaEm={caso.created_at}
            processosAdmin={processosAdmin}
            processosJudiciais={processosJudiciais}
            podeEditarProcesso={podeEscrever("processos_judiciais", "atualizar")}
            onChange={carregar}
          />
        )}

        {usuario?.tipo === "parceiro" && caso.contato_pedido_em && !caso.contato_cliente && (
          <BannerAutorizacaoContato
            casoId={casoId}
            clienteNome={cliente.nome}
            onRespondido={carregar}
          />
        )}

        <Tabs value={aba} onValueChange={setAba} className="w-full">
          {/* Tabs em uma unica linha com scroll horizontal em telas estreitas.
              Evita o efeito de "linhas quebradas" desorganizadas. */}
          <TabsList className="w-full flex justify-start overflow-x-auto">
            <TabsTrigger value="visao_geral" className="flex items-center gap-1 shrink-0">
              <Activity className="h-4 w-4" />
              <span>Visão geral</span>
            </TabsTrigger>
            <TabsTrigger value="documentos" className="flex items-center gap-1 shrink-0">
              <FileCheck className="h-4 w-4" />
              <span>Documentos</span>
            </TabsTrigger>
            <TabsTrigger value="atividades" className="flex items-center gap-1 shrink-0">
              <ListTodo className="h-4 w-4" />
              <span>{isInterno ? "Atividades" : "Andamentos"}</span>
            </TabsTrigger>
            {isInterno && (
              <TabsTrigger value="analise" className="flex items-center gap-1 shrink-0">
                <FileText className="h-4 w-4" />
                <span>Análise</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="comentarios" className="flex items-center gap-1 shrink-0">
              <MessageSquare className="h-4 w-4" />
              <span>Comentários</span>
            </TabsTrigger>
            {REPASSES_ATIVO && (
              <TabsTrigger value="repasses" className="flex items-center gap-1 shrink-0">
                <DollarSign className="h-4 w-4" />
                <span>Repasses</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="processos" className="flex items-center gap-1 shrink-0">
              <Scale className="h-4 w-4" />
              <span>Processos</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="visao_geral" className="mt-4">
            <TabVisaoGeral
              caso={caso}
              cliente={cliente}
              parceiro={parceiro}
              parceirosDisponiveis={parceirosDisponiveis}
              isInterno={isInterno}
              onChange={carregar}
            />
          </TabsContent>

          <TabsContent value="documentos" className="mt-4">
            <TabDocumentos
              casoId={casoId}
              contatoCliente={caso.contato_cliente}
              tipoBeneficio={caso.tipo_beneficio ?? null}
              documentos={documentos}
              solicitacoes={solicitacoes}
              isInterno={isInterno}
              usuarioId={usuario ? usuario.id : null}
              gdriveFolderId={caso.gdrive_folder_id ?? null}
              gdriveFolderName={caso.gdrive_folder_name ?? null}
              processosAdmin={processosAdmin}
              processosJudiciais={processosJudiciais}
              processosCarregados={processosCarregados}
              focoId={search.foco}
              onChange={carregar}
            />
          </TabsContent>

          <TabsContent value="atividades" className="mt-4">
            <div
              className={
                isInterno ? "grid gap-6 lg:grid-cols-2" : "grid gap-6 grid-cols-1"
              }
            >
              {isInterno && (
                <div className="min-w-0">
                  <CasoTarefasTab casoId={casoId} onChange={carregar} />
                </div>
              )}
              <div className="min-w-0">
                <TabAndamentos
                  casoId={casoId}
                  andamentos={andamentos}
                  setAndamentos={setAndamentos}
                  processosAdmin={processosAdmin}
                  processosJudiciais={processosJudiciais}
                  isInterno={isInterno}
                  temParceiro={caso.parceiro_id !== null}
                  usuarioId={usuario ? usuario.id : null}
                  focoId={search.foco}
                  onChange={carregar}
                />
              </div>
            </div>
          </TabsContent>

          {isInterno && pode("analises:ler") && (
            <TabsContent value="analise" className="mt-4">
              <TabAnaliseTecnica
                casoId={casoId}
                analises={analises}
                usuarioId={usuario ? usuario.id : null}
                onChange={carregar}
              />
            </TabsContent>
          )}

          <TabsContent value="comentarios" className="mt-4">
            <TabComentarios
              casoId={casoId}
              comentarios={comentarios}
              setComentarios={setComentarios}
              usuarioId={usuario ? usuario.id : null}
              temParceiro={caso.parceiro_id !== null}
              parceiro={parceiro}
              focoId={search.foco}
            />
          </TabsContent>

          {REPASSES_ATIVO && (
            <TabsContent value="repasses" className="mt-4">
              <TabRepasses
                casoId={casoId}
                repasses={repasses}
                parceiroId={parceiro ? parceiro.id : null}
                isInterno={isInterno}
                onChange={carregar}
              />
            </TabsContent>
          )}

          <TabsContent value="processos" className="mt-4">
            <TabProcessos
              casoId={casoId}
              cliente={cliente}
              usuarioId={usuario ? usuario.id : null}
              isInterno={isInterno}
              processosAdmin={processosAdmin}
              processosJudiciais={processosJudiciais}
              setProcessosAdmin={setProcessosAdmin}
              setProcessosJudiciais={setProcessosJudiciais}
              focoId={search.foco}
              onChange={carregar}
            />
          </TabsContent>
        </Tabs>
      </div>
      </SenhaMeuInssProvider>
    </ClientOnly>
  );
}

// ===========================================================================
// Cabecalho do caso
// ===========================================================================

// Faixa de identidade no cabeçalho do caso (abaixo das etiquetas): nascimento
// + idade, CPF e senha MEU INSS — os dados que a equipe mais copia no dia a dia,
// pra não precisar entrar na aba Visão geral.
//
// Regras de acesso são as MESMAS da Visão geral:
//   interno  → CPF formatado + copiar; senha revelada pelo olhinho + copiar.
//   parceiro → igual, com o CPF mascarado até o olhinho revelar.
// CPF e senha são as mesmas peças da Visão geral (identidade-cliente.tsx): a
// senha é lida uma vez por visita e as duas telas mostram a mesma.
function IdentidadeClienteLinha(props: { cliente: Cliente; isInterno: boolean }) {
  // acoes de escrita dependem da permissao do vinculo (RBAC), nao do modo interno
  const { pode } = useAuth();
  const { cliente, isInterno } = props;
  const idade = calcularIdade(cliente.data_nascimento);

  // Copia só os dígitos: é o formato que WhatsApp e discador aceitam colado.
  async function copiarTelefone() {
    const tel = (cliente.telefone ?? "").replace(/\D/g, "");
    if (!tel) return;
    await copiarTexto(tel, "Telefone copiado");
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {/* Nascimento + idade */}
      <span className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">Nascimento:</span>
        <span>{formatDate(cliente.data_nascimento)}</span>
        {idade !== null && (
          <span className="text-muted-foreground">({idade} anos)</span>
        )}
      </span>

      {/* CPF */}
      <span className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">CPF:</span>
        <CpfCliente cpf={cliente.cpf} isInterno={isInterno} />
      </span>

      {/* Senha MEU INSS — escondida por padrão; só para quem tem senha_inss:ler
          (financeiro não tem; o parceiro tem e continua vendo como antes) */}
      {pode("senha_inss:ler") && (
        <span className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <KeyRound className="h-3.5 w-3.5" />
            Senha MEU INSS:
          </span>
          <SenhaMeuInss variante="linha" />
        </span>
      )}

      {/* Telefone — só a equipe, mesma regra da Visão geral (o parceiro não vê
          contato do cliente). Sem número cadastrado, nem aparece. */}
      {isInterno && pode("clientes:ler_contato") && cliente.telefone && (
        <span className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Phone className="h-3.5 w-3.5" />
            Telefone:
          </span>
          <span>{formatarTelefone(cliente.telefone)}</span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0"
            onClick={copiarTelefone}
            title="Copiar telefone"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </span>
      )}
    </div>
  );
}

interface CasoHeaderProps {
  caso: Caso;
  cliente: Cliente;
  parceiro: ParceiroLite | null;
  isInterno: boolean;
  usuarioId: string | null;
  processosJudiciais: Array<ProcessoJudicial>;
  onChange: () => void;
}

function CasoHeader(props: CasoHeaderProps) {
  // acoes de escrita dependem da permissao do vinculo (RBAC), nao do modo interno
  const { pode } = useAuth();
  const integracoes = useIntegracoesEscritorio();
  const { caso, cliente, isInterno, usuarioId, processosJudiciais, onChange } = props;
  const [syncingLM, setSyncingLM] = useState(false);

  async function syncLegalmail() {
    // So processos judiciais que ja foram importados do Legalmail
    // (tem legalmail_id populado) sao atualizados.
    const procsComLM = processosJudiciais.filter((p) => !!p.legalmail_id);
    if (procsComLM.length === 0) {
      toast.error(
        "Nenhum processo Legalmail vinculado a este caso. Use 'Buscar no Legalmail' na aba Processos primeiro.",
      );
      return;
    }
    const idprocessos = procsComLM.map((p) => Number(p.legalmail_id)).filter((n) => !isNaN(n));
    if (idprocessos.length === 0) {
      toast.error("Erro ao ler IDs do Legalmail dos processos vinculados.");
      return;
    }
    setSyncingLM(true);
    try {
      const resp = await supabase.functions.invoke("sync-legalmail-caso", {
        body: {
          caso_id: caso.id,
          usuario_id: usuarioId,
          idprocessos: idprocessos,
        },
      });
      if (resp.error) throw resp.error;
      const r = resp.data as {
        processos_criados?: number;
        processos_atualizados?: number;
        movimentacoes_importadas?: number;
        movimentacoes_ja_existentes?: number;
        movimentacoes_ignoradas?: number;
        erros?: Array<{ idprocesso: number; motivo: string }>;
      };
      const pa = r.processos_atualizados || 0;
      const mi = r.movimentacoes_importadas || 0;
      const mj = r.movimentacoes_ja_existentes || 0;
      const mig = r.movimentacoes_ignoradas || 0;
      let msg =
        pa +
        " processo" +
        (pa === 1 ? "" : "s") +
        " atualizado" +
        (pa === 1 ? "" : "s") +
        ". " +
        mi +
        " movimentaç" +
        (mi === 1 ? "ão" : "ões") +
        " nova" +
        (mi === 1 ? "" : "s");
      if (mj > 0) {
        msg += " (" + mj + " já existia" + (mj === 1 ? "" : "m") + ")";
      }
      if (mig > 0) {
        msg +=
          ". " +
          mig +
          " mov" +
          (mig === 1 ? "" : "s") +
          " ignorada" +
          (mig === 1 ? "" : "s") +
          " pela whitelist";
      }
      msg += ".";
      toast.success(msg);
      if (r.erros && r.erros.length > 0) {
        console.warn("erros no sync Legalmail:", r.erros);
        const detalhe = r.erros
          .slice(0, 3)
          .map((e) => "#" + e.idprocesso + ": " + e.motivo)
          .join(" | ");
        const resto = r.erros.length > 3 ? " (+" + (r.erros.length - 3) + ")" : "";
        toast.warning(r.erros.length + " erro(s) durante sync", {
          description: detalhe + resto,
          duration: 15000,
        });
      }
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao sincronizar com Legalmail");
    } finally {
      setSyncingLM(false);
    }
  }

  const cpfFormatado = isInterno ? maskCPF(cliente.cpf) : maskCPFParceiro(cliente.cpf);

  return (
    <Card>
      <CardHeader className="space-y-3">
        {/* Linha 1: nome + CPF do cliente, com menu "..." de acoes a direita.
            Mantem o header limpo - tags ficam isoladas na linha de baixo. */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-xl">{cliente.nome}</CardTitle>
            <CardDescription>
              CPF: {cpfFormatado} - {caso.tipo_beneficio}
            </CardDescription>
          </div>
          {isInterno && pode("casos:editar") && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label="Ações do caso"
                  disabled={syncingLM}
                >
                  {syncingLM ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MoreVertical className="h-4 w-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {integracoes.tem("legalmail") === true && (
                  <DropdownMenuItem
                    onClick={syncLegalmail}
                    disabled={syncingLM}
                    title="Atualizar movimentações dos processos Legalmail vinculados"
                  >
                    {syncingLM && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Sync Legal
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {/* Linha 2: etiquetas do cliente (editáveis pelo interno via popover). */}
        <EtiquetasCliente clienteId={cliente.id} isInterno={isInterno} podeEditar={isInterno && pode("casos:editar")} />
        {/* Linha 3: nascimento/idade, CPF e senha MEU INSS à mão (copiáveis). */}
        <IdentidadeClienteLinha cliente={cliente} isInterno={isInterno} />
      </CardHeader>
    </Card>
  );
}

// Liga/desliga do CONTATO com o cliente neste caso (mestre), na Visão geral.
// Desligado = o cliente não vê este caso no portal nem recebe pedidos/avisos
// (o banco fecha tudo por caso_do_cliente). Caso COM parceiro: a equipe NÃO liga
// direto — PEDE autorização ao parceiro (pedir_autorizacao_contato); ele responde
// na tela do caso dele. Cliente nosso (sem parceiro) liga direto. Os lembretes por
// e-mail são sub-opção, com o contato ligado e havendo e-mail (login OU contato).
function ContatoClienteControle(props: { caso: Caso; clienteId: string; onChange: () => void }) {
  const contato = props.caso.contato_cliente;
  const temParceiro = !!props.caso.parceiro_id;
  const pendente = !!props.caso.contato_pedido_em && !contato;
  const [salvando, setSalvando] = useState(false);
  const [lembrete, setLembrete] = useState<{ tem_email: boolean; recebe: boolean } | null>(null);
  const [salvandoLembrete, setSalvandoLembrete] = useState(false);

  useEffect(() => {
    let vivo = true;
    void supabase.rpc("get_lembrete_cliente_escritorio", { p_cliente_id: props.clienteId }).then(({ data, error }) => {
      if (!vivo || error) return;
      const row = Array.isArray(data) ? data[0] : data;
      setLembrete(row ? { tem_email: row.tem_email === true, recebe: row.recebe === true } : null);
    });
    return () => {
      vivo = false;
    };
  }, [props.clienteId]);

  async function setContatoDireto(v: boolean) {
    setSalvando(true);
    const { error } = await supabase.rpc("set_contato_cliente", { p_caso_id: props.caso.id, p_ativo: v });
    setSalvando(false);
    if (error) {
      toast.error("Não consegui salvar", { description: error.message });
      return;
    }
    toast.success(v ? "Contato com o cliente ligado." : "Contato com o cliente desligado.");
    props.onChange();
  }

  async function pedirAutorizacao(pedir: boolean) {
    setSalvando(true);
    const { error } = await supabase.rpc("pedir_autorizacao_contato", { p_caso_id: props.caso.id, p_pedir: pedir });
    setSalvando(false);
    if (error) {
      toast.error("Não consegui enviar", { description: error.message });
      return;
    }
    toast.success(pedir ? "Pedido de autorização enviado ao parceiro." : "Pedido cancelado.");
    props.onChange();
  }

  async function alternarLembrete(v: boolean) {
    setSalvandoLembrete(true);
    const { error } = await supabase.rpc("set_lembrete_cliente_escritorio", { p_cliente_id: props.clienteId, p_receber: v });
    setSalvandoLembrete(false);
    if (error) {
      toast.error("Não consegui salvar", { description: error.message });
      return;
    }
    setLembrete((e) => (e ? { ...e, recebe: v } : e));
    toast.success(v ? "Lembretes por e-mail ligados para o cliente." : "Lembretes por e-mail desligados para o cliente.");
  }

  return (
    <div className="space-y-2">
      {!temParceiro || contato ? (
        // Cliente nosso, ou já ligado → liga/desliga direto.
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2">
          <div className="min-w-0">
            <div className="text-sm font-medium">Contato com o cliente</div>
            <div className="text-xs text-muted-foreground">
              {contato
                ? "O cliente acompanha pelo portal e recebe pedidos e avisos."
                : "Desligado — o cliente não vê este caso no portal, nem recebe pedidos ou avisos."}
            </div>
          </div>
          <Switch
            checked={contato}
            disabled={salvando}
            onCheckedChange={(v) => void setContatoDireto(v === true)}
            aria-label="Contato com o cliente"
          />
        </div>
      ) : pendente ? (
        // Caso com parceiro, desligado, pedido em aberto.
        <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
          <div className="text-sm font-medium">Contato com o cliente</div>
          <div className="text-xs text-muted-foreground">
            Aguardando a autorização do parceiro — ele responde na tela do caso dele.
          </div>
          <Button size="sm" variant="ghost" className="mt-2" disabled={salvando} onClick={() => void pedirAutorizacao(false)}>
            Cancelar pedido
          </Button>
        </div>
      ) : (
        // Caso com parceiro, desligado, sem pedido → pedir autorização.
        <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
          <div className="text-sm font-medium">Contato com o cliente</div>
          <div className="text-xs text-muted-foreground">
            Desligado. Como o caso tem parceiro, para ligar é preciso a autorização dele.
          </div>
          <Button size="sm" className="mt-2" disabled={salvando} onClick={() => void pedirAutorizacao(true)}>
            Pedir autorização ao parceiro
          </Button>
        </div>
      )}

      {contato && lembrete?.tem_email && (
        <div className="ml-4 flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-3 py-2">
          <div className="min-w-0">
            <div className="text-sm font-medium">Lembretes por e-mail</div>
            <div className="text-xs text-muted-foreground">Avisamos o cliente antes das perícias e audiências.</div>
          </div>
          <Switch
            checked={lembrete.recebe}
            disabled={salvandoLembrete}
            onCheckedChange={(v) => void alternarLembrete(v === true)}
            aria-label="Lembretes por e-mail do cliente"
          />
        </div>
      )}
    </div>
  );
}

// Banner na tela do caso do PARCEIRO: o escritório pediu autorização para entrar
// em contato com o cliente. O parceiro autoriza (liga o contato) ou recusa.
function BannerAutorizacaoContato(props: { casoId: string; clienteNome: string | null; onRespondido: () => void }) {
  const [salvando, setSalvando] = useState<"sim" | "nao" | null>(null);
  async function responder(autoriza: boolean) {
    setSalvando(autoriza ? "sim" : "nao");
    const { error } = await supabase.rpc("responder_autorizacao_contato", {
      p_caso_id: props.casoId,
      p_autoriza: autoriza,
    });
    setSalvando(null);
    if (error) {
      toast.error("Não consegui responder", { description: error.message });
      return;
    }
    toast.success(autoriza ? "Contato autorizado." : "Contato recusado.");
    props.onRespondido();
  }
  return (
    <div className="space-y-2 rounded-lg border border-[var(--gold)]/40 bg-[var(--gold)]/10 p-4">
      <div className="text-sm font-medium">O escritório pede autorização para falar com seu cliente</div>
      <p className="text-sm text-muted-foreground">
        Você autoriza o escritório a entrar em contato com {props.clienteNome ?? "seu cliente"} pelo
        portal — acompanhamento, avisos de perícia e pedidos de documento?
      </p>
      <div className="flex gap-2">
        <Button size="sm" disabled={salvando !== null} onClick={() => void responder(true)}>
          {salvando === "sim" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
          Autorizar
        </Button>
        <Button size="sm" variant="outline" disabled={salvando !== null} onClick={() => void responder(false)}>
          {salvando === "nao" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
          Recusar
        </Button>
      </div>
    </div>
  );
}

// ===========================================================================
// Tab: Visao geral
// ===========================================================================

interface TabVisaoGeralProps {
  caso: Caso;
  cliente: Cliente;
  parceiro: ParceiroLite | null;
  parceirosDisponiveis: Array<ParceiroLite>;
  isInterno: boolean;
  onChange: () => void;
}

function TabVisaoGeral(props: TabVisaoGeralProps) {
  // permissao de excluir cliente vem do vinculo (RBAC), nao do modo interno
  const { pode } = useAuth();
  const tiposBeneficio = useTiposBeneficio();
  const { caso, cliente, parceiro, parceirosDisponiveis, isInterno, onChange } = props;
  const navigate = useNavigate();

  // ---- AlertDialog: confirmar excluir cliente ----
  // Acao destrutiva: apaga cliente + todos os casos vinculados + documentos.
  // RPC backend valida que e interno e cuida do cascade. Frontend apaga
  // tambem o storage depois pra nao deixar lixo.
  const [confExcluirCliente, setConfExcluirCliente] = useState(false);
  const [excluindoCliente, setExcluindoCliente] = useState(false);

  // ---- Dialog: Editar cliente ----
  const [abrirEditCliente, setAbrirEditCliente] = useState(false);
  const [clNome, setClNome] = useState("");
  const [clDataNascimento, setClDataNascimento] = useState("");
  const [clTelefone, setClTelefone] = useState("");
  const [clEmail, setClEmail] = useState("");
  const [clEmailSecundario, setClEmailSecundario] = useState("");
  // Login do portal (usuarios.email) do cliente, carregado ao abrir o dialog.
  // "" = cliente sem acesso. Serve para decidir se mexer no "E-mail" troca o login.
  const [clLoginAtual, setClLoginAtual] = useState("");
  // Diálogo "novo login × secundário": guarda o e-mail digitado até a escolha.
  const [decisaoLogin, setDecisaoLogin] = useState<{ novoEmail: string } | null>(null);
  const [clEndereco, setClEndereco] = useState("");
  const [clObservacoes, setClObservacoes] = useState("");
  // Campo senha no modal de editar cliente. Sempre comeca vazio - se ficar
  // vazio na submissao, NAO mexe na senha atual. Se preenchido, substitui
  // via set_senha_meu_inss (criptografando no banco).
  const [clSenhaMeuInss, setClSenhaMeuInss] = useState("");
  const [clTemSenha, setClTemSenha] = useState(false);
  const [clSalvando, setClSalvando] = useState(false);

  async function abrirDialogCliente() {
    setClNome(cliente.nome);
    setClDataNascimento(cliente.data_nascimento || "");
    setClTelefone(cliente.telefone || "");
    setClEmailSecundario(cliente.email_secundario || "");
    // O "E-mail" edita o LOGIN do portal (usuarios.email), que vem no fetch do
    // cliente — mesma fonte do card, para não divergirem.
    const login = cliente.usuario?.email ?? "";
    setClLoginAtual(login);
    setClEmail(login || cliente.email || "");
    setClEndereco(cliente.endereco || "");
    setClObservacoes(cliente.observacoes || "");
    setClSenhaMeuInss("");
    // Checa se ja tem senha MEU INSS cadastrada (sem revelar a senha).
    try {
      const resp = await supabase.rpc("tem_senha_meu_inss", {
        p_cliente_id: cliente.id,
      });
      setClTemSenha(resp.data === true);
    } catch {
      setClTemSenha(false);
    }
    // Edicao unificada: prefill tambem os dados do caso.
    setCsTipoBeneficio(caso.tipo_beneficio);
    setCsInterno(caso.parceiro_id === null);
    setCsParceiroId(caso.parceiro_id || "");
    setCsFase(caso.fase);
    setCsStatus(caso.status);
    setCsResponsavelId(caso.responsavel_id || "");
    setAbrirEditCliente(true);
  }

  async function salvarCliente() {
    if (!clNome.trim()) {
      toast.error("Nome obrigatório");
      return;
    }
    // Validacoes dos campos de caso so se aplicam ao interno (parceiro nao
    // edita caso aqui).
    if (isInterno) {
      if (!csTipoBeneficio) {
        toast.error("Tipo de benefício obrigatório");
        return;
      }
      if (!csInterno && !csParceiroId) {
        toast.error("Selecione um parceiro indicador ou marque como cliente interno");
        return;
      }
    }
    // O "E-mail" edita o LOGIN do portal. Se mudou E o cliente já tem acesso, a
    // pessoa decide: é o novo login (troca de acesso) ou um e-mail secundário.
    const emailNovo = clEmail.trim().toLowerCase();
    const loginAtual = clLoginAtual.trim().toLowerCase();
    if (clLoginAtual && emailNovo && emailNovo !== loginAtual) {
      setDecisaoLogin({ novoEmail: clEmail.trim() });
      return;
    }
    await aplicarSalvar(true, clEmail.trim() || null);
  }

  // Grava cliente + caso. `incluirEmail=false` quando o login já foi trocado
  // pela edge (ela já atualizou clientes.email). `emailSecundario` pode ser
  // passado explicitamente (o estado é assíncrono no fluxo do diálogo).
  async function aplicarSalvar(
    incluirEmail: boolean,
    emailPrincipal: string | null,
    emailSecundario?: string | null,
  ) {
    const sec = emailSecundario !== undefined ? emailSecundario : clEmailSecundario.trim() || null;
    setClSalvando(true);
    try {
      // Atualiza o caso (edicao unificada cliente + caso) - so interno.
      if (isInterno) {
        const respCaso = await supabase
          .from("casos")
          .update({
            tipo_beneficio: csTipoBeneficio,
            parceiro_id: csInterno ? null : csParceiroId,
            fase: csFase,
            status: csStatus,
            responsavel_id: csResponsavelId || null,
          })
          .eq("id", caso.id)
          .select();
        if (respCaso.error) throw respCaso.error;
      }

      // Campos cadastrais do cliente: parceiro tambem edita (RLS permite
      // pra clientes com caso vinculado). Observacoes so interno mexe.
      const updatePayload: Record<string, string | null> = {
        nome: clNome.trim(),
        data_nascimento: clDataNascimento || null,
        telefone: clTelefone.trim() || null,
        email_secundario: sec,
        endereco: clEndereco.trim() || null,
      };
      if (incluirEmail) updatePayload.email = emailPrincipal;
      if (isInterno) {
        updatePayload.observacoes = clObservacoes.trim() || null;
      }
      const resp = await supabase
        .from("clientes")
        .update(updatePayload)
        .eq("id", cliente.id)
        .select();
      if (resp.error) throw resp.error;
      if (!resp.data || resp.data.length === 0) {
        toast.error("Atualização não foi aplicada. Possível bloqueio de RLS.");
        return;
      }
      // Se preencheu campo de senha, atualiza via RPC criptografada.
      // Campo vazio = manter senha atual intacta (nao mexe). Parceiro usa
      // botao separado pra senha, entao aqui so interno.
      if (isInterno) {
        const senhaNova = clSenhaMeuInss.trim();
        if (senhaNova.length > 0) {
          const senhaResp = await supabase.rpc("set_senha_meu_inss", {
            p_cliente_id: cliente.id,
            p_senha: senhaNova,
          });
          if (senhaResp.error) {
            toast.warning(
              "Cliente atualizado, mas a senha MEU INSS não foi salva: " +
                (senhaResp.error.message || "erro desconhecido"),
            );
          } else {
            toast.success(clTemSenha ? "Senha MEU INSS substituída" : "Senha MEU INSS cadastrada");
            // A senha mudou: cabeçalho e card esquecem a antiga.
            senha.invalidar();
          }
        }
      }
      toast.success(isInterno ? "Cliente e caso atualizados" : "Cliente atualizado");
      setAbrirEditCliente(false);
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar cliente");
    } finally {
      setClSalvando(false);
    }
  }

  // Escolha "novo login": troca a conta de portal e manda link novo (edge),
  // depois grava o resto sem tocar no e-mail (a edge já atualizou clientes.email).
  async function confirmarNovoLogin() {
    if (!decisaoLogin) return;
    const novo = decisaoLogin.novoEmail;
    setClSalvando(true);
    try {
      const resp = await supabase.functions.invoke("trocar-login-cliente", {
        body: { cliente_id: cliente.id, novo_email: novo, redirect_to: `${window.location.origin}/portal` },
      });
      const data = resp.data as { ok?: boolean; error?: string; warning?: string } | null;
      if (resp.error || data?.error || !data?.ok) {
        // Mostra a frase real da function (ex.: "este e-mail já é de outra conta"),
        // não o genérico "Edge Function returned a non-2xx status code".
        throw new Error(await mensagemDaFuncao(resp, "Não consegui trocar o login"));
      }
      setClLoginAtual(novo);
      if (data.warning) toast.warning(data.warning);
      else toast.success("Login trocado — link de acesso enviado ao novo e-mail");
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Não consegui trocar o login");
      setClSalvando(false);
      return;
    }
    setClSalvando(false);
    setDecisaoLogin(null);
    await aplicarSalvar(false, null);
  }

  // Escolha "e-mail secundário": o digitado vira contato; o login fica como está.
  async function confirmarSecundario() {
    if (!decisaoLogin) return;
    const sec = decisaoLogin.novoEmail;
    setClEmailSecundario(sec);
    setClEmail(clLoginAtual);
    setDecisaoLogin(null);
    await aplicarSalvar(true, clLoginAtual || null, sec);
  }

  // ---- Excluir cliente (interno only, destrutivo) ----
  // Fluxo:
  //   1) Chama RPC excluir_cliente -> retorna lista de storage_paths.
  //   2) Apaga arquivos do bucket Storage (pra nao deixar lixo).
  //   3) Toast + navega pra home (/casos).
  // Nao da rollback do storage se RPC falhar (passo 1 acontece em transacao
  // no banco). Se passo 2 falhar, no banco ja sumiu, so deixa arquivo orfao.
  async function excluirCliente() {
    if (!isInterno) return;
    setExcluindoCliente(true);
    try {
      const rpcResp = await supabase.rpc("excluir_cliente", {
        p_cliente_id: cliente.id,
      });
      if (rpcResp.error) throw rpcResp.error;

      // RPC retorna array de paths. Apaga do storage.
      const paths = (rpcResp.data as string[] | null) ?? [];
      if (paths.length > 0) {
        const remResp = await supabase.storage.from("documentos").remove(paths);
        if (remResp.error) {
          // Banco ja apagado - so deixa warning sobre lixo no storage.
          console.warn("Cliente excluido, mas arquivos do storage falharam:", remResp.error);
        }
      }

      toast.success("Cliente e dados vinculados excluídos.");
      setConfExcluirCliente(false);
      setAbrirEditCliente(false);
      navigate({ to: "/casos" });
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao excluir cliente");
    } finally {
      setExcluindoCliente(false);
    }
  }

  // Senha MEU INSS: lida uma vez por visita e dividida com o cabeçalho
  // (identidade-cliente.tsx). Quem troca a senha aqui chama senha.invalidar().
  const senha = useSenhaMeuInss();

  // ---- Dialog: Alterar senha MEU INSS (parceiro, write-only) ----
  // Parceiro escreve mas nao le. Mesmo fluxo do interno usaria, mas
  // parceiro tem UI separada e simplificada (sem opcao de visualizar).
  const [abrirSenhaParc, setAbrirSenhaParc] = useState(false);
  const [senhaParcValor, setSenhaParcValor] = useState("");
  const [senhaParcSalvando, setSenhaParcSalvando] = useState(false);
  const [senhaParcTemSenha, setSenhaParcTemSenha] = useState(false);

  // ---- Pedido de troca da senha ao parceiro (card #305) ----
  // Um pedido aberto por CLIENTE. Interno pede (prazo + motivo opcional);
  // parceiro vê o aviso e informa a nova senha — pelo pedido ou pelo "Alterar",
  // que no banco já cumpre o pedido aberto.
  const [pedidoSenha, setPedidoSenha] = useState<PedidoSenhaAberto | null>(null);
  const [abrirPedirSenha, setAbrirPedirSenha] = useState(false);
  const [prazoPedidoSenha, setPrazoPedidoSenha] = useState("");
  const [motivoPedidoSenha, setMotivoPedidoSenha] = useState("");
  const [enviandoPedidoSenha, setEnviandoPedidoSenha] = useState(false);
  const [informandoSenhaPedido, setInformandoSenhaPedido] = useState(false);
  // Destino do pedido de troca de senha: parceiro (legado) ou cliente (contato).
  const [destinoPedidoSenha, setDestinoPedidoSenha] = useState<"parceiro" | "cliente">("parceiro");

  const recarregarPedidoSenha = useCallback(async () => {
    try {
      setPedidoSenha(await buscarPedidoSenhaAberto(cliente.id));
    } catch (e) {
      // Sem a consulta não dá pra afirmar "sem pedido"; o botão de pedir
      // continua seguro porque o banco devolve o pedido já aberto.
      console.error("pedido de troca de senha:", e);
      setPedidoSenha(null);
    }
  }, [cliente.id]);

  useEffect(() => {
    void recarregarPedidoSenha();
  }, [recarregarPedidoSenha]);

  function abrirDialogPedirSenha(destino: "parceiro" | "cliente") {
    setDestinoPedidoSenha(destino);
    setPrazoPedidoSenha(prazoSugeridoSenha());
    setMotivoPedidoSenha("");
    setAbrirPedirSenha(true);
  }

  async function enviarPedidoSenha() {
    if (enviandoPedidoSenha) return;
    setEnviandoPedidoSenha(true);
    try {
      if (destinoPedidoSenha === "cliente") {
        const r = await pedirTrocaSenhaCliente({
          casoId: caso.id,
          clienteId: cliente.id,
          temLogin: !!cliente.usuario_id,
          prazo: prazoPedidoSenha,
          motivo: motivoPedidoSenha,
        });
        toast.success(
          r.jaExistia
            ? "Já havia um pedido de troca aberto para este cliente."
            : cliente.usuario_id
              ? "Pedido enviado ao cliente — ele troca a senha pelo portal."
              : "Convite enviado ao cliente — ele cria o acesso e troca a senha pelo portal.",
        );
      } else {
        const r = await pedirTrocaSenhaMeuInss({
          casoId: caso.id,
          prazo: prazoPedidoSenha,
          motivo: motivoPedidoSenha,
        });
        toast.success(
          r.jaExistia
            ? "Já havia um pedido de troca aberto para este cliente."
            : "Pedido enviado ao parceiro — você recebe uma tarefa quando ele trocar a senha.",
        );
      }
      setAbrirPedirSenha(false);
      await recarregarPedidoSenha();
    } catch (err) {
      toast.error(
        mensagemErroSenha(err, "Não foi possível enviar o pedido agora. Tente de novo em instantes."),
      );
    } finally {
      setEnviandoPedidoSenha(false);
    }
  }

  async function abrirAlterarSenhaParceiro() {
    setSenhaParcValor("");
    try {
      const resp = await supabase.rpc("tem_senha_meu_inss", {
        p_cliente_id: cliente.id,
      });
      setSenhaParcTemSenha(resp.data === true);
    } catch {
      setSenhaParcTemSenha(false);
    }
    setAbrirSenhaParc(true);
  }

  async function salvarSenhaParceiro() {
    const senhaNova = senhaParcValor.trim();
    if (senhaNova.length === 0) {
      toast.error("Digite a senha pra salvar");
      return;
    }
    setSenhaParcSalvando(true);
    try {
      const resp = await supabase.rpc("set_senha_meu_inss", {
        p_cliente_id: cliente.id,
        p_senha: senhaNova,
      });
      if (resp.error) throw resp.error;
      toast.success(senhaParcTemSenha ? "Senha MEU INSS substituída" : "Senha MEU INSS cadastrada");
      setAbrirSenhaParc(false);
      setSenhaParcValor("");
      // A senha mudou: cabeçalho e card esquecem a antiga.
      senha.invalidar();
      // Havia pedido da equipe? O banco já o cumpriu com esta troca.
      if (pedidoSenha) {
        toast.success("Pedido de troca da equipe concluído.");
        void recarregarPedidoSenha();
      }
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao salvar senha");
    } finally {
      setSenhaParcSalvando(false);
    }
  }

  // ---- Dialog: Editar caso ----
  const [csTipoBeneficio, setCsTipoBeneficio] = useState("");
  const [csInterno, setCsInterno] = useState(true);
  const [csParceiroId, setCsParceiroId] = useState("");
  const [csFase, setCsFase] = useState("");
  const [csStatus, setCsStatus] = useState("");
  const [csResponsavelId, setCsResponsavelId] = useState("");
  // Equipe interna, pra escolher o dono do caso. Carrega uma vez, só pra
  // interno — parceiro não edita caso.
  const [internosCaso, setInternosCaso] = useState<
    Array<{ id: string; nome: string | null; email: string | null }>
  >([]);
  useEffect(() => {
    if (!isInterno || internosCaso.length > 0) return;
    listarInternosAtivos()
      .then(setInternosCaso)
      .catch((e) => console.error("listarInternosAtivos:", e));
  }, [isInterno, internosCaso.length]);

  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">Dados do cliente</CardTitle>
              {/* editar o cliente escreve em `clientes` (policy: casos:editar) */}
              {isInterno && pode("casos:editar") && (
                <Button size="sm" variant="outline" onClick={abrirDialogCliente}>
                  <Pencil className="h-3.5 w-3.5 mr-1" />
                  Editar
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Linha label="Nome" valor={cliente.nome} />
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground min-w-[7rem]">CPF:</span>
              <CpfCliente cpf={cliente.cpf} isInterno={isInterno} className="text-sm" />
            </div>
            <Linha label="Nascimento" valor={formatDate(cliente.data_nascimento)} />
            {isInterno && pode("clientes:ler_contato") && <Linha label="Telefone" valor={formatarTelefone(cliente.telefone) || "-"} />}
            {isInterno && pode("clientes:ler_contato") && (
              <Linha label="E-mail" valor={cliente.usuario?.email ?? cliente.email ?? "-"} />
            )}
            {isInterno && pode("clientes:ler_contato") && cliente.email_secundario && (
              <Linha label="E-mail secundário" valor={cliente.email_secundario} />
            )}
            {isInterno && pode("clientes:ler_contato") && (
              // Senha MEU INSS inline: olhinho revela (RPC com audit) e o copiar ao lado.
              <div className="pt-2 border-t flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground flex items-center gap-1 shrink-0">
                  <KeyRound className="h-3.5 w-3.5" />
                  Senha MEU INSS
                </span>
                <div className="flex items-center gap-1 min-w-0">
                  <SenhaMeuInss variante="card" />
                </div>
              </div>
            )}
            {isInterno && pode("senha_inss:ler") && (pedidoSenha || caso.parceiro_id || caso.contato_cliente) && (
              <div className="flex items-center justify-end gap-2 text-xs">
                {pedidoSenha ? (
                  <span className="flex items-center gap-1 min-w-0 text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-warning" />
                    <span className="truncate">
                      Troca pedida {pedidoSenha.visivel_cliente ? "ao cliente" : "ao parceiro"} em{" "}
                      {formatarBR(pedidoSenha.data_solicitacao, {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })}
                      {pedidoSenha.solicitante?.nome ? ` por ${pedidoSenha.solicitante.nome}` : ""}
                      {pedidoSenha.prazo_at
                        ? ` · prazo ${formatarBR(pedidoSenha.prazo_at, {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })}`
                        : ""}
                    </span>
                  </span>
                ) : caso.contato_cliente ? (
                  // Com contato ligado, pede direto ao cliente (ele troca pelo portal).
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => abrirDialogPedirSenha("cliente")}
                  >
                    <Send className="h-3.5 w-3.5 mr-1" />
                    Pedir troca ao cliente
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => abrirDialogPedirSenha("parceiro")}
                  >
                    <Send className="h-3.5 w-3.5 mr-1" />
                    Pedir troca ao parceiro
                  </Button>
                )}
              </div>
            )}
            {/* O controle aparece só quando o cliente já tem acesso ao portal —
                quem decide isso é a RPC do próprio componente (tem_acesso), que
                devolve null e não renderiza nada quando não há acesso. */}
            {isInterno && pode("casos:editar") && (
              <ContatoClienteControle caso={caso} clienteId={cliente.id} onChange={onChange} />
            )}
            {!isInterno && (
              // Parceiro: a mesma peça da equipe; Alterar continua write-only via dialog.
              <div className="pt-2 border-t flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground flex items-center gap-1 shrink-0">
                  <KeyRound className="h-3.5 w-3.5" />
                  Senha MEU INSS
                </span>
                <div className="flex items-center gap-1 min-w-0">
                  <SenhaMeuInss variante="card" />
                  <Button size="sm" variant="outline" onClick={abrirAlterarSenhaParceiro}>
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    Alterar
                  </Button>
                </div>
              </div>
            )}
            {!isInterno && pedidoSenha && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs space-y-2">
                <p>
                  <strong>A equipe pediu a troca desta senha</strong>
                  {pedidoSenha.prazo_at
                    ? ` — prazo ${formatarBR(pedidoSenha.prazo_at, {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })}`
                    : ""}
                  .
                </p>
                {pedidoSenha.descricao && (
                  <p className="whitespace-pre-wrap text-muted-foreground">{pedidoSenha.descricao}</p>
                )}
                <Button size="sm" onClick={() => setInformandoSenhaPedido(true)}>
                  <KeyRound className="h-3.5 w-3.5 mr-1" />
                  Informar nova senha
                </Button>
              </div>
            )}
            {cliente.observacoes && (
              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground mb-1">Observações</p>
                <p className="text-sm whitespace-pre-wrap">{cliente.observacoes}</p>
              </div>
            )}
          </CardContent>
          <Dialog open={abrirEditCliente} onOpenChange={setAbrirEditCliente}>
            <DialogContent className="max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  {isInterno ? "Editar cliente e caso" : "Editar dados do cliente"}
                </DialogTitle>
                <DialogDescription>
                  {isInterno
                    ? "Dados do cliente e do caso num só lugar. CPF não pode ser alterado (chave única vinculada ao TI)."
                    : "Dados cadastrais do cliente. CPF não pode ser alterado."}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs">Nome</Label>
                  <Input className="uppercase" value={clNome} onChange={(e) => setClNome(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">CPF</Label>
                  <Input value={maskCPF(cliente.cpf)} disabled />
                </div>
                <div>
                  <Label className="text-xs">Data de nascimento</Label>
                  <Input
                    type="date"
                    value={clDataNascimento}
                    onChange={(e) => setClDataNascimento(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Telefone</Label>
                  <TelefoneComPais value={clTelefone} onChange={setClTelefone} />
                </div>
                <div>
                  <Label className="text-xs">E-mail{clLoginAtual ? " (login do portal)" : ""}</Label>
                  <Input
                    type="email"
                    value={clEmail}
                    onChange={(e) => setClEmail(e.target.value)}
                  />
                  {clLoginAtual && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      É o login do cliente e para onde vão as notificações. Ao trocar, você escolhe
                      se é o novo login (com re-envio de acesso) ou um e-mail secundário.
                    </p>
                  )}
                  {clEmailSecundario && (
                    <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 flex-wrap">
                      Secundário: <span className="font-medium break-all">{clEmailSecundario}</span>
                      <button
                        type="button"
                        className="underline hover:text-foreground"
                        onClick={() => setClEmailSecundario("")}
                      >
                        remover
                      </button>
                    </p>
                  )}
                </div>
                <div>
                  <Label className="text-xs">Endereço</Label>
                  <Input
                    value={clEndereco}
                    onChange={(e) => setClEndereco(e.target.value)}
                    placeholder="Rua, número, bairro, cidade/UF"
                  />
                </div>
                {isInterno && pode("casos:editar") && (
                  <div>
                    <Label className="text-xs">Observações</Label>
                    <Textarea
                      rows={3}
                      value={clObservacoes}
                      onChange={(e) => setClObservacoes(e.target.value)}
                    />
                  </div>
                )}

                {isInterno && pode("casos:editar") && (
                  /* ---- Dados do caso (edicao unificada, so interno) ---- */
                  <div className="border-t pt-3 space-y-3">
                    <p className="text-sm font-medium">Dados do caso</p>
                    <div>
                      <Label className="text-xs">Tipo de benefício</Label>
                      <Selecao
                        value={csTipoBeneficio}
                        onChange={setCsTipoBeneficio}
                        opcoes={[
                          // Valor atual fora da lista (ex.: desativado em
                          // Configuracoes ou "a_definir"): mantem visivel.
                          ...(csTipoBeneficio && !tiposBeneficio.includes(csTipoBeneficio)
                            ? [{ value: csTipoBeneficio, label: `${csTipoBeneficio} (atual)` }]
                            : []),
                          ...tiposBeneficio.map((t) => ({ value: t, label: t })),
                        ]}
                      />
                    </div>
                    <div className="flex items-start gap-2">
                      <input
                        id="cl-cs-interno"
                        type="checkbox"
                        checked={csInterno}
                        onChange={(e) => {
                          setCsInterno(e.target.checked);
                          if (e.target.checked) setCsParceiroId("");
                        }}
                        className="h-4 w-4 mt-0.5"
                      />
                      <Label htmlFor="cl-cs-interno" className="text-sm">
                        Cliente interno do escritório (sem parceiro indicador)
                      </Label>
                    </div>
                    {!csInterno && (
                      <div>
                        <Label className="text-xs">Parceiro indicador</Label>
                        <Selecao
  value={csParceiroId}
  onChange={setCsParceiroId}
  opcoes={[
    { value: "__vazio__", label: "Nenhum parceiro cadastrado" },
    ...parceirosDisponiveis.map((p) => ({ value: p.id, label: p.nome || p.email || "(sem nome)" })),
  ]}
  placeholder="Selecione um parceiro..."
/>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">Fase</Label>
                        <Selecao
  value={csFase}
  onChange={setCsFase}
  opcoes={[
    ...FASES_CASO.map((f) => ({ value: f.value, label: f.label })),
  ]}
/>
                      </div>
                      <div>
                        <Label className="text-xs">Status</Label>
                        <Selecao
  value={csStatus}
  onChange={setCsStatus}
  opcoes={[
    ...STATUS_CASO.map((s) => ({ value: s.value, label: s.label })),
  ]}
/>
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Responsável pelo caso</Label>
                      <Selecao
  value={csResponsavelId || "sem"}
  onChange={(v) => setCsResponsavelId(v === "sem" ? "" : v)}
  opcoes={[
    { value: "sem", label: "Sem dono definido" },
    ...internosCaso.map((u) => ({ value: u.id, label: u.nome ?? u.email ?? "(sem nome)" })),
  ]}
/>
                      <p className="text-xs text-muted-foreground mt-1">
                        Tarefa automática deste caso (documento do parceiro, publicação, exigência) nasce para essa pessoa. Sem dono, vai para quem já cuida do caso — ou para o padrão do escritório.
                      </p>
                    </div>
                  </div>
                )}

                {isInterno && pode("senha_inss:ler") && (
                  /* Senha MEU INSS - sempre vazio. Vazio = manter, preenchido =
                    substituir via RPC criptografada. Status atual (ja tem ou
                    nao) eh mostrado em texto auxiliar. Parceiro usa botao
                    separado (write-only) pra alterar senha. */
                  <div className="pt-3 border-t">
                    <Label className="text-xs flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5" />
                      Senha MEU INSS{" "}
                      <span className="text-muted-foreground font-normal">
                        ({clTemSenha ? "já cadastrada - será substituída" : "não cadastrada"})
                      </span>
                    </Label>
                    <Input
                      semGerenciadorDeSenha
                      type="password"
                      value={clSenhaMeuInss}
                      onChange={(e) => setClSenhaMeuInss(e.target.value)}
                      placeholder={
                        clTemSenha
                          ? "Deixe vazio pra manter a senha atual"
                          : "Senha do MEU INSS do cliente"
                      }
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Criptografada no banco. Toda escrita e leitura ficam registradas em auditoria.
                    </p>
                  </div>
                )}
              </div>
              <DialogFooter className="sm:justify-between gap-2">
                {/* Excluir vai a esquerda - separacao visual clara da acao
                  primaria (Salvar). Espacamento sm:justify-between joga
                  o destrutivo pra ponta. So quem tem clientes:excluir (admin,
                  desde a migration_rbac_08) - o banco recusa os demais. */}
                {isInterno && pode("clientes:excluir") && (
                  <Button
                    variant="destructive"
                    onClick={() => setConfExcluirCliente(true)}
                    disabled={clSalvando || excluindoCliente}
                    className="sm:mr-auto"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Excluir cliente
                  </Button>
                )}
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    onClick={() => setAbrirEditCliente(false)}
                    disabled={clSalvando}
                  >
                    Cancelar
                  </Button>
                  <Button onClick={salvarCliente} disabled={clSalvando}>
                    {clSalvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Salvar
                  </Button>
                </div>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {/* Trocar o "E-mail" de um cliente com acesso: é o novo login (troca de
            acesso + link novo) ou só um e-mail secundário de contato? */}
          <AlertDialog
            open={decisaoLogin !== null}
            onOpenChange={(o) => {
              if (!o) setDecisaoLogin(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Este e-mail é o novo login do cliente?</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="font-medium break-all">{decisaoLogin?.novoEmail}</span> — quer que
                  vire o <strong>login do portal</strong> (o acesso e as notificações passam para ele, e
                  enviamos um link de acesso ao novo e-mail; o login antigo deixa de funcionar na hora),
                  ou é só um <strong>e-mail secundário</strong> de contato?
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-col sm:flex-row gap-2">
                <AlertDialogCancel disabled={clSalvando}>Cancelar</AlertDialogCancel>
                <Button variant="outline" disabled={clSalvando} onClick={() => void confirmarSecundario()}>
                  É secundário (só contato)
                </Button>
                <Button disabled={clSalvando} onClick={() => void confirmarNovoLogin()}>
                  {clSalvando ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                  Trocar o login
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {/* AlertDialog de confirmacao de exclusao. Acao destrutiva amplia o
            consentimento explicito do usuario - lista o que vai sumir. */}
          {isInterno && pode("clientes:excluir") && (
            <AlertDialog
              open={confExcluirCliente}
              onOpenChange={(o) => {
                if (!excluindoCliente) setConfExcluirCliente(o);
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir {cliente.nome}?</AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2 text-sm">
                      <p>
                        Esta ação é <strong>irreversível</strong>. Será removido:
                      </p>
                      <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                        <li>O cliente e todos os dados cadastrais</li>
                        <li>Todos os casos vinculados</li>
                        <li>Todos os documentos, andamentos e solicitações</li>
                        <li>Conversas, repasses e processos do caso</li>
                        <li>Senha MEU INSS criptografada (se houver)</li>
                      </ul>
                      <p className="text-xs text-muted-foreground">
                        O log de auditoria do acesso a senhas é preservado.
                      </p>
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={excluindoCliente}>Cancelar</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={(e) => {
                      e.preventDefault();
                      excluirCliente();
                    }}
                    disabled={excluindoCliente}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {excluindoCliente && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Sim, excluir tudo
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          {isInterno && pode("casos:editar") && (
            <Dialog
              open={abrirPedirSenha}
              onOpenChange={(o) => !o && !enviandoPedidoSenha && setAbrirPedirSenha(false)}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4" />
                    Pedir troca da senha do Meu INSS
                  </DialogTitle>
                  <DialogDescription>
                    {destinoPedidoSenha === "cliente"
                      ? "O cliente recebe um e-mail (ou um convite ao portal) e troca a senha logado no portal — nunca manda a senha por e-mail. Quando ele trocar, você recebe uma tarefa avisando."
                      : `${parceiro?.nome || "O parceiro"} recebe um e-mail e o pedido nas tarefas dele. Quando ele informar a nova senha, você recebe uma tarefa avisando.`}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="pedido-senha-prazo" className="text-xs">
                      {destinoPedidoSenha === "cliente" ? "Prazo para o cliente" : "Prazo para o parceiro"}
                    </Label>
                    <Input
                      id="pedido-senha-prazo"
                      type="date"
                      value={prazoPedidoSenha}
                      onChange={(e) => setPrazoPedidoSenha(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Sugestão: 3 dias úteis.
                      {destinoPedidoSenha === "cliente" ? "" : " O parceiro recebe lembretes perto do prazo."}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pedido-senha-motivo" className="text-xs">
                      Motivo (opcional — vai no e-mail)
                    </Label>
                    <Textarea
                      id="pedido-senha-motivo"
                      rows={3}
                      value={motivoPedidoSenha}
                      onChange={(e) => setMotivoPedidoSenha(e.target.value)}
                      placeholder="Ex.: a senha cadastrada não entra no Meu INSS."
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="ghost"
                    onClick={() => setAbrirPedirSenha(false)}
                    disabled={enviandoPedidoSenha}
                  >
                    Cancelar
                  </Button>
                  <Button onClick={enviarPedidoSenha} disabled={enviandoPedidoSenha}>
                    {enviandoPedidoSenha && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Enviar pedido
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
          {!isInterno && (
            <CumprirTrocaSenhaDialog
              pedido={
                informandoSenhaPedido && pedidoSenha
                  ? {
                      id: pedidoSenha.id,
                      clienteNome: cliente.nome,
                      descricao: pedidoSenha.descricao,
                      prazoAt: pedidoSenha.prazo_at,
                      solicitanteNome: pedidoSenha.solicitante?.nome ?? null,
                    }
                  : null
              }
              onClose={() => setInformandoSenhaPedido(false)}
              onCumprido={() => {
                setInformandoSenhaPedido(false);
                senha.invalidar();
                void recarregarPedidoSenha();
                onChange();
              }}
            />
          )}
          {!isInterno && (
            // Dialog write-only do parceiro. So input + Salvar.
            <Dialog
              open={abrirSenhaParc}
              onOpenChange={(o) => {
                if (!o) {
                  setAbrirSenhaParc(false);
                  setSenhaParcValor("");
                }
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4" />
                    {senhaParcTemSenha ? "Substituir senha MEU INSS" : "Cadastrar senha MEU INSS"}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-warning bg-warning/10 border border-warning/30 rounded p-2 mt-1">
                    {senhaParcTemSenha
                      ? "Já existe uma senha cadastrada para este cliente. Ao salvar, ela será SUBSTITUÍDA pela nova. Esta ação fica registrada em auditoria."
                      : "A senha será criptografada no banco. Você não poderá consultar depois - apenas substituir. Ação registrada em auditoria."}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs">Nova senha do MEU INSS</Label>
                    <Input
                      semGerenciadorDeSenha
                      type="password"
                      value={senhaParcValor}
                      onChange={(e) => setSenhaParcValor(e.target.value)}
                      placeholder="Senha do MEU INSS do cliente"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAbrirSenhaParc(false);
                      setSenhaParcValor("");
                    }}
                    disabled={senhaParcSalvando}
                  >
                    Cancelar
                  </Button>
                  <Button
                    onClick={salvarSenhaParceiro}
                    disabled={senhaParcSalvando || senhaParcValor.trim().length === 0}
                  >
                    {senhaParcSalvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Salvar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </Card>
      </div>
    </div>
  );
}

// Descricao de andamento com clamp de 3 linhas + "Ler mais". Em vez de
// heuristica por tamanho do texto (falhava com quebras de linha + wrap),
// mede se o paragrafo esta de fato cortado (scrollHeight > clientHeight).
function DescricaoAndamento(props: { texto: string; aberto: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cortada, setCortada] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || props.aberto) return;
    setCortada(el.scrollHeight > el.clientHeight + 1);
  }, [props.texto, props.aberto]);
  return (
    <div className="mt-1">
      <p
        ref={ref}
        className={
          "text-sm whitespace-pre-wrap text-muted-foreground " +
          (props.aberto ? "" : "line-clamp-3")
        }
      >
        {props.texto}
      </p>
      {(cortada || props.aberto) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            props.onToggle();
          }}
          className="mt-1 text-xs underline text-muted-foreground hover:text-foreground"
        >
          {props.aberto ? "Fechar" : "Ler mais"}
        </button>
      )}
    </div>
  );
}

function Linha(props: { label: string; valor: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-xs text-muted-foreground min-w-[7rem]">{props.label}:</span>
      <span className="text-sm">{props.valor}</span>
    </div>
  );
}

// ===========================================================================
// Tab: Andamentos
// ===========================================================================

interface TabAndamentosProps {
  casoId: string;
  andamentos: Array<Andamento>;
  // Setter do pai: o andamento gravado volta na mesma ida e entra na lista na
  // hora; a recarga completa fica so pra conferir (Naira, 2026-09-07).
  setAndamentos: React.Dispatch<React.SetStateAction<Array<Andamento>>>;
  processosAdmin: Array<ProcessoAdmin>;
  processosJudiciais: Array<ProcessoJudicial>;
  isInterno: boolean;
  temParceiro: boolean;
  usuarioId: string | null;
  focoId?: string;
  onChange: () => void;
}

// Valor usado no Select de vinculo de processo.
// Formato: "nenhum" | "admin:<uuid>" | "judicial:<uuid>"
const PROCESSO_NENHUM = "nenhum";

// Card #315: "visível ao parceiro" virou escolha de três, porque lançar um
// andamento ANTIGO visível não pode disparar e-mail de novidade (decisão da
// Naira, 2026-09-18) — e às vezes se quer o contrário: publicar sem avisar.
type AvisoParceiro = "oculto" | "sem_aviso" | "com_aviso";

const AVISO_PARCEIRO_OPCOES: Array<{ valor: AvisoParceiro; rotulo: string }> = [
  { valor: "oculto", rotulo: "Não vê este andamento" },
  { valor: "sem_aviso", rotulo: "Vê, sem aviso" },
  { valor: "com_aviso", rotulo: "Vê e recebe aviso (e-mail)" },
];

/** Quantos dias o instante está no passado (negativo = futuro). */
function diasNoPassado(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
}


function TabAndamentos(props: TabAndamentosProps) {
  // acoes de escrita dependem da permissao do vinculo (RBAC), nao do modo interno
  const { pode } = useAuth();
  // Módulo do portal do cliente ligado? decide se o botão de visibilidade ao
  // cliente aparece nos andamentos (leitura compartilhada por página).
  const integracoesTab = useIntegracoesEscritorio();
  const {
    casoId,
    andamentos,
    setAndamentos,
    processosAdmin,
    processosJudiciais,
    isInterno,
    temParceiro,
    usuarioId,
    focoId,
    onChange,
  } = props;
  const foco = useFocoItem(focoId);
  // Destaque global pra andamentos recém-criados (etapas, dialog novo, etc).
  const { ativos: destaquesAtivos, marcar: marcarDestaque } = useDestaque();
  // States do dialog "Novo andamento"
  // tipoDialogoNovo: null = fechado; "admin" ou "judicial" = aberto com tipo pre-definido
  const [tipoDialogoNovo, setTipoDialogoNovo] = useState<"admin" | "judicial" | null>(null);
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  // Card #315: a data do FATO (publicação/decisão), não a do lançamento. Sem
  // ela, o andamento de um deferimento de julho entrava no topo da lista.
  // Data e hora, por decisão da Naira (2026-09-18).
  const [dataPublicacao, setDataPublicacao] = useState("");
  const [avisoParceiro, setAvisoParceiro] = useState<AvisoParceiro>("com_aviso");
  // Escolha explícita manda: depois que a pessoa mexe no aviso, mudar a data
  // não desfaz o que ela escolheu.
  const avisoTocado = useRef(false);
  const [processoVinculo, setProcessoVinculo] = useState(PROCESSO_NENHUM);
  const [salvando, setSalvando] = useState(false);
  const [togglandoVisId, setTogglandoVisId] = useState<string | null>(null);
  const [togglandoVisClienteId, setTogglandoVisClienteId] = useState<string | null>(null);
  // Confirmação da data (#315): data no futuro ou muito antiga pede um "sim"
  // antes de gravar — a Naira pediu pra avisar, não pra impedir.
  const [confirmacaoData, setConfirmacaoData] = useState<string | null>(null);
  const respostaConfirmacao = useRef<((ok: boolean) => void) | null>(null);

  function confirmarData(motivo: string): Promise<boolean> {
    setConfirmacaoData(motivo);
    return new Promise<boolean>((resolve) => {
      respostaConfirmacao.current = resolve;
    });
  }

  function responderConfirmacao(ok: boolean) {
    setConfirmacaoData(null);
    respostaConfirmacao.current?.(ok);
    respostaConfirmacao.current = null;
  }

  // Alterna a visibilidade do andamento para o parceiro (interno <-> visivel).
  async function toggleVisivelParceiro(a: Andamento) {
    const novo = !a.visivel_parceiro;
    setTogglandoVisId(a.id);
    try {
      const resp = await supabase
        .from("andamentos")
        .update({ visivel_parceiro: novo })
        .eq("id", a.id);
      if (resp.error) throw resp.error;
      // So um booleano mudou: vira na hora na tela. Antes um clique de
      // checkbox custava a recarga inteira do caso.
      setAndamentos((atual) =>
        atual.map((x) => (x.id === a.id ? { ...x, visivel_parceiro: novo } : x)),
      );
      toast.success(
        novo ? "Andamento agora visível ao parceiro" : "Andamento marcado como interno",
      );
      void onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao alterar visibilidade");
    } finally {
      setTogglandoVisId(null);
    }
  }

  // Alterna a visibilidade do andamento para o CLIENTE no portal. A regra por
  // origem (migration 11) já traz as fontes externas visíveis na criação; este
  // botão é o freio manual do escritório — esconder/mostrar um específico.
  async function toggleVisivelCliente(a: Andamento) {
    const novo = !a.visivel_cliente;
    setTogglandoVisClienteId(a.id);
    try {
      const resp = await supabase
        .from("andamentos")
        .update({ visivel_cliente: novo })
        .eq("id", a.id);
      if (resp.error) throw resp.error;
      setAndamentos((atual) =>
        atual.map((x) => (x.id === a.id ? { ...x, visivel_cliente: novo } : x)),
      );
      toast.success(
        novo ? "Andamento agora visível ao cliente" : "Andamento oculto para o cliente",
      );
      void onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao alterar visibilidade");
    } finally {
      setTogglandoVisClienteId(null);
    }
  }

  // States dos accordions (qual processo esta expandido em cada card)
  const [expandidosAdmin, setExpandidosAdmin] = useState<Set<string>>(new Set());
  const [expandidosJud, setExpandidosJud] = useState<Set<string>>(new Set());
  // Accordions especiais "Sem processo" / "Sem vinculo" (1 unico bool cada)
  const [abertoSemProcessoAdmin, setAbertoSemProcessoAdmin] = useState(false);

  // Qual andamento está aberto (expansão inline com texto completo).
  // Apenas UM andamento por vez. Click fora fecha automaticamente.
  const [andamentoAbertoId, setAndamentoAbertoId] = useState<string | null>(null);

  // Movimentações de rotina (classificadas pela IA como 'rotina' — publicação,
  // disponibilização, decurso de prazo etc.) poluem a timeline. Escondidas por
  // padrão; toggle mostra tudo. Só afeta andamentos que a IA marcou 'rotina'.
  const [ocultarRotina, setOcultarRotina] = useState(true);
  const ehRotina = (a: Andamento) =>
    (a.metadata as { ia_relevancia?: string } | null)?.ia_relevancia === "rotina";

  // Busca o teor completo das publicações do caso no DJEN (por nº de processo).
  const [buscandoTeor, setBuscandoTeor] = useState(false);
  async function buscarTeorPublicacoes() {
    setBuscandoTeor(true);
    toast.info("Buscando publicações no Diário (DJEN)…");
    try {
      const { data, error } = await supabase.functions.invoke("sync-djen-caso", {
        body: { caso_id: casoId, usuario_id: usuarioId },
        headers: { "x-region": "sa-east-1" },
      });
      if (error) throw error;
      const r = (data || {}) as { andamentos_criados?: number; erros?: unknown[] };
      const novos = r.andamentos_criados ?? 0;
      if (novos > 0) {
        toast.success(`${novos} publicação${novos === 1 ? "" : "ões"} com teor importada${novos === 1 ? "" : "s"}.`);
        onChange?.();
      } else {
        toast.info("Nenhuma publicação nova no DJEN pra este processo.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Falha ao buscar publicações no DJEN.");
    } finally {
      setBuscandoTeor(false);
    }
  }
  useEffect(() => {
    if (!andamentoAbertoId) return;
    function onDocMouseDown(ev: MouseEvent) {
      const el = document.getElementById("foco-" + andamentoAbertoId);
      if (el && !el.contains(ev.target as Node)) {
        setAndamentoAbertoId(null);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [andamentoAbertoId]);

  // Ao chegar via notificacao (?foco=<andamento>), expande o accordion que
  // contem o andamento pra ele ficar visivel (e o destaque rola ate ele).
  useEffect(() => {
    if (!focoId) return;
    const a = andamentos.find((x) => x.id === focoId);
    if (!a) return;
    if (a.processo_admin_id) {
      setExpandidosAdmin((prev) => new Set(prev).add(a.processo_admin_id!));
    } else if (a.processo_judicial_id) {
      setExpandidosJud((prev) => new Set(prev).add(a.processo_judicial_id!));
    } else if (a.origem === "tramitacao") {
      setAbertoSemProcessoAdmin(true);
    }
  }, [focoId, andamentos]);

  // Multi-select para transferencia de andamentos sem vinculo
  const [selecionadosSemProc, setSelecionadosSemProc] = useState<Set<string>>(new Set());
  const [selecionadosGerais, setSelecionadosGerais] = useState<Set<string>>(new Set());
  // Seleção de andamentos vinculados a processo (dentro de accordions
  // admin/judicial). Permite mover lote entre processos, incluindo
  // entre tipos (admin↔judicial).
  const [selecionadosVinculados, setSelecionadosVinculados] = useState<Set<string>>(new Set());
  const [destinoTransfVinculados, setDestinoTransfVinculados] = useState("");
  const [destinoTransfSemProc, setDestinoTransfSemProc] = useState("");
  const [destinoTransfGerais, setDestinoTransfGerais] = useState("");
  const [transferindo, setTransferindo] = useState(false);

  function toggleAccordionAdmin(processoId: string) {
    setExpandidosAdmin((prev) => {
      const next = new Set(prev);
      if (next.has(processoId)) next.delete(processoId);
      else next.add(processoId);
      return next;
    });
  }
  function toggleAccordionJud(processoId: string) {
    setExpandidosJud((prev) => {
      const next = new Set(prev);
      if (next.has(processoId)) next.delete(processoId);
      else next.add(processoId);
      return next;
    });
  }

  function toggleSelecaoSemProc(id: string) {
    setSelecionadosSemProc((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleSelecaoGerais(id: string) {
    setSelecionadosGerais((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Transfere andamentos selecionados para um processo destino.
  // destino: "admin:<id>" ou "judicial:<id>"
  async function transferirAndamentos(ids: Set<string>, destino: string, onSuccess: () => void) {
    if (ids.size === 0) {
      toast.error("Selecione ao menos um andamento");
      return;
    }
    if (!destino) {
      toast.error("Selecione um processo de destino");
      return;
    }
    let processoAdminId: string | null = null;
    let processoJudicialId: string | null = null;
    if (destino.startsWith("admin:")) {
      processoAdminId = destino.slice("admin:".length);
    } else if (destino.startsWith("judicial:")) {
      processoJudicialId = destino.slice("judicial:".length);
    } else {
      toast.error("Destino inválido");
      return;
    }
    setTransferindo(true);
    try {
      const resp = await supabase
        .from("andamentos")
        .update({
          processo_admin_id: processoAdminId,
          processo_judicial_id: processoJudicialId,
        })
        .in("id", Array.from(ids))
        .select();
      if (resp.error) throw resp.error;
      const n = resp.data?.length || 0;
      if (n === 0) {
        toast.error("Transferência não aplicada. Possível bloqueio de permissão.");
        return;
      }
      toast.success(
        n + " andamento" + (n === 1 ? "" : "s") + " transferido" + (n === 1 ? "" : "s") + ".",
      );
      onSuccess();
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao transferir andamentos");
    } finally {
      setTransferindo(false);
    }
  }

  // States do dialog "Editar andamento"
  const [editando, setEditando] = useState<Andamento | null>(null);
  const [editTitulo, setEditTitulo] = useState("");
  const [editDescricao, setEditDescricao] = useState("");
  const [editDataPublicacao, setEditDataPublicacao] = useState("");
  const [editAvisoParceiro, setEditAvisoParceiro] = useState<AvisoParceiro>("sem_aviso");
  const [editProcessoVinculo, setEditProcessoVinculo] = useState(PROCESSO_NENHUM);
  const [editSalvando, setEditSalvando] = useState(false);

  const totalProcessos = processosAdmin.length + processosJudiciais.length;
  const temProcessos = totalProcessos > 0;
  const processoUnico = totalProcessos === 1;

  // Quando o caso tem apenas 1 processo, retorna o valor do Select
  // ("admin:<id>" ou "judicial:<id>") ja apontando pra ele.
  function valorProcessoUnico(): string {
    if (!processoUnico) return PROCESSO_NENHUM;
    if (processosAdmin.length === 1) return "admin:" + processosAdmin[0].id;
    return "judicial:" + processosJudiciais[0].id;
  }

  function abrirEdicao(a: Andamento) {
    setEditando(a);
    setEditTitulo(a.titulo || "");
    setEditDescricao(a.descricao || "");
    setEditDataPublicacao(
      isoParaInputDateTimeBR(a.data_evento ?? a.created_at ?? null),
    );
    // Na edição o padrão nunca é avisar de novo: quem quer disparar e-mail
    // escolhe. Assim corrigir um título não vira notificação pro parceiro.
    setEditAvisoParceiro(a.visivel_parceiro ? "sem_aviso" : "oculto");
    if (a.processo_admin_id) {
      setEditProcessoVinculo("admin:" + a.processo_admin_id);
    } else if (a.processo_judicial_id) {
      setEditProcessoVinculo("judicial:" + a.processo_judicial_id);
    } else if (processoUnico) {
      // Caso tem 1 processo so e o andamento esta sem vinculo:
      // ja deixa o unico processo pre-selecionado.
      setEditProcessoVinculo(valorProcessoUnico());
    } else {
      setEditProcessoVinculo(PROCESSO_NENHUM);
    }
  }

  function fecharEdicao() {
    setEditando(null);
  }

  async function salvarEdicao() {
    if (!editando) return;
    if (!editTitulo.trim()) {
      toast.error("Título obrigatório");
      return;
    }
    const dataIso = editDataPublicacao
      ? inputDateTimeBRParaIso(editDataPublicacao)
      : (editando.data_evento ?? editando.created_at);
    if (!dataIso) {
      toast.error("Data incorreta", {
        description: "Confira o dia e a hora da publicação.",
      });
      return;
    }
    const dias = diasNoPassado(dataIso);
    if (dias < 0 && !(await confirmarData("Essa data ainda não chegou."))) return;
    if (dias > 730 && !(await confirmarData("Essa data tem mais de dois anos."))) return;

    setEditSalvando(true);
    try {
      let processoAdminId: string | null = null;
      let processoJudicialId: string | null = null;
      if (editProcessoVinculo.startsWith("admin:")) {
        processoAdminId = editProcessoVinculo.slice("admin:".length);
      } else if (editProcessoVinculo.startsWith("judicial:")) {
        processoJudicialId = editProcessoVinculo.slice("judicial:".length);
      }
      const resp = await supabase
        .from("andamentos")
        .update({
          titulo: editTitulo.trim(),
          descricao: editDescricao.trim() || null,
          visivel_parceiro: temParceiro ? editAvisoParceiro !== "oculto" : false,
          data_evento: dataIso,
          processo_admin_id: processoAdminId,
          processo_judicial_id: processoJudicialId,
        })
        .eq("id", editando.id)
        .select();
      if (resp.error) throw resp.error;
      if (!resp.data || resp.data.length === 0) {
        // RLS bloqueou silenciosamente (0 linhas atualizadas)
        toast.error("Atualização não foi aplicada. Possível bloqueio de permissão. Avise o admin.");
        return;
      }
      // E-mail só quando a pessoa escolheu avisar E o parceiro ainda não via o
      // andamento — editar um título não pode virar notificação (#315).
      if (temParceiro && editAvisoParceiro === "com_aviso" && !editando.visivel_parceiro) {
        supabase.functions
          .invoke("notify-novo-andamento", { body: { andamento_id: editando.id } })
          .then((r) => {
            if (r.error) console.warn("notify-novo-andamento:", r.error);
          });
      }
      toast.success("Andamento atualizado");
      fecharEdicao();
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar andamento");
    } finally {
      setEditSalvando(false);
    }
  }

  async function deletarAndamento(a: Andamento) {
    const resumo = (a.titulo || a.descricao || "").slice(0, 60);
    const ok = window.confirm(
      "Tem certeza que deseja excluir este andamento?\n\n" +
        (resumo ? '"' + resumo + '"\n\n' : "") +
        "Essa ação não pode ser desfeita.",
    );
    if (!ok) return;
    try {
      // .select() faz o Postgres retornar as linhas deletadas.
      // Se vier vazio, e porque RLS impediu silenciosamente o DELETE.
      const resp = await supabase.from("andamentos").delete().eq("id", a.id).select();
      if (resp.error) throw resp.error;
      if (!resp.data || resp.data.length === 0) {
        toast.error(
          "Exclusão não foi aplicada. Possível bloqueio de permissão " +
            "(andamento sem dono ou RLS).",
        );
        return;
      }
      setAndamentos((atual) => atual.filter((x) => x.id !== a.id));
      toast.success("Andamento excluído");
      void onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao excluir andamento");
    }
  }

  const listaVisivel = isInterno
    ? andamentos
    : andamentos.filter((a) => a.visivel_parceiro === true);
  // Quantas de rotina existem (pra rotular o toggle) e a lista efetiva.
  const totalRotina = listaVisivel.filter(ehRotina).length;
  const lista =
    ocultarRotina && totalRotina > 0 ? listaVisivel.filter((a) => !ehRotina(a)) : listaVisivel;

  async function adicionar() {
    if (!titulo.trim() || !usuarioId) return;

    // Data do fato (#315). Campo vazio = agora; texto que não vira data é
    // erro explícito, e não um silencioso "hoje".
    const dataIso = dataPublicacao
      ? inputDateTimeBRParaIso(dataPublicacao)
      : new Date().toISOString();
    if (!dataIso) {
      toast.error("Data incorreta", {
        description: "Confira o dia e a hora da publicação.",
      });
      return;
    }
    const dias = diasNoPassado(dataIso);
    if (dias < 0 && !(await confirmarData("Essa data ainda não chegou."))) return;
    if (dias > 730 && !(await confirmarData("Essa data tem mais de dois anos."))) return;

    setSalvando(true);
    try {
      // Interpreta processoVinculo: "nenhum" | "admin:<id>" | "judicial:<id>"
      let processoAdminId: string | null = null;
      let processoJudicialId: string | null = null;
      if (processoVinculo.startsWith("admin:")) {
        processoAdminId = processoVinculo.slice("admin:".length);
      } else if (processoVinculo.startsWith("judicial:")) {
        processoJudicialId = processoVinculo.slice("judicial:".length);
      }

      const visivelFinal = temParceiro ? avisoParceiro !== "oculto" : false;
      const resp = await supabase
        .from("andamentos")
        .insert({
          caso_id: casoId,
          origem: "interno",
          titulo: titulo.trim(),
          descricao: descricao.trim() || null,
          data_evento: dataIso,
          criado_por: usuarioId,
          visivel_parceiro: visivelFinal,
          processo_admin_id: processoAdminId,
          processo_judicial_id: processoJudicialId,
        })
        // Mesma forma que o carregar() usa, pra linha entrar na lista pronta
        // (com o nome do autor) sem esperar a recarga.
        .select("*, autor:criado_por(id, nome)")
        .single();
      if (resp.error) throw resp.error;
      const novoAndamento = resp.data as Andamento | null;
      const novoAndamentoId = novoAndamento?.id;
      if (novoAndamento) {
        // #315: com data do fato, o novo NÃO entra necessariamente no topo —
        // insere e reordena por data_evento, como o carregar() faz.
        setAndamentos((atual) =>
          [novoAndamento, ...atual].sort(
            (x, y) =>
              new Date(y.data_evento ?? y.created_at ?? 0).getTime() -
              new Date(x.data_evento ?? x.created_at ?? 0).getTime(),
          ),
        );
      }
      if (novoAndamentoId) marcarDestaque(novoAndamentoId);

      // Dispara email pro parceiro se andamento visivel. Fire-and-forget.
      // A edge function valida visivel_parceiro=true e parceiro_id antes de
      // realmente enviar - aqui so chamamos sempre que visivel pra simplificar.
      // #315: publicar não é avisar. Lançamento retroativo entra visível sem
      // e-mail (a Naira decidiu que andamento antigo não chega como novidade);
      // quem quer avisar escolhe "Vê e recebe aviso".
      if (visivelFinal && avisoParceiro === "com_aviso" && novoAndamentoId) {
        supabase.functions
          .invoke("notify-novo-andamento", {
            body: { andamento_id: novoAndamentoId },
          })
          .then((r) => {
            if (r.error) console.warn("notify-novo-andamento:", r.error);
          });
      }

      toast.success("Andamento adicionado");
      setTitulo("");
      setDescricao("");
      setDataPublicacao("");
      setAvisoParceiro("com_aviso");
      avisoTocado.current = false;
      setProcessoVinculo(PROCESSO_NENHUM);
      setTipoDialogoNovo(null);
      void onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao adicionar andamento");
    } finally {
      setSalvando(false);
    }
  }

  // Separar andamentos por destino:
  //  - Admin: vinculados a processo administrativo
  //  - Judicial: vinculados a processo judicial
  //  - Notas TI sem vinculo: sub-secao "Sem processo" do card Admin (TI e
  //    administrativo por natureza, mesmo sem processo cadastrado ainda)
  //  - Manuais sem vinculo: card "Andamentos Gerais"
  const andamentosAdmin = lista.filter((a) => a.processo_admin_id !== null);
  const andamentosJud = lista.filter((a) => a.processo_judicial_id !== null);
  const notasTISemVinculo = lista.filter(
    (a) =>
      a.origem === "tramitacao" && a.processo_admin_id === null && a.processo_judicial_id === null,
  );
  const andamentosManuaisSemVinculo = lista.filter(
    (a) =>
      a.origem !== "tramitacao" && a.processo_admin_id === null && a.processo_judicial_id === null,
  );

  // Abre o dialog "Novo andamento" pre-configurado para um tipo
  function abrirNovoTipo(tipo: "admin" | "judicial") {
    setTipoDialogoNovo(tipo);
    setTitulo("");
    setDescricao("");
    setDataPublicacao("");
    setAvisoParceiro("com_aviso");
    avisoTocado.current = false;
    if (tipo === "admin") {
      if (processosAdmin.length === 1) {
        setProcessoVinculo("admin:" + processosAdmin[0].id);
      } else {
        setProcessoVinculo(PROCESSO_NENHUM);
      }
    } else {
      if (processosJudiciais.length === 1) {
        setProcessoVinculo("judicial:" + processosJudiciais[0].id);
      } else {
        setProcessoVinculo(PROCESSO_NENHUM);
      }
    }
  }

  // Abre o dialog "Novo andamento" ja vinculado a UM processo especifico
  // (botao "+ Andamento" no cabecalho de cada card de processo).
  function abrirNovoNoProcesso(tipo: "admin" | "judicial", processoId: string) {
    setTipoDialogoNovo(tipo);
    setTitulo("");
    setDescricao("");
    setDataPublicacao("");
    setAvisoParceiro("com_aviso");
    avisoTocado.current = false;
    setProcessoVinculo((tipo === "admin" ? "admin:" : "judicial:") + processoId);
  }

  // Helper: conteudo interno de um item de andamento (sem o <li> envoltorio).
  // Usado pelo renderItemAndamento e tambem nas sub-secoes com checkbox.
  function renderItemAndamentoInner(a: Andamento) {
    return (
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <Badge variant="outline" className="text-xs">
              {ORIGEM_LABEL[a.origem] || a.origem}
            </Badge>
            {(() => {
              const rel = (a.metadata as { ia_relevancia?: string } | null)?.ia_relevancia;
              if (rel === "urgente") {
                return (
                  <Badge className="text-xs bg-destructive text-destructive-foreground hover:bg-destructive">
                    Urgente
                  </Badge>
                );
              }
              if (rel === "atencao") {
                return <Badge className="text-xs bg-amber-500 text-white hover:bg-amber-500">Atenção</Badge>;
              }
              return null;
            })()}
            <span className="text-xs text-muted-foreground">
              {a.data_evento ? formatDataEvento(a.data_evento) : formatDateTime(a.created_at)}
            </span>
            {/* Quem lançou. Só aparece quando há autor humano — nos
                automáticos o selo de origem (DJEN/DataJud) já diz de onde veio,
                e escrever "desconhecido" nos importados antigos seria ruído. */}
            {a.autor?.nome && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <UserIcon className="h-3 w-3" />
                {a.autor.nome}
              </span>
            )}
            {isInterno && pode("casos:editar") && temParceiro && (
              <Button
                type="button"
                size="sm"
                variant={a.visivel_parceiro ? "secondary" : "outline"}
                className="h-6 px-2 text-xs"
                disabled={togglandoVisId === a.id}
                onClick={() => toggleVisivelParceiro(a)}
                title={
                  a.visivel_parceiro
                    ? "Visível ao parceiro - clique para tornar interno"
                    : "Interno - clique para tornar visível ao parceiro"
                }
              >
                {togglandoVisId === a.id ? (
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                ) : a.visivel_parceiro ? (
                  <Eye className="h-3 w-3 mr-1" />
                ) : (
                  <EyeOff className="h-3 w-3 mr-1" />
                )}
                {a.visivel_parceiro ? "visível parceiro" : "interno"}
              </Button>
            )}
            {isInterno && pode("casos:editar") && integracoesTab.tem("portal_cliente") === true && (
              <Button
                type="button"
                size="sm"
                variant={a.visivel_cliente ? "secondary" : "outline"}
                className="h-6 px-2 text-xs"
                disabled={togglandoVisClienteId === a.id}
                onClick={() => toggleVisivelCliente(a)}
                title={
                  a.visivel_cliente
                    ? "Visível ao cliente no portal — clique para ocultar"
                    : "Oculto para o cliente — clique para mostrar no portal"
                }
              >
                {togglandoVisClienteId === a.id ? (
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                ) : a.visivel_cliente ? (
                  <Eye className="h-3 w-3 mr-1" />
                ) : (
                  <EyeOff className="h-3 w-3 mr-1" />
                )}
                {a.visivel_cliente ? "visível cliente" : "oculto cliente"}
              </Button>
            )}
          </div>
          {isInterno && pode("casos:editar") && (
            <div className="flex items-center gap-1 shrink-0">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                title="Editar andamento"
                onClick={() => abrirEdicao(a)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                title="Excluir andamento"
                onClick={() => deletarAndamento(a)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
        {a.titulo && (
          <p className="text-sm font-medium mt-1">
            {a.origem === "datajud" ? rotuloTituloAndamento(a.titulo) : a.titulo}
          </p>
        )}
        {a.descricao && (
          <DescricaoAndamento
            texto={a.descricao}
            aberto={andamentoAbertoId === a.id}
            onToggle={() =>
              setAndamentoAbertoId(andamentoAbertoId === a.id ? null : a.id)
            }
          />
        )}
        {/* Resumo da IA: explica em linguagem simples o que a movimentação
            significa (movimentos do DataJud vêm só com o título técnico). */}
        {(() => {
          const meta = a.metadata as { ia_resumo?: string } | null;
          return meta?.ia_resumo ? (
            <p className="mt-1 flex items-start gap-1.5 text-xs">
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[var(--gold)]" />
              <span className="italic text-foreground/80">{meta.ia_resumo}</span>
            </p>
          ) : null;
        })()}
      </div>
    );
  }

  // Helper: renderiza um item de andamento (usado nos accordions de processo)
  function renderItemAndamento(a: Andamento) {
    const destacadoGlobal = destaquesAtivos.has(a.id);
    return (
      <li
        key={a.id}
        id={"foco-" + a.id}
        className={
          "border-l-2 border-muted pl-3 py-1 flex gap-2 " +
          (foco === a.id ? DESTAQUE_CLASSE : "") +
          (destacadoGlobal ? " " + DESTAQUE_CLASSE_GLOBAL : "")
        }
      >
        {isInterno && pode("casos:editar") && (
          <input
            type="checkbox"
            checked={selecionadosVinculados.has(a.id)}
            onChange={(e) => {
              setSelecionadosVinculados((prev) => {
                const next = new Set(prev);
                if (e.target.checked) next.add(a.id);
                else next.delete(a.id);
                return next;
              });
            }}
            className="mt-2 shrink-0"
            title="Selecionar pra transferir"
            aria-label="Selecionar pra transferir"
          />
        )}
        <div className="flex-1 min-w-0">{renderItemAndamentoInner(a)}</div>
      </li>
    );
  }

  // Helper: renderiza um accordion de processo (header com chevron + lista de andamentos)
  // Ordena uma lista de processos por hierarquia (raiz primeiro, filhos
  // aninhados depois), retornando o nivel (depth) de cada um pra indentar.
  function ordenarPorHierarquia<T extends { id: string; parent_id: string | null }>(
    lista: Array<T>,
  ): Array<{ item: T; depth: number }> {
    const ids = new Set(lista.map((x) => x.id));
    const filhosPorPai = new Map<string, Array<T>>();
    const raizes: Array<T> = [];
    for (const x of lista) {
      if (x.parent_id && ids.has(x.parent_id)) {
        const arr = filhosPorPai.get(x.parent_id) || [];
        arr.push(x);
        filhosPorPai.set(x.parent_id, arr);
      } else {
        raizes.push(x);
      }
    }
    const out: Array<{ item: T; depth: number }> = [];
    function visita(x: T, depth: number) {
      out.push({ item: x, depth });
      for (const f of filhosPorPai.get(x.id) || []) visita(f, depth + 1);
    }
    for (const r of raizes) visita(r, 0);
    return out;
  }

  function renderAccordion(
    label: string,
    processoId: string,
    ands: Array<Andamento>,
    aberto: boolean,
    onToggle: () => void,
    tipo: "admin" | "judicial",
    depth = 0,
  ) {
    return (
      <div
        key={processoId}
        className="border rounded-md overflow-hidden"
        style={depth > 0 ? { marginLeft: depth * 16 } : undefined}
      >
        <div className="w-full flex items-center justify-between gap-2 p-3 hover:bg-muted/50 transition-colors">
          <button
            type="button"
            onClick={onToggle}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            {aberto ? (
              <ChevronDown className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
            <span className="text-sm font-medium truncate">{label}</span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-muted-foreground">
              {ands.length} andamento{ands.length === 1 ? "" : "s"}
            </span>
            {/* Botao "+ Andamento" por processo - so para a equipe interna. */}
            {isInterno && pode("casos:editar") && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2"
                onClick={() => abrirNovoNoProcesso(tipo, processoId)}
                title="Adicionar andamento a este processo"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="ml-1 hidden sm:inline text-xs">Andamento</span>
              </Button>
            )}
          </div>
        </div>
        {aberto && (
          <div className="border-t p-3">
            {ands.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-2">
                Nenhum andamento registrado para este processo.
              </p>
            ) : (
              // Janela ~3 cards visíveis (com line-clamp-3 cada um fica ~140px);
              // scroll vertical pros demais.
              <ul className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                {ands.map(renderItemAndamento)}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  }

  // Tipo do dialog atualmente aberto (pra filtrar select de processo)
  const isAdminDialog = tipoDialogoNovo === "admin";
  const isJudDialog = tipoDialogoNovo === "judicial";
  const processosDoTipoDialog = isAdminDialog
    ? processosAdmin
    : isJudDialog
      ? processosJudiciais
      : [];
  // Mostrar sempre que há pelo menos 1 processo do tipo (Naira sempre
  // confirma/escolhe a vinculação; permite também escolher "Nenhum").
  const mostrarSelectProcessoDialog = tipoDialogoNovo !== null && processosDoTipoDialog.length >= 1;

  return (
    <div className="space-y-4">
      {/* Bloco "Perícia": mostra, no topo dos andamentos, se o caso tem
          perícia agendada, colorido pela natureza (judicial=violeta,
          INSS/adm=verde). Some quando não há perícia.

          SÓ PARA O PARCEIRO. Pro interno era duplicata: a aba Atividades já
          traz a perícia na seção "Agenda" do CasoTarefasTab, que fica na
          coluna da esquerda — e em tela estreita as colunas empilham, então
          a mesma perícia aparecia duas vezes seguidas. Além de repetir, o
          bloco daqui é só leitura: quem tentava excluir a perícia por ele não
          conseguia, porque o que abre o editor (com o botão Excluir) é o card
          da seção Agenda. O parceiro não vê o CasoTarefasTab, então pra ele
          este bloco continua sendo a única forma de ver a perícia. */}
      {!isInterno && <BlocoPericiaCaso casoId={casoId} />}
      {/* Barra global de transferência (aparece quando há andamentos vinculados
          selecionados em qualquer accordion). Permite mover entre processos do
          mesmo tipo OU entre admin↔judicial. */}
      {isInterno && pode("casos:editar") && selecionadosVinculados.size > 0 && (
        <div className="sticky top-0 z-10 bg-card border rounded-md p-3 flex items-end gap-2 flex-wrap shadow-sm">
          <div className="flex-1 min-w-[200px]">
            <Label className="text-xs">
              Mover {selecionadosVinculados.size} andamento
              {selecionadosVinculados.size === 1 ? "" : "s"} selecionado
              {selecionadosVinculados.size === 1 ? "" : "s"} para
            </Label>
            <Selecao
              value={destinoTransfVinculados}
              onChange={setDestinoTransfVinculados}
              placeholder="Escolha processo de destino..."
              opcoes={[
                ...processosAdmin.map((p) => ({ value: "admin:" + p.id, label: `Admin: ${p.numero_requerimento || "(sem número)"}` })),
                ...processosJudiciais.map((p) => ({ value: "judicial:" + p.id, label: `Judicial: ${p.numero_processo || "(sem número)"}` })),
              ]}
            />
          </div>
          <Button
            size="sm"
            onClick={() =>
              transferirAndamentos(selecionadosVinculados, destinoTransfVinculados, () => {
                setSelecionadosVinculados(new Set());
                setDestinoTransfVinculados("");
              })
            }
            disabled={transferindo || !destinoTransfVinculados}
          >
            {transferindo && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
            Transferir
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelecionadosVinculados(new Set())}
            disabled={transferindo}
          >
            Limpar seleção
          </Button>
        </div>
      )}

      {/* Barra: buscar teor das publicações (interno) + toggle de rotina. */}
      {(isInterno || totalRotina > 0) && (
        <div className="flex items-center justify-between gap-2">
          {isInterno && pode("casos:editar") ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={buscarTeorPublicacoes}
              disabled={buscandoTeor}
              title="Puxa o texto integral das publicações deste processo no Diário (DJEN)"
            >
              {buscandoTeor ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5 mr-1.5" />
              )}
              Buscar publicações
            </Button>
          ) : (
            <span />
          )}
          {totalRotina > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => setOcultarRotina((v) => !v)}
            >
            {ocultarRotina ? (
              <>
                <Eye className="h-3.5 w-3.5 mr-1.5" />
                Mostrar {totalRotina} movimentaç{totalRotina === 1 ? "ão" : "ões"} de rotina
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5 mr-1.5" />
                Ocultar {totalRotina} de rotina
              </>
            )}
            </Button>
          ) : (
            <span />
          )}
        </div>
      )}

      {/* ---- Card Andamentos administrativos ---- */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Andamentos Administrativos</CardTitle>
              <CardDescription>Movimentações vinculadas a processos do INSS.</CardDescription>
            </div>
            {isInterno && pode("casos:editar") && (
              <Button
                size="sm"
                onClick={() => abrirNovoTipo("admin")}
                // Sem `disabled` de propósito. Antes o botão travava quando o
                // caso não tinha processo administrativo — e como o card
                // "Andamentos Gerais" não tem botão próprio e o judicial só
                // aparece havendo processo judicial, um caso sem processo
                // nenhum ficava SEM caminho algum para criar andamento, mesmo
                // já tendo andamentos "Sem processo". O diálogo sempre soube
                // gravar sem vínculo (opção "Nenhum"), e o botão judicial
                // nunca teve essa trava.
                title={
                  processosAdmin.length === 0
                    ? "Novo andamento (ficará sem processo até você vincular)"
                    : "Novo andamento administrativo"
                }
              >
                <Plus className="h-4 w-4 mr-2" />
                Novo
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {processosAdmin.length === 0 && notasTISemVinculo.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">
              Nenhum processo administrativo cadastrado. Cadastre na aba Processos para registrar
              andamentos.
            </p>
          )}
          {(processosAdmin.length > 0 || notasTISemVinculo.length > 0) && (
            <div className="space-y-2">
              {/* Accordion por processo admin, em ordem de hierarquia
                  (principal primeiro, sub-processos aninhados embaixo) */}
              {ordenarPorHierarquia(processosAdmin).map(({ item: p, depth }) => {
                const ands = andamentosAdmin.filter((a) => a.processo_admin_id === p.id);
                const extras = [p.etapa_tipo, p.tipo_beneficio].filter(Boolean);
                const label =
                  "Admin: " +
                  (p.numero_requerimento || "(sem número)") +
                  (extras.length ? " · " + extras.join(" · ") : "");
                return renderAccordion(
                  label,
                  p.id,
                  ands,
                  expandidosAdmin.has(p.id),
                  () => toggleAccordionAdmin(p.id),
                  "admin",
                  depth,
                );
              })}

              {/* Sub-secao "Sem processo" para notas TI sem vinculo */}
              {notasTISemVinculo.length > 0 && (
                <div className="border rounded-md overflow-hidden border-dashed">
                  <button
                    type="button"
                    onClick={() => setAbertoSemProcessoAdmin(!abertoSemProcessoAdmin)}
                    className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {abertoSemProcessoAdmin ? (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      )}
                      <span className="text-sm font-medium truncate">Sem processo</span>
                    </div>
                    <span className="text-xs text-muted-foreground shrink-0">
                      {notasTISemVinculo.length} andamento
                      {notasTISemVinculo.length === 1 ? "" : "s"}
                    </span>
                  </button>
                  {abertoSemProcessoAdmin && (
                    <div className="border-t">
                      {/* Barra de transferencia */}
                      {isInterno && pode("casos:editar") && (
                        <div className="bg-muted/30 p-3 border-b flex items-end gap-2 flex-wrap">
                          <div className="flex-1 min-w-[200px]">
                            <Label className="text-xs">Transferir selecionados para</Label>
                            <Selecao
                              value={destinoTransfSemProc}
                              onChange={setDestinoTransfSemProc}
                              disabled={processosAdmin.length === 0 && processosJudiciais.length === 0}
                              placeholder={
                                processosAdmin.length === 0 && processosJudiciais.length === 0
                                  ? "Nenhum processo cadastrado"
                                  : "Selecione um processo..."
                              }
                              opcoes={[
                ...processosAdmin.map((p) => ({ value: "admin:" + p.id, label: `Admin: ${p.numero_requerimento || "(sem número)"}` })),
                ...processosJudiciais.map((p) => ({ value: "judicial:" + p.id, label: `Judicial: ${p.numero_processo || "(sem número)"}` })),
                              ]}
                            />
                          </div>
                          <Button
                            size="sm"
                            onClick={() =>
                              transferirAndamentos(
                                selecionadosSemProc,
                                destinoTransfSemProc,
                                () => {
                                  setSelecionadosSemProc(new Set());
                                  setDestinoTransfSemProc("");
                                },
                              )
                            }
                            disabled={
                              transferindo ||
                              selecionadosSemProc.size === 0 ||
                              !destinoTransfSemProc
                            }
                          >
                            {transferindo && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                            Transferir ({selecionadosSemProc.size})
                          </Button>
                        </div>
                      )}
                      {/* Lista de andamentos com checkbox */}
                      <ul className="space-y-3 p-3">
                        {notasTISemVinculo.map((a) => (
                          <li
                            key={a.id}
                            id={"foco-" + a.id}
                            className={
                              "border-l-2 border-muted pl-3 py-1 " +
                              (foco === a.id ? DESTAQUE_CLASSE : "")
                            }
                          >
                            <div className="flex items-start gap-2">
                              {isInterno && pode("casos:editar") && (
                                <input
                                  type="checkbox"
                                  checked={selecionadosSemProc.has(a.id)}
                                  onChange={() => toggleSelecaoSemProc(a.id)}
                                  className="h-4 w-4 mt-1 shrink-0"
                                />
                              )}
                              <div className="flex-1 min-w-0">{renderItemAndamentoInner(a)}</div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ---- Card Andamentos judiciais (so se ha processo judicial) ---- */}
      {processosJudiciais.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Andamentos Judiciais</CardTitle>
                <CardDescription>Movimentações vinculadas a processos judiciais.</CardDescription>
              </div>
              {isInterno && pode("casos:editar") && (
                <Button
                  size="sm"
                  onClick={() => abrirNovoTipo("judicial")}
                  title="Novo andamento judicial"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Novo
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {ordenarPorHierarquia(processosJudiciais).map(({ item: p, depth }) => {
                const ands = andamentosJud.filter((a) => a.processo_judicial_id === p.id);
                const label =
                  "Judicial: " +
                  (p.numero_processo || "(sem número)") +
                  (p.etapa_tipo ? " · " + p.etapa_tipo : "");
                return renderAccordion(
                  label,
                  p.id,
                  ands,
                  expandidosJud.has(p.id),
                  () => toggleAccordionJud(p.id),
                  "judicial",
                  depth,
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ---- Card Andamentos Gerais (manuais sem vinculo) ---- */}
      {andamentosManuaisSemVinculo.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Andamentos Gerais</CardTitle>
            <CardDescription>
              Movimentações manuais sem vínculo a processo. Selecione e transfira para um processo,
              ou edite individualmente pelo lápis.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Barra de transferencia */}
            {isInterno && pode("casos:editar") && (processosAdmin.length > 0 || processosJudiciais.length > 0) && (
              <div className="bg-muted/30 p-3 border rounded-md mb-3 flex items-end gap-2 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <Label className="text-xs">Transferir selecionados para</Label>
                  <Selecao
                    value={destinoTransfGerais}
                    onChange={setDestinoTransfGerais}
                    opcoes={[
                      ...processosAdmin.map((p) => ({ value: "admin:" + p.id, label: `Admin: ${p.numero_requerimento || "(sem número)"}` })),
                      ...processosJudiciais.map((p) => ({ value: "judicial:" + p.id, label: `Judicial: ${p.numero_processo || "(sem número)"}` })),
                    ]}
                    placeholder="Selecione um processo..."
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    transferirAndamentos(selecionadosGerais, destinoTransfGerais, () => {
                      setSelecionadosGerais(new Set());
                      setDestinoTransfGerais("");
                    })
                  }
                  disabled={transferindo || selecionadosGerais.size === 0 || !destinoTransfGerais}
                >
                  {transferindo && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                  Transferir ({selecionadosGerais.size})
                </Button>
              </div>
            )}
            <ul className="space-y-3">
              {andamentosManuaisSemVinculo.map((a) => (
                <li
                  key={a.id}
                  id={"foco-" + a.id}
                  className={
                    "border-l-2 border-muted pl-3 py-1 " + (foco === a.id ? DESTAQUE_CLASSE : "")
                  }
                >
                  <div className="flex items-start gap-2">
                    {isInterno && pode("casos:editar") && (
                      <input
                        type="checkbox"
                        checked={selecionadosGerais.has(a.id)}
                        onChange={() => toggleSelecaoGerais(a.id)}
                        className="h-4 w-4 mt-1 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">{renderItemAndamentoInner(a)}</div>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* ---- Dialog Novo andamento (unificado, controlado por tipoDialogoNovo) ---- */}
      {isInterno && pode("casos:editar") && (
        <Dialog
          open={tipoDialogoNovo !== null}
          onOpenChange={(open) => {
            if (!open) setTipoDialogoNovo(null);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                Novo andamento {isAdminDialog ? "administrativo" : isJudDialog ? "judicial" : ""}
              </DialogTitle>
              <DialogDescription>Registre uma movimentação manual no caso.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Título</Label>
                <Input
                  placeholder="Ex.: Documentos recebidos"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                />
              </div>
              <div>
                <Label className="text-xs">Descrição (opcional)</Label>
                <Textarea
                  rows={4}
                  placeholder="Detalhe da movimentação..."
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </div>
              {/* Sem processo do tipo, o seletor some (não há o que escolher) —
                  então explicamos onde o andamento vai parar, senão parece que
                  faltou preencher um campo. */}
              {tipoDialogoNovo !== null && processosDoTipoDialog.length === 0 && (
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Este caso ainda não tem processo {isAdminDialog ? "administrativo" : "judicial"}{" "}
                  cadastrado. O andamento será criado <strong>sem vínculo</strong> e aparece em
                  “Sem processo”. Depois de cadastrar o processo, dá para transferir por ali
                  mesmo.
                </p>
              )}
              {mostrarSelectProcessoDialog && (
                <div>
                  <Label className="text-xs">Processo</Label>
                  <Selecao
                    value={processoVinculo}
                    onChange={setProcessoVinculo}
                    opcoes={[
                      ...processosAdmin.map((p) => ({ value: "admin:" + p.id, label: `Admin: ${p.numero_requerimento || "(sem número)"}` })),
                      ...processosJudiciais.map((p) => ({ value: "judicial:" + p.id, label: `Judicial: ${p.numero_processo || "(sem número)"}` })),
                    ]}
                    placeholder="Selecione o processo..."
                  />
                </div>
              )}
              <div>
                <Label className="text-xs">Data da publicação</Label>
                <Input
                  type="datetime-local"
                  aria-label="Data da publicação"
                  value={dataPublicacao}
                  onChange={(e) => {
                    setDataPublicacao(e.target.value);
                    // Andamento de outro dia não chega ao parceiro como
                    // novidade (#315): o padrão do aviso acompanha a data.
                    const iso = inputDateTimeBRParaIso(e.target.value);
                    if (iso && temParceiro && !avisoTocado.current) {
                      setAvisoParceiro(diasNoPassado(iso) >= 1 ? "sem_aviso" : "com_aviso");
                    }
                  }}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Quando o fato aconteceu (publicação, decisão, protocolo). Vazio = agora. É por
                  ela que o andamento se coloca na ordem do caso.
                </p>
              </div>
              {temParceiro && (
                <div>
                  <Label className="text-xs">O parceiro indicador</Label>
                  <Selecao
                    value={avisoParceiro}
                    onChange={(v) => {
                      avisoTocado.current = true;
                      setAvisoParceiro(v as AvisoParceiro);
                    }}
                    opcoes={AVISO_PARCEIRO_OPCOES.map((o) => ({ value: o.valor, label: o.rotulo }))}
                    aria-label="O parceiro indicador"
                  />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setTipoDialogoNovo(null)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={adicionar} disabled={salvando}>
                {salvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                Adicionar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Confirmação da data do fato (#315): avisa, não impede. */}
      <AlertDialog
        open={confirmacaoData !== null}
        onOpenChange={(aberto) => {
          if (!aberto) responderConfirmacao(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confere a data?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmacaoData} O andamento entra na ordem do caso por essa data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => responderConfirmacao(false)}>
              Voltar e corrigir
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => responderConfirmacao(true)}>
              Salvar assim mesmo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ---- Dialog Editar andamento ---- */}
      {isInterno && pode("casos:editar") && (
        <Dialog
          open={editando !== null}
          onOpenChange={(open) => {
            if (!open) fecharEdicao();
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Editar andamento</DialogTitle>
              <DialogDescription>
                Altere o conteúdo, vinculação com processo e visibilidade.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Título</Label>
                <Input value={editTitulo} onChange={(e) => setEditTitulo(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Descrição (opcional)</Label>
                <Textarea
                  rows={5}
                  value={editDescricao}
                  onChange={(e) => setEditDescricao(e.target.value)}
                />
              </div>
              {temProcessos && !processoUnico && (
                <div>
                  <Label className="text-xs">Processo (opcional)</Label>
                  <Selecao
                    value={editProcessoVinculo}
                    onChange={setEditProcessoVinculo}
                    opcoes={[
                      ...processosAdmin.map((p) => ({ value: "admin:" + p.id, label: `Admin: ${p.numero_requerimento || "(sem número)"}` })),
                      ...processosJudiciais.map((p) => ({ value: "judicial:" + p.id, label: `Judicial: ${p.numero_processo || "(sem número)"}` })),
                    ]}
                    placeholder="Vincular a um processo..."
                  />
                </div>
              )}
              <div>
                <Label className="text-xs">Data da publicação</Label>
                <Input
                  type="datetime-local"
                  aria-label="Data da publicação"
                  value={editDataPublicacao}
                  onChange={(e) => setEditDataPublicacao(e.target.value)}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Dá para corrigir a data de um andamento automático que veio errado.
                </p>
              </div>
              {temParceiro && (
                <div>
                  <Label className="text-xs">O parceiro indicador</Label>
                  <Selecao
                    value={editAvisoParceiro}
                    onChange={(v) => setEditAvisoParceiro(v as AvisoParceiro)}
                    opcoes={AVISO_PARCEIRO_OPCOES.map((o) => ({ value: o.valor, label: o.rotulo }))}
                    aria-label="O parceiro indicador"
                  />
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={fecharEdicao} disabled={editSalvando}>
                Cancelar
              </Button>
              <Button onClick={salvarEdicao} disabled={editSalvando}>
                {editSalvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                Salvar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ===========================================================================
// Tab: Documentos
// ===========================================================================

interface TabDocumentosProps {
  casoId: string;
  /** Contato com o cliente ligado neste caso: libera o "Pedir ao cliente". */
  contatoCliente: boolean;
  /** Tipo de benefício do caso: sugere o modelo de contrato do ZapSign (#522). */
  tipoBeneficio: string | null;
  documentos: Array<Documento>;
  solicitacoes: Array<SolicitacaoDocumento>;
  // Processos do caso: o pedido ao parceiro precisa dizer de qual frente ele é
  // — é isso que decide a coluna do kanban dele (card #357).
  processosAdmin: Array<ProcessoAdmin>;
  processosJudiciais: Array<ProcessoJudicial>;
  /** false = os SELECTs de processo falharam; não é "caso sem processo". */
  processosCarregados: boolean;
  isInterno: boolean;
  usuarioId: string | null;
  gdriveFolderId: string | null;
  gdriveFolderName: string | null;
  focoId?: string;
  onChange: () => void;
}

function TabDocumentos(props: TabDocumentosProps) {
  const {
    casoId,
    contatoCliente,
    tipoBeneficio,
    documentos,
    solicitacoes,
    isInterno,
    usuarioId,
    gdriveFolderId,
    gdriveFolderName,
    processosAdmin,
    processosJudiciais,
    processosCarregados,
    focoId,
    onChange,
  } = props;
  const foco = useFocoItem(focoId);
  // Usuario logado (usado pelo preview do parceiro para watermark)
  const { usuario, pode, podeEscrever, podeChamar } = useAuth();
  // Assinatura eletrônica (#517): só a equipe interna vê os envios; o botão de
  // enviar aparece onde o escritório tem o ZapSign configurado.
  const integracoesDoc = useIntegracoesEscritorio();
  const assinaturas = useAssinaturasCaso(casoId, isInterno);
  const podeAssinar = isInterno && podeChamar("zapsign-enviar") && integracoesDoc.tem("zapsign") === true;
  const [docParaAssinar, setDocParaAssinar] = useState<Documento | null>(null);
  const [gerandoContrato, setGerandoContrato] = useState(false);
  const docsEmAssinatura = useMemo(
    () => new Set((assinaturas.lista ?? []).filter((a) => EM_CURSO.includes(a.status) && a.documento_id).map((a) => a.documento_id as string)),
    [assinaturas.lista],
  );
  // O PDF que voltou assinado não se envia de novo (gastaria a cota à toa).
  const docsJaAssinados = useMemo(
    () => new Set((assinaturas.lista ?? []).filter((a) => a.documento_assinado_id).map((a) => a.documento_assinado_id as string)),
    [assinaturas.lista],
  );

  // Modal para coletar motivo (dispensa ou atendimento)
  const [acaoAlvo, setAcaoAlvo] = useState<{
    solic: SolicitacaoDocumento;
    novoStatus: string;
  } | null>(null);
  const [comentarioModal, setComentarioModal] = useState("");
  const [salvandoModal, setSalvandoModal] = useState(false);
  // Solicitação pendente sendo editada (só interno).
  const [solicEditando, setSolicEditando] = useState<SolicitacaoDocumento | null>(null);
  // Pedido de troca da senha do Meu INSS: o parceiro cumpre informando a senha.
  const [trocandoSenha, setTrocandoSenha] = useState<SolicitacaoDocumento | null>(null);
  // Upload de arquivo no atendimento
  // Cumprimento aceita VÁRIOS arquivos (pedido dos parceiros, 2026-08-26),
  // cada um com o próprio tipo (Naira, 2026-08-26).
  const [arquivosUpload, setArquivosUpload] = useState<ArquivoCumprimento[]>([]);
  // Nome editavel do arquivo a ser salvo. Pre-preenchido com nomearArquivo
  // (auto-renomeacao baseada no tipo da solicitacao), mas o parceiro pode
  // editar pra dar nome mais descritivo (ex.: "RG_Joao_2024.pdf").
  const [comAnexo, setComAnexo] = useState(false);
  // Estado do accordion "Solicitações cumpridas"
  const [cumpridasAberto, setCumpridasAberto] = useState(false);
  // Preview de documento (parceiro: visualizar sem baixar)
  // Ver sem baixar: o visualizador é compartilhado com a conferência da
  // tarefa (src/components/documentos/visualizador-documento.tsx).
  const {
    aberto: previewDoc,
    carregando: carregandoPreview,
    abrir: abrirPreview,
    fechar: fecharPreview,
  } = useVisualizadorDocumento();
  // Multi-select de documentos para deletar em batch (so interno usa)
  const [docsSelecionados, setDocsSelecionados] = useState<Set<string>>(new Set());
  // Progresso da numeracao em lote (null = nao esta numerando)
  const [numerando, setNumerando] = useState<{ feito: number; total: number } | null>(null);
  // Accordions dos grupos 6, 7, 8 (Laudos medicos, Laudos INSS, Holerites).
  // Por padrao recolhidos para nao poluir a tela quando ha muitos arquivos.
  const [gruposExpandidos, setGruposExpandidos] = useState<Set<number>>(new Set());
  // Pastas (Drive) expandidas na aba Documentos. Vazio = todas fechadas
  // exceto a raiz que abre por default. Usado quando ha pasta_relativa nos
  // documentos.
  const [pastasDocExpandidas, setPastasDocExpandidas] = useState<Set<string>>(new Set([""]));

  function togglePastaDoc(pasta: string) {
    setPastasDocExpandidas((prev) => {
      const next = new Set(prev);
      if (next.has(pasta)) next.delete(pasta);
      else next.add(pasta);
      return next;
    });
  }

  // ---- Importar do Google Drive (interno only) ----
  // O parente abre o Picker e so depois passa os arquivos pro dialog.
  // Isso evita race conditions onde o Picker e o dialog do app brigavam
  // pelo foco durante a interacao.
  const [drivePicked, setDrivePicked] = useState<{
    files: Array<DrivePickedFile>;
    accessToken: string;
  } | null>(null);

  async function handleClickDrive() {
    try {
      const result = await abrirDrivePicker();
      if (result.files.length === 0) return; // cancelou
      setDrivePicked({ files: result.files, accessToken: result.accessToken });
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Erro ao abrir Google Drive";
      toast.error(msg);
    }
  }

  // ---- Vincular / Desvincular / Sincronizar pasta do Drive ----
  const [vinculandoPasta, setVinculandoPasta] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [subindoPendentes, setSubindoPendentes] = useState<{
    feito: number;
    total: number;
  } | null>(null);
  // Auto-check silencioso ao abrir caso: detecta novos e apagados pendentes
  // de sync, aplica renomeados em background. Badge no botão "Sync pasta"
  // mostra a contagem agregada (novos + apagados).
  const [mudancasPendentes, setMudancasPendentes] = useState<{
    novos: number;
    apagados: number;
  } | null>(null);
  // Ids (documentos.id) dos docs cujo gdrive_file_id aponta pra um arquivo
  // que não existe mais no Drive. Alimentado pelo auto-check e pelo sync.
  // Entram na fila do "Subir pendentes" — é o caminho de volta pro Drive
  // quando alguém apagou a pasta lá e o arquivo só sobrou aqui.
  const [sumidosDoDrive, setSumidosDoDrive] = useState<Set<string>>(
    () => new Set(),
  );

  async function handleVincularPasta() {
    setVinculandoPasta(true);
    try {
      const folder = await abrirDrivePickerPasta();
      if (!folder.id) return; // cancelou
      const resp = await supabase
        .from("casos")
        .update({
          gdrive_folder_id: folder.id,
          gdrive_folder_name: folder.name,
          gdrive_vinculado_em: new Date().toISOString(),
          gdrive_vinculado_por: usuarioId,
        })
        .eq("id", casoId);
      if (resp.error) throw resp.error;
      toast.success("Pasta vinculada: " + folder.name);
      onChange();
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Erro ao vincular pasta";
      toast.error(msg);
    } finally {
      setVinculandoPasta(false);
    }
  }

  async function handleDesvincularPasta() {
    if (!confirm("Desvincular pasta do Drive? Arquivos já importados continuam no caso.")) {
      return;
    }
    try {
      const resp = await supabase
        .from("casos")
        .update({
          gdrive_folder_id: null,
          gdrive_folder_name: null,
          gdrive_vinculado_em: null,
          gdrive_vinculado_por: null,
        })
        .eq("id", casoId);
      if (resp.error) throw resp.error;
      toast.success("Pasta desvinculada");
      onChange();
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Erro ao desvincular";
      toast.error(msg);
    }
  }

  // Lote: sobe pro Drive os documentos do caso que não estão lá. Duas
  // origens, mesmo tratamento — baixa do Storage, sobe, grava o id novo:
  //   1. Nunca subiram (gdrive_file_id null) — casos anteriores à Fase 1.
  //   2. Subiram e foram apagados do Drive depois (id aponta pra arquivo
  //      inexistente). O update sobrescreve o id morto pelo novo.
  async function handleSubirPendentesParaDrive() {
    if (!gdriveFolderId) return;
    const pendentes = documentos.filter(
      (d) => !d.gdrive_file_id || sumidosDoDrive.has(d.id),
    );
    if (pendentes.length === 0) {
      toast.success("Nenhum documento pendente — todos já estão no Drive.");
      return;
    }
    setSubindoPendentes({ feito: 0, total: pendentes.length });
    let okCount = 0;
    let errCount = 0;
    const subidosOk: string[] = [];
    try {
      // Pega token uma vez (silencioso se já autorizou). Reusa pra todo o lote.
      await obterAccessToken();
      for (let i = 0; i < pendentes.length; i++) {
        const doc = pendentes[i];
        try {
          // Baixa do Storage
          const dl = await supabase.storage
            .from("documentos")
            .download(doc.storage_path);
          if (dl.error) throw dl.error;
          // Sobe pro Drive
          const gdriveId = await uploadDocumentoDriveSeNecessario(
            dl.data,
            doc.nome_arquivo,
            gdriveFolderId,
          );
          if (gdriveId) {
            await supabase
              .from("documentos")
              .update({ gdrive_file_id: gdriveId })
              .eq("id", doc.id);
            okCount++;
            subidosOk.push(doc.id);
          }
        } catch (err) {
          console.warn(
            "[drive] falha ao subir",
            doc.nome_arquivo,
            err,
          );
          errCount++;
        }
        setSubindoPendentes({ feito: i + 1, total: pendentes.length });
      }
      // Tira da fila o que subiu. O auto-check não re-roda sozinho aqui
      // (documentos.length não mudou), então o estado é ajustado na mão —
      // senão o botão continuaria oferecendo subir o que já foi.
      if (subidosOk.length > 0) {
        // Quantos dos que subiram estavam na fila de "sumiu do Drive".
        // Calculado fora do updater de propósito: updater roda 2x em dev
        // (StrictMode) e um contador lá dentro dobraria.
        const voltaram = subidosOk.filter((id) =>
          sumidosDoDrive.has(id),
        ).length;
        setSumidosDoDrive((atual) => {
          const restantes = new Set(atual);
          for (const id of subidosOk) restantes.delete(id);
          return restantes;
        });
        if (voltaram > 0) {
          setMudancasPendentes((atual) => {
            if (!atual) return atual;
            const apagados = Math.max(0, atual.apagados - voltaram);
            return atual.novos === 0 && apagados === 0
              ? null
              : { ...atual, apagados };
          });
        }
      }
      if (errCount === 0) {
        toast.success(`${okCount} documento(s) sincronizados pro Drive.`);
      } else {
        toast.warning(
          `${okCount} sincronizado(s), ${errCount} falharam. Veja console pra detalhes.`,
        );
      }
      onChange();
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Erro ao sincronizar";
      toast.error(msg);
    } finally {
      setSubindoPendentes(null);
    }
  }

  // Check silencioso: roda em background ao abrir o caso (e quando a pasta
  // ou a lista de documentos muda). Aplica renomeados sozinho e atualiza
  // o badge com novos + apagados. Erros (sem autorização OAuth, rate
  // limit, etc) ficam silenciosos — user pode clicar "Sync pasta" pra ver
  // erro completo.
  useEffect(() => {
    if (!isInterno || !gdriveFolderId || !isGoogleDriveConfigured()) {
      setMudancasPendentes(null);
      setSumidosDoDrive(new Set());
      return;
    }
    let cancelado = false;
    (async () => {
      try {
        const accessToken = await obterAccessToken();
        if (cancelado) return;
        const arquivosDrive = await listarArquivosDaPasta(
          gdriveFolderId,
          accessToken,
        );
        if (cancelado) return;
        const driveById = new Map(arquivosDrive.map((f) => [f.id, f]));

        // Renomeados → aplica silencioso.
        const renomes: Array<{ id: string; novo: string }> = [];
        for (const d of documentos) {
          if (!d.gdrive_file_id) continue;
          const f = driveById.get(d.gdrive_file_id);
          if (!f) continue;
          if (f.name !== d.nome_arquivo) {
            renomes.push({ id: d.id, novo: f.name });
          }
        }
        if (renomes.length > 0) {
          for (const r of renomes) {
            await supabase
              .from("documentos")
              .update({ nome_arquivo: r.novo })
              .eq("id", r.id);
          }
          if (!cancelado) onChange();
        }

        // Conta novos e apagados pra mostrar no badge.
        const idsApp = new Set(
          documentos
            .map((d) => d.gdrive_file_id)
            .filter((id): id is string => !!id),
        );
        const nomesApp = new Set(
          documentos.map((d) => d.nome_arquivo.toLowerCase().trim()),
        );
        const novos = arquivosDrive.filter(
          (f) =>
            !idsApp.has(f.id) && !nomesApp.has(f.name.toLowerCase().trim()),
        ).length;
        const sumidos = documentos.filter(
          (d) => d.gdrive_file_id && !driveById.has(d.gdrive_file_id),
        );
        const apagados = sumidos.length;
        if (!cancelado) {
          setSumidosDoDrive(new Set(sumidos.map((d) => d.id)));
          setMudancasPendentes(
            novos === 0 && apagados === 0 ? null : { novos, apagados },
          );
        }
      } catch {
        // Silencioso: sem toast, sem console.error. User pode clicar
        // "Sync pasta" pra ver o erro completo. Cenários comuns:
        //   - User ainda não autorizou Drive nesta sessão (token expirou)
        //   - Rate limit
        //   - Pasta deletada/sem permissão
        // Não zera sumidosDoDrive: sem listagem do Drive não dá pra saber se
        // eles voltaram, e zerar tiraria a fila do "Subir pendentes" na cara
        // do user por um erro transitório de token.
        if (!cancelado) setMudancasPendentes(null);
      }
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gdriveFolderId, documentos.length, isInterno]);

  async function handleSincronizarPasta() {
    if (!gdriveFolderId) return;
    setSincronizando(true);
    try {
      // 1) Pega access token (silencioso se ja autorizou antes)
      const accessToken = await obterAccessToken();
      // 2) Lista todos os arquivos da pasta no Drive
      const arquivosDrive = await listarArquivosDaPasta(gdriveFolderId, accessToken);

      // Mapa rápido por id pra detectar renomeados e apagados.
      const driveById = new Map(arquivosDrive.map((f) => [f.id, f]));

      // 3) Renomeados: docs no app com gdrive_file_id que ainda existem no
      //    Drive mas com nome diferente → atualiza nome_arquivo no app.
      const renomeados: Array<{ id: string; antigo: string; novo: string }> = [];
      for (const d of documentos) {
        if (!d.gdrive_file_id) continue;
        const f = driveById.get(d.gdrive_file_id);
        if (!f) continue;
        if (f.name !== d.nome_arquivo) {
          renomeados.push({ id: d.id, antigo: d.nome_arquivo, novo: f.name });
        }
      }
      for (const r of renomeados) {
        await supabase
          .from("documentos")
          .update({ nome_arquivo: r.novo })
          .eq("id", r.id);
      }

      // 4) Apagados no Drive: docs no app com gdrive_file_id que NÃO estão
      //    mais na pasta. Pergunta ao user antes de remover do app.
      const apagadosNoDrive = documentos.filter(
        (d) => d.gdrive_file_id && !driveById.has(d.gdrive_file_id),
      );
      let removidos = 0;
      // Ids que continuam só no app depois desta rodada — viram a fila do
      // "Subir pendentes", que devolve os arquivos pro Drive.
      let aindaSumidos: string[] = apagadosNoDrive.map((d) => d.id);
      if (apagadosNoDrive.length > 0) {
        const msg =
          apagadosNoDrive.length +
          " arquivo(s) foram apagados do Drive:\n\n" +
          apagadosNoDrive.map((d) => "• " + d.nome_arquivo).join("\n") +
          "\n\nRemover também do sistema?\n\n" +
          "OK = apaga aqui também.\n" +
          "Cancelar = mantém aqui; use \"Subir pendentes\" pra devolvê-los ao Drive.";
        // Apagar é OUTRA permissão (documentos:excluir): quem só envia sincroniza
        // sem a pergunta. Antes ela aparecia e o banco recusava calado.
        if (podeEscrever("documentos", "excluir") && window.confirm(msg)) {
          const removidosIds = new Set<string>();
          for (const d of apagadosNoDrive) {
            // O supabase-js NÃO lança em erro de RLS: devolve { error }. Contar
            // sem olhar isso fazia a tela dizer "N removido(s)" com zero removido.
            const { error: errStorage } = await supabase.storage
              .from("documentos")
              .remove([d.storage_path]);
            if (errStorage) {
              console.warn("[drive] falha ao remover do storage", d.nome_arquivo, errStorage);
              continue;
            }
            const { error: errLinha } = await supabase.from("documentos").delete().eq("id", d.id);
            if (errLinha) {
              console.warn("[drive] falha ao remover do banco", d.nome_arquivo, errLinha);
              continue;
            }
            removidos++;
            removidosIds.add(d.id);
          }
          aindaSumidos = aindaSumidos.filter((id) => !removidosIds.has(id));
        }
      }

      // 5) Novos: dedupe em 2 níveis (id forte + nome fallback pra legacy).
      const idsImportados = new Set(
        documentos.map((d) => d.gdrive_file_id).filter((id): id is string => !!id),
      );
      const nomesImportados = new Set(documentos.map((d) => d.nome_arquivo.toLowerCase().trim()));
      const novos = arquivosDrive.filter((f) => {
        if (idsImportados.has(f.id)) return false;
        if (nomesImportados.has(f.name.toLowerCase().trim())) return false;
        return true;
      });
      const ignorados = arquivosDrive.length - novos.length;

      // 6) Resumo + ação (abre picker se há novos, refresh sempre).
      const partes: string[] = [];
      if (novos.length > 0) partes.push(novos.length + " novo(s)");
      if (renomeados.length > 0) partes.push(renomeados.length + " renomeado(s)");
      if (removidos > 0) partes.push(removidos + " removido(s)");
      if (ignorados > 0 && partes.length === 0) {
        partes.push(arquivosDrive.length + " arquivo(s) na pasta, tudo já em sincronia");
      }

      if (novos.length > 0) {
        setDrivePicked({ files: novos, accessToken });
      }
      // Recarrega sempre que houve mudança local (renomes/remoções) — vale
      // mesmo quando há novos pendentes pra escolher no picker.
      if (renomeados.length > 0 || removidos > 0) {
        onChange();
      }
      // Limpa badge: o useEffect re-popula no próximo ciclo se ainda há
      // novos não importados (user pode ter fechado o picker sem importar).
      setMudancasPendentes(null);
      // Já a fila de "sumiu do Drive" persiste: quem não foi apagado aqui
      // continua faltando lá, e é isso que o "Subir pendentes" resolve.
      setSumidosDoDrive(new Set(aindaSumidos));
      toast.success(partes.join(" · ") || "Tudo em dia.");
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Erro ao sincronizar pasta";
      toast.error(msg);
    } finally {
      setSincronizando(false);
    }
  }
  const tiposDocImportOptions = TIPOS_DOCUMENTO_OPTIONS;

  async function importarDriveParaCaso(arquivos: Array<DriveImportedFile>): Promise<void> {
    if (!usuarioId) {
      toast.error("Sessão inválida.");
      return;
    }
    let okCount = 0;
    let errCount = 0;
    const tid = toast.loading("Enviando 1 de " + arquivos.length + "…");
    for (let i = 0; i < arquivos.length; i++) {
      const a = arquivos[i];
      toast.loading("Enviando " + (i + 1) + " de " + arquivos.length + "…", { id: tid });
      try {
        const fileName = Date.now() + "_" + sanitizeFileName(a.file.name);
        const storagePath = casoId + "/" + fileName;
        const uploadResp = await supabase.storage.from("documentos").upload(storagePath, a.file, {
          cacheControl: "3600",
          upsert: false,
        });
        if (uploadResp.error) throw uploadResp.error;

        const insertResp = await supabase.from("documentos").insert({
          caso_id: casoId,
          tipo: a.tipo,
          tipo_personalizado: a.tipo === "outro" ? a.tipoPersonalizado.trim() : null,
          nome_arquivo: a.file.name,
          storage_path: storagePath,
          tamanho_bytes: a.file.size,
          uploaded_by: usuarioId,
          // Importados do Drive sao visiveis ao parceiro por default,
          // alinhado com o resto do app.
          visivel_parceiro: true,
          // Salva file_id do Drive pra dedupe no proximo sync da pasta
          gdrive_file_id: a.gdriveFileId,
          // Caminho da subpasta no Drive (ex.: "Diversos"). Vazio = raiz.
          pasta_relativa: a.pastaRelativa || null,
        });
        if (insertResp.error) throw insertResp.error;
        okCount++;
      } catch (err) {
        console.error("Falha ao importar", a.file.name, err);
        errCount++;
      }
    }
    if (okCount > 0) {
      onChange(); // recarrega lista
    }
    if (errCount > 0) {
      toast.error(errCount + " arquivo(s) falharam ao importar.");
    }
    toast.dismiss(tid);
  }

  function toggleGrupoExpandido(g: number) {
    setGruposExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
  }

  function toggleDocSelecionado(id: string) {
    setDocsSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelecionarTodos(listaParaCheck: Array<Documento>) {
    if (docsSelecionados.size === listaParaCheck.length) {
      setDocsSelecionados(new Set());
    } else {
      setDocsSelecionados(new Set(listaParaCheck.map((d) => d.id)));
    }
  }

  // Renomeia arquivo para o nome do tipo solicitado (ex.: CNIS.pdf)
  const listaFiltrada = isInterno
    ? documentos
    : documentos.filter((d) => d.visivel_parceiro === true);

  // Ordenacao:
  //   - Arquivos com prefixo numerico ("01 - RG.pdf") vem primeiro, na
  //     ordem do numero - espelha exatamente a pasta do Drive, que o
  //     escritorio ja organiza manualmente.
  //   - Depois os sem prefixo, ordenados por grupo (categoria). Dentro do
  //     mesmo grupo:
  //       - Grupos 1-8 (categorias estruturadas): alfabetico pelo nome.
  //       - Grupo 9 (Outros): por created_at crescente - preserva a ordem
  //         em que foram uploadados.
  const lista = listaFiltrada.slice().sort((a, b) => {
    const pa = prefixoNumerico(a.nome_arquivo);
    const pb = prefixoNumerico(b.nome_arquivo);
    if (pa !== null && pb !== null) {
      if (pa !== pb) return pa - pb;
      // Mesmo numero (ex.: "17 - X.docx" e "17 - X.pdf"): alfabetico
      return a.nome_arquivo.localeCompare(b.nome_arquivo);
    }
    if (pa !== null) return -1;
    if (pb !== null) return 1;
    const ga = getDocGroup(a.tipo);
    const gb = getDocGroup(b.tipo);
    if (ga !== gb) return ga - gb;
    if (ga === 9) {
      // Outros: ordem de upload (mais antigo primeiro)
      return a.created_at.localeCompare(b.created_at);
    }
    return displayNomeArquivo(a.nome_arquivo).localeCompare(displayNomeArquivo(b.nome_arquivo));
  });

  // Agrupa por pasta_relativa pra mostrar subpastas como secoes separadas.
  // Se nenhum doc tem pasta_relativa setada, retorna 1 grupo unico (flat).
  // Raiz aparece primeiro, depois subpastas em ordem alfabetica.
  const algumDocComPasta = lista.some((d) => d.pasta_relativa);
  const gruposPasta: Array<[string, Array<Documento>]> = algumDocComPasta
    ? (() => {
        const map = new Map<string, Array<Documento>>();
        for (const d of lista) {
          const key = d.pasta_relativa || "";
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push(d);
        }
        return Array.from(map.entries()).sort(([a], [b]) => {
          if (a === "" && b !== "") return -1;
          if (b === "" && a !== "") return 1;
          return a.localeCompare(b);
        });
      })()
    : [["", lista]];

  // Solicitacoes ordenadas: pendentes primeiro, depois atendidas, depois dispensadas
  const ordemStatus: Record<string, number> = {
    pendente: 0,
    atendido: 1,
    dispensado: 2,
  };
  // Parceiro não vê solicitação INTERNA — é o escritório providenciando, não
  // cabe "Cumprir" pra ele (Naira, 2026-08-27). O corte é "não-interna", não
  // "externa": as de exigência (origem template:...) também são dele — o
  // filtro === 'externa' original as escondia sem querer.
  const solicitacoesVisiveis = isInterno
    ? solicitacoes
    : solicitacoes.filter((s) => s.origem !== "interna");

  const solicitacoesOrdenadas = solicitacoesVisiveis.slice().sort((a, b) => {
    const oa = ordemStatus[a.status] !== undefined ? ordemStatus[a.status] : 99;
    const ob = ordemStatus[b.status] !== undefined ? ordemStatus[b.status] : 99;
    if (oa !== ob) return oa - ob;
    return b.data_solicitacao.localeCompare(a.data_solicitacao);
  });

  const totalPendentes = solicitacoesVisiveis.filter((s) => s.status === "pendente").length;

  async function baixar(doc: Documento) {
    try {
      const resp = await supabase.storage.from("documentos").createSignedUrl(doc.storage_path, 60);
      if (resp.error) throw resp.error;
      const url = resp.data ? resp.data.signedUrl : null;
      if (url) {
        // Audit log (LGPD Art. 37) — fire-and-forget.
        supabase
          .rpc("log_acesso_documento", { p_documento_id: doc.id, p_acao: "download" })
          .then(undefined, () => {});
        window.open(url, "_blank");
      }
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao gerar link do documento");
    }
  }

  // Interno autoriza/revoga download do parceiro pra esse doc especifico.
  async function toggleDownloadParceiro(doc: Documento) {
    const novo = !doc.download_parceiro;
    try {
      const resp = await supabase
        .from("documentos")
        .update({ download_parceiro: novo })
        .eq("id", doc.id);
      if (resp.error) throw resp.error;
      toast.success(novo ? "Parceiro pode baixar este doc" : "Parceiro bloqueado de baixar");
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar permissão");
    }
  }

  async function baixarSelecionados() {
    if (docsSelecionados.size === 0) return;
    const alvos = lista.filter((d) => docsSelecionados.has(d.id));
    if (alvos.length === 0) return;
    let okCount = 0;
    let errCount = 0;
    // Lote em serie: sem isto o clique some e a pessoa fica no escuro ate o
    // fim (Naira, 2026-09-07).
    const tid = toast.loading("Preparando 1 de " + alvos.length + "…");
    for (let i = 0; i < alvos.length; i++) {
      const d = alvos[i];
      toast.loading("Preparando " + (i + 1) + " de " + alvos.length + "…", { id: tid });
      try {
        const resp = await supabase.storage.from("documentos").createSignedUrl(d.storage_path, 60);
        if (resp.error) throw resp.error;
        const url = resp.data ? resp.data.signedUrl : null;
        if (url) {
          // Audit log (LGPD Art. 37) — fire-and-forget.
          supabase
            .rpc("log_acesso_documento", { p_documento_id: d.id, p_acao: "download" })
            .then(undefined, () => {});
          window.open(url, "_blank");
          okCount++;
        } else {
          errCount++;
        }
        // pausa curta entre downloads para nao saturar/popup-blocker
        await new Promise((r) => setTimeout(r, 300));
      } catch (err) {
        console.error("erro baixar", d.nome_arquivo, err);
        errCount++;
      }
    }
    toast.dismiss(tid);
    if (okCount > 0) {
      toast.success(
        okCount +
          " download" +
          (okCount === 1 ? "" : "s") +
          " iniciado" +
          (okCount === 1 ? "" : "s"),
      );
    }
    if (errCount > 0) {
      toast.error(
        errCount + " falha" + (errCount === 1 ? "" : "s") + " ao gerar link. Ver console.",
      );
    }
  }

  async function deletarSelecionados() {
    if (docsSelecionados.size === 0) return;
    const alvos = lista.filter((d) => docsSelecionados.has(d.id));
    if (alvos.length === 0) return;
    const ok = window.confirm(
      "Excluir " +
        alvos.length +
        " documento" +
        (alvos.length === 1 ? "" : "s") +
        " selecionado" +
        (alvos.length === 1 ? "" : "s") +
        "?\n\n" +
        "Os arquivos serão removidos do storage e do banco. Essa ação não pode ser desfeita.",
    );
    if (!ok) return;
    let okCount = 0;
    let errCount = 0;
    let driveFailCount = 0;
    const tid = toast.loading("Excluindo 1 de " + alvos.length + "…");
    for (let i = 0; i < alvos.length; i++) {
      const d = alvos[i];
      toast.loading("Excluindo " + (i + 1) + " de " + alvos.length + "…", { id: tid });
      try {
        const storageResp = await supabase.storage.from("documentos").remove([d.storage_path]);
        if (storageResp.error) {
          console.error("Erro storage", d.nome_arquivo, storageResp.error);
        }
        const delResp = await supabase.from("documentos").delete().eq("id", d.id);
        if (delResp.error) throw delResp.error;
        const driveOk = await apagarNoDriveSeNecessario(d);
        if (!driveOk) driveFailCount++;
        okCount++;
      } catch (err) {
        console.error("erro deletar", d.nome_arquivo, err);
        errCount++;
      }
    }
    toast.dismiss(tid);
    if (okCount > 0) {
      toast.success(
        okCount +
          " documento" +
          (okCount === 1 ? "" : "s") +
          " excluído" +
          (okCount === 1 ? "" : "s"),
      );
    }
    if (driveFailCount > 0) {
      toast.warning(
        driveFailCount +
          " não foram pra lixeira do Drive (apague manual lá). Ver console.",
      );
    }
    if (errCount > 0) {
      toast.error(
        errCount + " documento" + (errCount === 1 ? "" : "s") + " falharam. Ver console.",
      );
    }
    setDocsSelecionados(new Set());
    onChange();
  }

  // Propaga delete pro Drive se o doc tem gdrive_file_id. Falha não bloqueia
  // o delete local — app continua sendo fonte de verdade. Toast warning
  // se algum não foi pra lixeira do Drive.
  async function apagarNoDriveSeNecessario(d: Documento): Promise<boolean> {
    if (!d.gdrive_file_id) return true;
    try {
      const token = await obterAccessToken();
      await deletarArquivoDrive(d.gdrive_file_id, token);
      return true;
    } catch (err) {
      console.warn("[drive] falha ao apagar no Drive", d.nome_arquivo, err);
      return false;
    }
  }

  async function deletarDoc(d: Documento) {
    const noDrive = d.gdrive_file_id ? " (e da pasta do Drive)" : "";
    const ok = window.confirm(
      "Tem certeza que deseja deletar o documento '" +
        d.nome_arquivo +
        "'?\n\nEssa ação remove o arquivo do storage" + noDrive + " e o registro do banco, e não pode ser desfeita.",
    );
    if (!ok) return;
    try {
      // 1) Remove arquivo do storage (best effort)
      const storageResp = await supabase.storage.from("documentos").remove([d.storage_path]);
      if (storageResp.error) {
        console.error("Erro ao remover do storage", storageResp.error);
        // segue para deletar o registro mesmo assim
      }
      // 2) Remove registro
      const delResp = await supabase.from("documentos").delete().eq("id", d.id);
      if (delResp.error) throw delResp.error;
      // 3) Apaga no Drive (best-effort)
      const driveOk = await apagarNoDriveSeNecessario(d);
      if (!driveOk) {
        toast.warning(
          "Apagado no app, mas não foi pra lixeira do Drive — apague manual lá.",
        );
      } else {
        toast.success("Documento deletado");
      }
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao deletar documento");
    }
  }

  async function renomearDoc(d: Documento) {
    const novoNome = window.prompt(
      "Renomear documento:",
      d.nome_arquivo,
    );
    if (!novoNome || !novoNome.trim() || novoNome.trim() === d.nome_arquivo) {
      return;
    }
    const nomeFinal = novoNome.trim();
    try {
      // 1) UPDATE no banco
      const { error } = await supabase
        .from("documentos")
        .update({ nome_arquivo: nomeFinal })
        .eq("id", d.id);
      if (error) throw error;
      // 2) Propaga pro Drive (best-effort)
      if (d.gdrive_file_id) {
        try {
          const token = await obterAccessToken();
          await renomearArquivoDrive(d.gdrive_file_id, nomeFinal, token);
        } catch (err) {
          console.warn("[drive] falha ao renomear no Drive", err);
          toast.warning(
            "Renomeado no app, mas não no Drive. Sync pasta na próxima abertura corrige.",
          );
          onChange();
          return;
        }
      }
      toast.success("Renomeado.");
      onChange();
    } catch (err) {
      const msg = (err as { message?: string })?.message || "Falha ao renomear.";
      toast.error(msg);
    }
  }

  // ---- Numerar documentos sem prefixo (interno only) ----
  // Renomeia em lote os documentos da raiz que nao tem prefixo numerico,
  // atribuindo "NN - " na mesma ordem de categoria da lista. Continua a
  // contagem a partir do maior numero ja existente no caso, e propaga o
  // rename pro Drive quando o arquivo esta espelhado la. Docs em subpastas
  // do Drive ficam de fora - a organizacao deles e a da subpasta.
  async function numerarDocumentos() {
    const semNumero = documentos
      .filter((d) => !d.pasta_relativa && prefixoNumerico(d.nome_arquivo) === null)
      .sort((a, b) => {
        const ga = getDocGroup(a.tipo);
        const gb = getDocGroup(b.tipo);
        if (ga !== gb) return ga - gb;
        if (ga === 9) return a.created_at.localeCompare(b.created_at);
        return a.nome_arquivo.localeCompare(b.nome_arquivo);
      });
    if (semNumero.length === 0) {
      toast.info("Todos os documentos já estão numerados.");
      return;
    }
    let proximo = 1;
    for (const d of documentos) {
      const p = prefixoNumerico(d.nome_arquivo);
      if (p !== null && p >= proximo) proximo = p + 1;
    }
    const ok = window.confirm(
      "Numerar " +
        semNumero.length +
        " documento(s) sem número, começando do " +
        String(proximo).padStart(2, "0") +
        ", seguindo a ordem das categorias?\n\nOs arquivos serão renomeados no app e na pasta do Drive.",
    );
    if (!ok) return;
    setNumerando({ feito: 0, total: semNumero.length });
    // Token do Drive obtido uma vez so pro lote inteiro
    let token: string | null = null;
    if (semNumero.some((d) => d.gdrive_file_id)) {
      try {
        token = await obterAccessToken();
      } catch {
        toast.warning(
          "Sem acesso ao Drive agora — renomeando só no app. Renames pendentes lá.",
        );
      }
    }
    let okCount = 0;
    let falhaDrive = 0;
    for (const d of semNumero) {
      const novoNome = String(proximo).padStart(2, "0") + " - " + d.nome_arquivo;
      try {
        const { error } = await supabase
          .from("documentos")
          .update({ nome_arquivo: novoNome })
          .eq("id", d.id);
        if (error) throw error;
        proximo++;
        okCount++;
        if (d.gdrive_file_id && token) {
          try {
            await renomearArquivoDrive(d.gdrive_file_id, novoNome, token);
          } catch (errDrive) {
            console.warn("[drive] falha ao renomear", novoNome, errDrive);
            falhaDrive++;
          }
        }
      } catch (err) {
        console.error("erro ao numerar", d.nome_arquivo, err);
      }
      setNumerando((prev) => (prev ? { ...prev, feito: prev.feito + 1 } : prev));
    }
    setNumerando(null);
    if (okCount > 0) toast.success(okCount + " documento(s) numerado(s).");
    if (falhaDrive > 0) {
      toast.warning(
        falhaDrive + " rename(s) não propagaram pro Drive — renomeie manual lá ou tente de novo.",
      );
    }
    onChange();
  }

  // Excluir de vez. Diferente de "Dispensar" (mantem o registro com status
  // dispensado, visivel no historico): aqui o pedido some. Serve pra pedido
  // criado por engano, que nao deveria constar em lugar nenhum.
  async function excluirSolicitacao(s: SolicitacaoDocumento) {
    const ok = window.confirm(
      `Excluir definitivamente a solicitacao "${s.tipo}"?\n\n` +
        "Some do historico e nao da pra desfazer. Se a ideia e so encerrar o " +
        "pedido, use Revogar — ele fica registrado.",
    );
    if (!ok) return;
    try {
      const del = await supabase
        .from("solicitacoes_documento")
        .delete()
        .eq("id", s.id);
      if (del.error) throw del.error;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
      }
      toast.success("Solicitacao excluida.");
      onChange();
    } catch (err) {
      const e = err as { message?: string };
      toast.error(e.message || "Nao foi possivel excluir.");
    }
  }

  async function atualizarStatusSolic(
    s: SolicitacaoDocumento,
    novoStatus: string,
    comentario?: string,
  ) {
    try {
      const update: {
        status: string;
        data_atendimento?: string | null;
        comentario?: string | null;
      } = { status: novoStatus };
      if (novoStatus === "atendido") {
        update.data_atendimento = new Date().toISOString();
      } else if (novoStatus === "pendente") {
        update.data_atendimento = null;
      }
      if (comentario !== undefined) {
        update.comentario = comentario.trim() || null;
      }
      const resp = await supabase.from("solicitacoes_documento").update(update).eq("id", s.id);
      if (resp.error) throw resp.error;
      // Atualiza o badge de pendentes na sidebar sem esperar o poll.
      window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
      toast.success("Solicitação atualizada");
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar solicitação");
    }
  }

  function abrirAcaoModal(s: SolicitacaoDocumento, novoStatus: string) {
    // Troca da senha do Meu INSS: sem senha nova não há troca — a equipe não
    // marca atendido; o parceiro cumpre no diálogo da senha.
    if (novoStatus === "atendido" && ehPedidoSenhaMeuInss(s.tipo)) {
      if (!isInterno) setTrocandoSenha(s);
      return;
    }
    setAcaoAlvo({ solic: s, novoStatus: novoStatus });
    setComentarioModal(s.comentario || "");
    setArquivosUpload([]);
    // Parceiro SEMPRE cumpre com arquivo. Interno por default sem.
    setComAnexo(!isInterno && novoStatus === "atendido");
  }

  function fecharAcaoModal() {
    setAcaoAlvo(null);
    setComentarioModal("");
    setSalvandoModal(false);
    setArquivosUpload([]);
    setComAnexo(false);
  }

  async function confirmarAcaoModal() {
    if (!acaoAlvo) return;
    if (acaoAlvo.novoStatus === "atendido" && comAnexo && arquivosUpload.length === 0) {
      toast.error("Selecione pelo menos um arquivo para anexar");
      return;
    }
    // Nome obrigatorio em todos os arquivos quando ha upload.
    if (
      acaoAlvo.novoStatus === "atendido" &&
      comAnexo &&
      arquivosUpload.some((a) => !a.nome.trim())
    ) {
      toast.error("Informe o nome de todos os arquivos");
      return;
    }
    // Valida tamanho antes de subir.
    for (const a of arquivosUpload) {
      const erroTamanho = validateFileSize(a.file);
      if (erroTamanho) {
        toast.error(a.file.name + ": " + erroTamanho);
        return;
      }
    }
    if (acaoAlvo.novoStatus === "dispensado" && !comentarioModal.trim()) {
      toast.error("Informe o motivo da revogação");
      return;
    }
    setSalvandoModal(true);
    try {
      // #323: revogar = dispensar com motivo obrigatório, pela RPC (freio no banco).
      if (acaoAlvo.novoStatus === "dispensado") {
        const { error } = await supabase.rpc("revogar_solicitacao", {
          p_id: acaoAlvo.solic.id,
          p_motivo: comentarioModal.trim(),
        });
        if (error) throw error;
        window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
        toast.success("Solicitação revogada");
        onChange();
        fecharAcaoModal();
        return;
      }
      let primeiroDocId: string | null = null;
      let enviados = 0;
      let falhas: ArquivoCumprimento[] = [];

      // Upload + criacao de documento, um por arquivo — lógica compartilhada
      // com o hub /documentos (src/lib/documentos/cumprimento.ts).
      if (acaoAlvo.novoStatus === "atendido" && comAnexo && usuarioId) {
        const r = await subirArquivosCumprimento({
          arquivos: arquivosUpload,
          casoId,
          solicitacaoId: acaoAlvo.solic.id,
          usuarioId,
          isInterno,
        });
        primeiroDocId = r.primeiroDocId;
        enviados = r.enviados;
        falhas = r.falhas;

        // Espelha no Drive se o caso tem pasta vinculada. Não bloqueia o
        // fluxo se falhar — app é fonte de verdade, Drive é espelho.
        // Só interno: o token OAuth é da conta Google do escritório; pro
        // parceiro isso abriria popup de login do Google.
        if (gdriveFolderId && isInterno) {
          for (const criado of r.criados) {
            try {
              const gdriveId = await uploadDocumentoDriveSeNecessario(
                criado.file,
                criado.nome,
                gdriveFolderId,
              );
              if (gdriveId) {
                await supabase
                  .from("documentos")
                  .update({ gdrive_file_id: gdriveId })
                  .eq("id", criado.docId);
              }
            } catch (err) {
              console.warn("[drive] falha ao espelhar no Drive:", err);
              toast.warning(
                "Documento salvo no app, mas falhou ao subir no Drive: " +
                  ((err as { message?: string })?.message ?? "erro desconhecido"),
              );
            }
          }
        }

        if (falhas.length > 0) {
          // Não marca atendido com arquivo faltando: os que falharam ficam na
          // lista pra nova tentativa; os enviados já estão vinculados.
          setArquivosUpload(falhas);
          toast.error(
            enviados +
              " de " +
              (enviados + falhas.length) +
              " arquivo(s) enviados — os que falharam continuam na lista, tente de novo.",
          );
          return;
        }
      }

      // Atualiza solicitacao
      const update: {
        status: string;
        data_atendimento?: string | null;
        comentario?: string | null;
        documento_id?: string | null;
      } = { status: acaoAlvo.novoStatus };
      if (acaoAlvo.novoStatus === "atendido") {
        update.data_atendimento = new Date().toISOString();
      }
      update.comentario = comentarioModal.trim() || null;
      // documento_id (legado, 1:1) aponta pro primeiro arquivo; se uma
      // tentativa anterior já gravou um, mantém.
      if (primeiroDocId && !acaoAlvo.solic.documento_id) {
        update.documento_id = primeiroDocId;
      }
      const resp = await supabase
        .from("solicitacoes_documento")
        .update(update)
        .eq("id", acaoAlvo.solic.id);
      if (resp.error) throw resp.error;
      // Atualiza o badge de pendentes na sidebar sem esperar o poll.
      window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
      // Se quem cumpriu foi o PARCEIRO, avisa o sino da equipe (interno).
      if (usuario?.tipo === "parceiro") {
        notificarEquipe({
          tipo: enviados > 0 ? "documento" : "solicitacao",
          titulo:
            enviados > 1
              ? `${enviados} documentos enviados por ${usuario.nome || "parceiro"}`
              : enviados === 1
                ? `Documento enviado por ${usuario.nome || "parceiro"}`
                : `Solicitação atualizada por ${usuario.nome || "parceiro"}`,
          descricao: acaoAlvo.solic.tipo,
          caso_id: casoId,
          foco_id: primeiroDocId || acaoAlvo.solic.id,
        });
      }
      toast.success(
        enviados > 0
          ? "Solicitação cumprida — " +
              enviados +
              " documento" +
              (enviados > 1 ? "s" : "") +
              " anexado" +
              (enviados > 1 ? "s" : "")
          : "Solicitação atualizada",
      );
      onChange();
      fecharAcaoModal();
    } catch (err) {
      // Erro no update da solicitação: modal fica aberto pra tentar de novo
      // (os documentos já enviados permanecem vinculados).
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar solicitação");
    } finally {
      setSalvandoModal(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* #434: a pasta que o parceiro manda por link fica em cima de tudo — é
          onde os arquivos ainda estão quando o caso parece vazio. */}
      <PastasExternas casoId={casoId} onChange={onChange} />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Documentos do caso</CardTitle>
              <CardDescription>Arquivos anexados a este caso.</CardDescription>
              {/* desvincular grava em `casos` (casos:editar) */}
              {isInterno && podeEscrever("casos") && gdriveFolderId && (
                <div className="mt-1 text-xs text-muted-foreground flex items-center gap-1">
                  <span>Pasta vinculada:</span>
                  <span className="font-medium text-foreground">
                    {gdriveFolderName ?? "(sem nome)"}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleDesvincularPasta}
                    className="h-5 px-1 text-xs text-muted-foreground hover:text-destructive ml-1"
                    title="Desvincular pasta"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isInterno && pode("documentos:enviar") && lista.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={docsSelecionados.size === 0}
                      title={
                        docsSelecionados.size === 0
                          ? "Selecione documentos primeiro"
                          : "Ações nos selecionados"
                      }
                    >
                      <MoreVertical className="h-4 w-4 mr-1" />
                      Ações ({docsSelecionados.size})
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={baixarSelecionados}>
                      <Download className="h-4 w-4 mr-2" />
                      Baixar
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {/* apagar documento é OUTRA permissão (documentos:excluir):
                        o menu abre com documentos:enviar, o item só com esta */}
                    {podeEscrever("documentos", "excluir") && (
                    <DropdownMenuItem
                      onClick={deletarSelecionados}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Excluir
                    </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {/* Numerar documentos sem prefixo (ordem de categoria) */}
              {isInterno && pode("documentos:enviar") &&
                (() => {
                  const semNumeroCount = documentos.filter(
                    (d) => !d.pasta_relativa && prefixoNumerico(d.nome_arquivo) === null,
                  ).length;
                  if (semNumeroCount === 0 && !numerando) return null;
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={numerarDocumentos}
                      disabled={!!numerando}
                      title={`Numerar ${semNumeroCount} documento(s) sem número, na ordem das categorias (renomeia no app e no Drive)`}
                    >
                      {numerando ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Numerando {numerando.feito}/{numerando.total}
                        </>
                      ) : (
                        <>
                          <ListOrdered className="h-4 w-4 mr-2" />
                          Numerar ({semNumeroCount})
                        </>
                      )}
                    </Button>
                  );
                })()}
              {/* Botoes de Drive: vincular pasta / sync / importar avulso */}
              {isInterno && pode("documentos:enviar") && isGoogleDriveConfigured() && gdriveFolderId && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleSincronizarPasta}
                  disabled={sincronizando}
                  title={
                    mudancasPendentes
                      ? `Pendências: ${mudancasPendentes.novos} novo(s), ${mudancasPendentes.apagados} apagado(s) no Drive`
                      : "Sincronizar com pasta: " + (gdriveFolderName ?? "")
                  }
                  className={
                    mudancasPendentes
                      ? "border-amber-500/60 bg-amber-50 hover:bg-amber-100"
                      : "border-[var(--gold)]/40"
                  }
                >
                  {sincronizando ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4 mr-2" />
                  )}
                  Sync pasta
                  {mudancasPendentes && (
                    <Badge
                      variant="secondary"
                      className="ml-2 bg-amber-500 text-white border-amber-600 px-1.5 py-0 h-5 text-[10px]"
                    >
                      {mudancasPendentes.novos + mudancasPendentes.apagados}
                    </Badge>
                  )}
                </Button>
              )}
              {isInterno && pode("documentos:enviar") && isGoogleDriveConfigured() && gdriveFolderId && (
                (() => {
                  const semId = documentos.filter(
                    (d) => !d.gdrive_file_id,
                  ).length;
                  const sumidos = documentos.filter(
                    (d) => d.gdrive_file_id && sumidosDoDrive.has(d.id),
                  ).length;
                  const pendentesCount = semId + sumidos;
                  if (pendentesCount === 0 && !subindoPendentes) return null;
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleSubirPendentesParaDrive}
                      disabled={!!subindoPendentes}
                      title={
                        sumidos > 0
                          ? `Subir ${pendentesCount} documento(s) pro Drive (${sumidos} foram apagados de lá e só existem aqui)`
                          : `Subir ${pendentesCount} documento(s) do app pro Drive`
                      }
                      className={
                        sumidos > 0
                          ? "border-amber-500/60 bg-amber-50 hover:bg-amber-100"
                          : "border-[var(--gold)]/40"
                      }
                    >
                      {subindoPendentes ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Subindo {subindoPendentes.feito}/{subindoPendentes.total}
                        </>
                      ) : (
                        <>
                          <FileDown className="h-4 w-4 mr-2 rotate-180" />
                          Subir pendentes ({pendentesCount})
                        </>
                      )}
                    </Button>
                  );
                })()
              )}
              {isInterno && pode("documentos:enviar") && isGoogleDriveConfigured() && !gdriveFolderId && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleVincularPasta}
                  disabled={vinculandoPasta}
                  title="Vincular pasta do Drive a este caso (sync futuro)"
                >
                  {vinculandoPasta ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4 mr-2" />
                  )}
                  Vincular pasta
                </Button>
              )}
              {isInterno && pode("documentos:enviar") && isGoogleDriveConfigured() && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleClickDrive}
                  title="Importar ARQUIVOS avulsos do Drive. Para vincular a pasta inteira do cliente, use 'Vincular pasta'."
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  Importar arquivos
                </Button>
              )}
              {/* enquanto tenta de novo (após uma falha), avisa em vez de deixar o botão sumido e mudo (#548) */}
              {isInterno && podeChamar("zapsign-enviar") && integracoesDoc.lista === null && integracoesDoc.verificando && (
                <span className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-amber-900" data-integracoes-verificando>
                  Verificando as integrações do escritório…
                </span>
              )}
              {/* a leitura das integrações falhou (já depois das novas tentativas): diz, em vez de sumir com os botões (#548) */}
              {isInterno && podeChamar("zapsign-enviar") && integracoesDoc.lista === null && integracoesDoc.erro && !integracoesDoc.verificando && (
                <span className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-amber-900" data-integracoes-erro>
                  Não consegui verificar as integrações do escritório.
                  <button type="button" className="font-medium underline" onClick={integracoesDoc.recarregar} data-integracoes-tentar>
                    Tentar de novo
                  </button>
                </span>
              )}
              {/* contrato a partir de um modelo da conta do ZapSign do escritório (#522) */}
              {podeAssinar && (
                <Button variant="outline" size="sm" onClick={() => setGerandoContrato(true)} data-gerar-contrato>
                  <FileSignature className="h-4 w-4 mr-2" />
                  Gerar contrato
                </Button>
              )}
              {/* enviar documento escreve na tabela `documentos` (documentos:enviar) */}
              {podeEscrever("documentos") && (
                <UploadDoc
                  casoId={casoId}
                  usuarioId={usuarioId}
                  gdriveFolderId={gdriveFolderId}
                  onChange={onChange}
                />
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isInterno && (
            <div className="mb-3">
              <PainelAssinaturas
                lista={assinaturas.lista}
                erro={assinaturas.erro}
                podeAtualizar={podeAssinar}
                podeCopiarLink={isInterno && podeChamar("assinatura_sign_url")}
                podeExcluir={podeAssinar && podeEscrever("documentos", "excluir")}
                onExcluido={() => {
                  assinaturas.recarregar();
                  onChange(); // o PDF assinado e as tarefas podem ter saído junto
                }}
                onMudou={(a) => {
                  assinaturas.recarregar();
                  // o PDF assinado acabou de entrar nos documentos do caso
                  if (a.status === "assinado") onChange();
                }}
              />
            </div>
          )}
          <EnviarAssinaturaDialog
            documento={docParaAssinar}
            onFechar={() => setDocParaAssinar(null)}
            onEnviado={() => assinaturas.recarregar()}
          />
          <GerarContratoDialog
            aberto={gerandoContrato}
            casoId={casoId}
            tipoBeneficio={tipoBeneficio}
            onFechar={() => setGerandoContrato(false)}
            onEnviado={() => assinaturas.recarregar()}
          />
          {lista.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Nenhum documento anexado ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {isInterno && (
                <label className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lista.length > 0 && docsSelecionados.size === lista.length}
                    onChange={() => toggleSelecionarTodos(lista)}
                    className="h-4 w-4"
                  />
                  Selecionar tudo ({lista.length})
                </label>
              )}
              {(() => {
                // Renderiza secoes (tipo-grupos) dentro de um array de docs.
                // Extraido pra reusar em cada pasta quando ha agrupamento.
                function renderSecoesDeDocs(docs: Array<Documento>) {
                  type Secao =
                    | { kind: "flat"; doc: Documento }
                    | { kind: "accordion"; grupo: number; docs: Array<Documento> };
                  const secoes: Array<Secao> = [];
                  for (const d of docs) {
                    const g = getDocGroup(d.tipo);
                    // Arquivos numerados ficam sempre na lista plana, na
                    // posicao exata da numeracao - nunca dentro de accordion,
                    // senao a ordem da pasta do Drive quebra visualmente.
                    if (GRUPOS_ACCORDION.has(g) && prefixoNumerico(d.nome_arquivo) === null) {
                      const ultima = secoes[secoes.length - 1];
                      if (ultima && ultima.kind === "accordion" && ultima.grupo === g) {
                        ultima.docs.push(d);
                      } else {
                        secoes.push({ kind: "accordion", grupo: g, docs: [d] });
                      }
                    } else {
                      secoes.push({ kind: "flat", doc: d });
                    }
                  }
                  return (
                    <ul className="space-y-2">
                      {secoes.map((s, idx) => {
                        if (s.kind === "flat") {
                          return renderDocLi(s.doc);
                        }
                        const aberto = gruposExpandidos.has(s.grupo);
                        const label = GRUPO_LABELS[s.grupo] || "Grupo " + s.grupo;
                        return (
                          <li
                            key={"grupo-" + s.grupo + "-" + idx}
                            className="border rounded-md overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => toggleGrupoExpandido(s.grupo)}
                              className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors text-left"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {aberto ? (
                                  <ChevronDown className="h-4 w-4 shrink-0" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 shrink-0" />
                                )}
                                <span className="text-sm font-medium truncate">{label}</span>
                              </div>
                              <span className="text-xs text-muted-foreground shrink-0">
                                {s.docs.length} {s.docs.length === 1 ? "arquivo" : "arquivos"}
                              </span>
                            </button>
                            {aberto && (
                              <ul className="space-y-2 p-3 border-t">{s.docs.map(renderDocLi)}</ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  );
                }

                // Helper: renderiza o <li> de um documento individual.
                // Usado tanto na lista plana quanto dentro dos accordions.
                function renderDocLi(d: Documento) {
                  return (
                    <li
                      key={d.id}
                      id={"foco-" + d.id}
                      className={
                        "flex items-center justify-between gap-2 border rounded-md p-3 " +
                        (foco === d.id ? DESTAQUE_CLASSE : "")
                      }
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isInterno && pode("documentos:excluir") && (
                          <input
                            type="checkbox"
                            checked={docsSelecionados.has(d.id)}
                            onChange={() => toggleDocSelecionado(d.id)}
                            className="h-4 w-4 shrink-0"
                            title="Selecionar para excluir em batch"
                          />
                        )}
                        <FileText className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                        <div className="min-w-0">
                          {/* Nome completo (com prefixo numerico, se tiver):
                              a numeracao agora define a ordem da lista, entao
                              mostrar o numero deixa a tela igual a pasta. */}
                          <p className="text-sm font-medium truncate">{d.nome_arquivo}</p>
                          <p className="text-xs text-muted-foreground">
                            {d.tipo === "outro" && d.tipo_personalizado
                              ? d.tipo_personalizado
                              : TIPOS_DOCUMENTO_LABEL[d.tipo] || d.tipo}{" "}
                            - {formatBytes(d.tamanho_bytes)} - {formatDate(d.created_at)}
                            {/* quem juntou: a etiqueta só no parceiro — numa
                                pasta grande, "equipe" em toda linha é ruído */}
                            {(() => {
                              const quem = quemJuntou(d.autor);
                              if (!quem) return null;
                              return (
                                <>
                                  {" "}
                                  - por {quem.nome}
                                  {quem.ehParceiro && (
                                    <span className="ml-1 rounded bg-[var(--gold)]/15 px-1 text-[10px] text-foreground">
                                      parceiro
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </p>
                          {d.autor?.tipo === "cliente" && !d.conferido_em && (
                            <span className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                              enviado pelo cliente — a conferir
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {/* O envio do cliente é conferido na TAREFA de
                            acompanhamento do pedido, não aqui. A etiqueta
                            "a conferir" acima só sinaliza. */}
                        {/* Visualizar: parceiro (botao com rotulo) e interno
                            (so icone, pra nao lotar a linha de acoes). */}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => abrirPreview(d)}
                          disabled={carregandoPreview}
                          title="Visualizar"
                          aria-label="Visualizar documento"
                        >
                          <Eye className={isInterno ? "h-4 w-4" : "h-4 w-4 mr-2"} />
                          {!isInterno && "Visualizar"}
                        </Button>
                        {/* Interno: toggle de autorizacao pro parceiro baixar.
                          Padrao = nao baixa; equipe libera por doc. */}
                        {isInterno && pode("documentos:enviar") && (
                          <Button
                            size="sm"
                            variant={d.download_parceiro ? "secondary" : "outline"}
                            onClick={() => toggleDownloadParceiro(d)}
                            title={
                              d.download_parceiro
                                ? "Parceiro pode baixar. Clique pra revogar."
                                : "Parceiro NÃO pode baixar. Clique pra autorizar."
                            }
                            aria-label={
                              d.download_parceiro
                                ? "Revogar download do parceiro"
                                : "Autorizar download do parceiro"
                            }
                          >
                            {d.download_parceiro ? (
                              <Unlock className="h-4 w-4" />
                            ) : (
                              <Lock className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                        {/* Baixar: interno sempre; parceiro so se autorizado. */}
                        {(isInterno || d.download_parceiro) && (
                          <Button size="sm" variant="outline" onClick={() => baixar(d)}>
                            <Download className="h-4 w-4 mr-2" />
                            Baixar
                          </Button>
                        )}
                        {/* Assinatura (#517): PDF ou DOCX, onde há ZapSign; um envio em curso por documento */}
                        {podeAssinar && formatoAssinavel(d.nome_arquivo) && !docsJaAssinados.has(d.id) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDocParaAssinar(d)}
                            disabled={docsEmAssinatura.has(d.id)}
                            title={docsEmAssinatura.has(d.id) ? "Já está em assinatura" : "Enviar para assinatura (ZapSign)"}
                            aria-label="Enviar para assinatura"
                            data-assinar-documento={d.id}
                          >
                            <FileSignature className="h-4 w-4" />
                          </Button>
                        )}
                        {isInterno && pode("documentos:enviar") && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => renomearDoc(d)}
                            title="Renomear documento"
                            aria-label="Renomear documento"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {isInterno && pode("documentos:excluir") && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deletarDoc(d)}
                            title="Deletar documento"
                            aria-label="Deletar documento"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                }

                // Se ha agrupamento por pasta (algum doc tem pasta_relativa),
                // renderiza cada pasta como uma secao colapsavel. Dentro
                // de cada pasta usa o mesmo agrupamento por tipo.
                // Caso contrario, renderiza flat.
                if (!algumDocComPasta) {
                  return renderSecoesDeDocs(lista);
                }
                return (
                  <div className="space-y-3">
                    {gruposPasta.map(([pasta, docs]) => {
                      const aberta = pastasDocExpandidas.has(pasta);
                      const labelPasta =
                        pasta === ""
                          ? gdriveFolderName || "(raiz)"
                          : gdriveFolderName
                            ? gdriveFolderName + "/" + pasta
                            : pasta;
                      return (
                        <div key={pasta || "_raiz"} className="border rounded-md overflow-hidden">
                          <button
                            type="button"
                            onClick={() => togglePastaDoc(pasta)}
                            className="w-full flex items-center gap-2 px-3 py-2 bg-muted/40 hover:bg-muted/60 text-left"
                          >
                            {aberta ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                            )}
                            <span className="text-sm font-medium truncate flex-1 text-foreground">
                              📂 {labelPasta}
                            </span>
                            <span className="text-xs text-muted-foreground shrink-0">
                              {docs.length} {docs.length === 1 ? "arquivo" : "arquivos"}
                            </span>
                          </button>
                          {aberta && <div className="p-3 border-t">{renderSecoesDeDocs(docs)}</div>}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
          {!isInterno && lista.length > 0 && (
            <p className="text-xs text-muted-foreground mt-3">
              Precisa que um documento seja removido? Avise o escritório pelo chat do caso.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardList className="h-4 w-4" />
                Documentos solicitados
                {totalPendentes > 0 && (
                  <Badge variant="secondary" className="ml-1">
                    {totalPendentes} pendente
                    {totalPendentes > 1 ? "s" : ""}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                {isInterno
                  ? "Histórico de pedidos abertos pelo escritório."
                  : "Documentos que o escritório precisa. Envie por 'Adicionar' abaixo."}
              </CardDescription>
            </div>
            {/* pedir documento grava em `solicitacoes_documento` (casos:editar);
                as props de processo vêm do lote do kanban (#357) */}
            {isInterno && podeEscrever("solicitacoes_documento") && (
              <SolicitarDocBotao
                casoId={casoId}
                contatoCliente={contatoCliente}
                usuarioId={usuarioId}
                processosAdmin={processosAdmin}
                processosJudiciais={processosJudiciais}
                processosCarregados={processosCarregados}
                onChange={onChange}
              />
            )}
          </div>
        </CardHeader>
        <CardContent>
          {(() => {
            const pendentes = solicitacoesOrdenadas.filter((s) => s.status === "pendente");
            const cumpridas = solicitacoesOrdenadas.filter((s) => s.status !== "pendente");

            function renderSolicLi(s: SolicitacaoDocumento) {
              const isPendente = s.status === "pendente";
              const isAtendido = s.status === "atendido";
              const isDispensado = s.status === "dispensado";
              return (
                <li
                  key={s.id}
                  id={"foco-" + s.id}
                  className={
                    "border rounded-md p-3 " +
                    (isAtendido || isDispensado ? "bg-muted/30 " : "") +
                    (foco === s.id ? DESTAQUE_CLASSE : "")
                  }
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium">
                          {rotuloSolicitacao(s.tipo, s.tipos)}
                        </p>
                        {isPendente && (
                          <Badge className="bg-warning hover:bg-warning text-warning-foreground">
                            Pendente
                          </Badge>
                        )}
                        {isAtendido && (
                          <Badge className="bg-success hover:bg-success text-success-foreground">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Atendido
                          </Badge>
                        )}
                        {isDispensado && (
                          <Badge variant="outline">
                            <XCircle className="h-3 w-3 mr-1" />
                            Dispensado
                          </Badge>
                        )}
                        <Badge variant="outline" className="font-normal">
                          {ORIGEM_SOLICITACAO_LABEL[s.origem] || s.origem}
                        </Badge>
                        {isPendente && s.prazo_at && (
                          <Badge
                            variant="outline"
                            className={
                              diasCorridosBR(s.prazo_at) <= 3
                                ? "border-destructive text-destructive"
                                : diasCorridosBR(s.prazo_at) <= 7
                                  ? "border-amber-400/70 text-amber-700 dark:text-amber-400"
                                  : ""
                            }
                          >
                            <Clock className="h-3 w-3 mr-1" />
                            {diasCorridosBR(s.prazo_at) < 0
                              ? "Prazo venceu " + formatDate(s.prazo_at)
                              : "Enviar até " + formatDate(s.prazo_at)}
                          </Badge>
                        )}
                      </div>
                      {s.descricao && (
                        <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{s.descricao}</p>
                      )}
                      {isInterno && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Solicitado por{" "}
                          <span className="font-medium text-foreground">
                            {descreverSolicitante(s.solicitante, s.origem)}
                          </span>
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Solicitado em {formatDate(s.data_solicitacao)}
                        {s.data_atendimento
                          ? " - Atendido em " + formatDate(s.data_atendimento)
                          : ""}
                      </p>
                      {s.comentario && (
                        <div className="mt-2 pt-2 border-t border-dashed">
                          <p className="text-xs text-muted-foreground mb-1">
                            {isAtendido
                              ? "Observação do atendimento"
                              : isDispensado
                                ? "Motivo da dispensa"
                                : "Comentário"}
                          </p>
                          <p className="text-sm whitespace-pre-wrap italic">{s.comentario}</p>
                        </div>
                      )}
                      {(() => {
                        // Arquivos que cumpriram esta solicitação (N:1 via
                        // solicitacao_id; documento_id cobre os antigos).
                        const anexos = documentos.filter(
                          (d) => d.solicitacao_id === s.id || d.id === s.documento_id,
                        );
                        if (anexos.length === 0) return null;
                        return (
                          <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                            <Paperclip className="h-3 w-3 mt-0.5 shrink-0" />
                            <span>
                              {anexos.length} arquivo{anexos.length > 1 ? "s" : ""}:{" "}
                              {anexos.map((a) => a.nome_arquivo).join(", ")}
                            </span>
                          </p>
                        );
                      })()}
                    </div>
                    {isInterno && isPendente && podeEscrever("solicitacoes_documento") && (
                      <div className="flex gap-1">
                        {ehPedidoSenhaMeuInss(s.tipo) ? (
                          <span className="text-xs text-muted-foreground self-center mr-1">
                            Aguardando o parceiro informar a nova senha
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => abrirAcaoModal(s, "atendido")}
                          >
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Atendido
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => abrirAcaoModal(s, "dispensado")}
                        >
                          Revogar
                        </Button>
                        {/* Editar tipo/observação. Só interno: o parceiro
                            cumpre, não redefine o pedido. Útil sobretudo nas
                            de template (texto bruto do despacho do INSS). */}
                        {!ehPedidoSenhaMeuInss(s.tipo) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSolicEditando(s)}
                            title="Editar solicitação"
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => excluirSolicitacao(s)}
                          title="Excluir de vez (Revogar mantém no histórico)"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    {/* Já cumprida/dispensada: continua dando pra excluir, senão
                        pedido criado por engano fica preso no histórico. */}
                    {isInterno && !isPendente && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => excluirSolicitacao(s)}
                        title="Excluir do histórico"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                    {!isInterno && isPendente && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => abrirAcaoModal(s, "atendido")}
                      >
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        {ehPedidoSenhaMeuInss(s.tipo) ? "Informar nova senha" : "Cumprir"}
                      </Button>
                    )}
                    {isInterno && !isPendente && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => atualizarStatusSolic(s, "pendente")}
                      >
                        Reabrir
                      </Button>
                    )}
                  </div>
                </li>
              );
            }

            if (solicitacoesOrdenadas.length === 0) {
              return (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Nenhuma solicitação registrada.
                </p>
              );
            }

            return (
              <div className="space-y-3">
                {pendentes.length > 0 && (
                  <ul className="space-y-2">{pendentes.map(renderSolicLi)}</ul>
                )}
                {pendentes.length === 0 && cumpridas.length > 0 && (
                  <p className="text-sm text-muted-foreground text-center py-3">
                    Nenhuma solicitação pendente.
                  </p>
                )}
                {cumpridas.length > 0 && (
                  <div className="border rounded-md overflow-hidden border-dashed">
                    <button
                      type="button"
                      onClick={() => setCumpridasAberto(!cumpridasAberto)}
                      className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {cumpridasAberto ? (
                          <ChevronDown className="h-4 w-4 shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0" />
                        )}
                        <span className="text-sm font-medium truncate">Solicitações cumpridas</span>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {cumpridas.length} {cumpridas.length === 1 ? "solicitação" : "solicitações"}
                      </span>
                    </button>
                    {cumpridasAberto && (
                      <ul className="space-y-2 p-3 border-t">{cumpridas.map(renderSolicLi)}</ul>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </CardContent>
      </Card>

      <Dialog
        open={acaoAlvo !== null}
        onOpenChange={(o) => {
          if (!o) fecharAcaoModal();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {acaoAlvo && acaoAlvo.novoStatus === "atendido"
                ? isInterno
                  ? "Marcar como atendido"
                  : "Cumprir solicitação"
                : "Revogar solicitação"}
            </DialogTitle>
            <DialogDescription>
              {acaoAlvo && acaoAlvo.novoStatus === "atendido"
                ? isInterno
                  ? "Marque sem arquivo (recebeu pessoalmente) ou anexe o documento."
                  : "Anexe um ou mais arquivos do documento solicitado (ex.: frente e verso). Serão renomeados automaticamente."
                : "Informe o motivo da revogação (obrigatório)."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* Radio "como atender" - so para interno + atendido. Anexar sobe
                arquivo e insere em `documentos` (documentos:enviar): sem a
                permissão, sobra só "marcar como atendido". */}
            {isInterno && podeEscrever("documentos") && acaoAlvo && acaoAlvo.novoStatus === "atendido" && (
              <div className="space-y-2">
                <Label className="text-xs">Como atender</Label>
                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="comAnexoCaso"
                      checked={!comAnexo}
                      onChange={() => {
                        setComAnexo(false);
                        setArquivosUpload([]);
                      }}
                      className="h-4 w-4 mt-0.5"
                    />
                    <span className="text-sm">Sem arquivo (recebi pessoalmente)</span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="comAnexoCaso"
                      checked={comAnexo}
                      onChange={() => setComAnexo(true)}
                      className="h-4 w-4 mt-0.5"
                    />
                    <span className="text-sm">
                      Anexar arquivo(s) (serão renomeados para o tipo solicitado)
                    </span>
                  </label>
                </div>
              </div>
            )}

            {/* Arquivos do cumprimento — componente compartilhado com o hub */}
            {acaoAlvo && acaoAlvo.novoStatus === "atendido" && comAnexo && (
              <ArquivosCumprimento
                tiposSolicitacao={tiposDaSolicitacao(acaoAlvo.solic.tipo, acaoAlvo.solic.tipos)}
                arquivos={arquivosUpload}
                onChange={setArquivosUpload}
                obrigatorio={!isInterno}
              />
            )}

            <div>
              <Label className="text-xs">
                {acaoAlvo && acaoAlvo.novoStatus === "atendido"
                  ? "Observação (opcional)"
                  : "Motivo da revogação"}
              </Label>
              <Textarea
                rows={3}
                placeholder={
                  acaoAlvo && acaoAlvo.novoStatus === "atendido"
                    ? "Ex.: documento já consta no CNIS"
                    : "Ex.: cliente não consegue obter; documento não necessário para esse benefício"
                }
                value={comentarioModal}
                onChange={(e) => setComentarioModal(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={fecharAcaoModal} disabled={salvandoModal}>
              Cancelar
            </Button>
            <Button onClick={confirmarAcaoModal} disabled={salvandoModal}>
              {salvandoModal && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ver sem baixar — o mesmo visualizador da conferência da tarefa. */}
      <VisualizadorDocumento aberto={previewDoc} onFechar={fecharPreview} />

      {/* Dialog do Google Drive Picker (interno only). */}
      {isInterno && pode("documentos:enviar") && (
        <DrivePickerDialog
          arquivosSelecionados={drivePicked?.files ?? null}
          accessToken={drivePicked?.accessToken ?? ""}
          onFechar={() => setDrivePicked(null)}
          tiposDocumento={tiposDocImportOptions}
          pastaRaizNome={gdriveFolderName}
          onConfirmar={importarDriveParaCaso}
        />
      )}
      {!isInterno && (
        <CumprirTrocaSenhaDialog
          pedido={
            trocandoSenha
              ? {
                  id: trocandoSenha.id,
                  clienteNome: null,
                  descricao: trocandoSenha.descricao,
                  prazoAt: trocandoSenha.prazo_at,
                  solicitanteNome: trocandoSenha.solicitante?.nome ?? null,
                }
              : null
          }
          onClose={() => setTrocandoSenha(null)}
          onCumprido={() => {
            setTrocandoSenha(null);
            onChange();
          }}
        />
      )}
      {/* Edição de solicitação pendente (interno only). */}
      {isInterno && (
        <EditarSolicitacaoDialog
          solic={solicEditando}
          onFechar={() => setSolicEditando(null)}
          onSalvo={() => {
            setSolicEditando(null);
            onChange();
          }}
        />
      )}
    </div>
  );
}

interface ArquivoComTipo {
  id: string; // id local para o React key
  arquivo: File;
  tipo: string;
  tipoPersonalizado: string;
}

function UploadDoc(props: {
  casoId: string;
  usuarioId: string | null;
  gdriveFolderId: string | null;
  onChange: () => void;
}) {
  const { casoId, usuarioId, gdriveFolderId, onChange } = props;
  const { usuario } = useAuth();
  const souParceiro = usuario?.tipo === "parceiro";
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<Array<ArquivoComTipo>>([]);
  const [visivelParceiro, setVisivelParceiro] = useState(true);
  const [enviando, setEnviando] = useState(false);

  // Lista de tipos pro Combobox — já vem em ordem alfabética.
  const tiposOptions = TIPOS_DOCUMENTO_OPTIONS;

  function adicionarArquivos(files: FileList | null) {
    if (!files) return;
    const novos: Array<ArquivoComTipo> = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      novos.push({
        id: Date.now() + "-" + i + "-" + Math.random().toString(36).slice(2, 8),
        arquivo: f,
        tipo: "",
        tipoPersonalizado: "",
      });
    }
    setItens((prev) => [...prev, ...novos]);
  }

  function removerItem(id: string) {
    setItens((prev) => prev.filter((it) => it.id !== id));
  }

  function atualizarTipo(id: string, novoTipo: string) {
    setItens((prev) =>
      prev.map((it) => (it.id === id ? { ...it, tipo: novoTipo, tipoPersonalizado: "" } : it)),
    );
  }

  function atualizarPersonalizado(id: string, texto: string) {
    setItens((prev) => prev.map((it) => (it.id === id ? { ...it, tipoPersonalizado: texto } : it)));
  }

  function fechar() {
    setAberto(false);
    setItens([]);
    setEnviando(false);
  }

  // Cada item precisa ter tipo selecionado.
  // Se tipo === "outro", precisa tambem ter tipoPersonalizado preenchido.
  const todosValidos =
    itens.length > 0 &&
    itens.every((it) => it.tipo && (it.tipo !== "outro" || it.tipoPersonalizado.trim().length > 0));

  async function enviarTodos() {
    if (!usuarioId || !todosValidos) return;

    // Valida tamanho de TODOS os arquivos antes de comecar a subir,
    // pra evitar criar registros parciais.
    const errosTamanho = validateFileSizes(itens.map((it) => it.arquivo));
    if (errosTamanho.length > 0) {
      errosTamanho.slice(0, 3).forEach((e) => toast.error(e));
      if (errosTamanho.length > 3) {
        toast.error("Mais " + (errosTamanho.length - 3) + " arquivo(s) acima do limite.");
      }
      return;
    }

    setEnviando(true);
    let okCount = 0;
    let errCount = 0;
    const idsInseridos: Array<string> = [];
    try {
      for (const it of itens) {
        try {
          const fileName = Date.now() + "_" + sanitizeFileName(it.arquivo.name);
          const storagePath = casoId + "/" + fileName;
          const uploadResp = await supabase.storage
            .from("documentos")
            .upload(storagePath, it.arquivo, {
              cacheControl: "3600",
              upsert: false,
            });
          if (uploadResp.error) throw uploadResp.error;

          const insertResp = await supabase
            .from("documentos")
            .insert({
              caso_id: casoId,
              tipo: it.tipo,
              tipo_personalizado: it.tipo === "outro" ? it.tipoPersonalizado.trim() : null,
              // Nome pelo tipo escolhido, não o que veio do celular/scanner
              // ("IMG_20260807.jpg" não diz nada pra quem abre a pasta depois).
              nome_arquivo: nomeArquivoPorTipo(
                it.tipo,
                it.tipoPersonalizado,
                it.arquivo.name,
              ),
              storage_path: storagePath,
              tamanho_bytes: it.arquivo.size,
              uploaded_by: usuarioId,
              // Doc do parceiro e sempre visivel a ele (sem checkbox).
              visivel_parceiro: souParceiro ? true : visivelParceiro,
            })
            .select("id")
            .single();
          if (insertResp.error) throw insertResp.error;
          if (insertResp.data?.id) idsInseridos.push(insertResp.data.id);

          // Espelha no Drive se o caso tem pasta vinculada. Falha não
          // bloqueia o resto do batch — app é fonte de verdade.
          // Só interno: o token OAuth é da conta Google do escritório; pro
          // parceiro isso abriria popup de login do Google.
          if (gdriveFolderId && !souParceiro && insertResp.data?.id) {
            try {
              const gdriveId = await uploadDocumentoDriveSeNecessario(
                it.arquivo,
                it.arquivo.name,
                gdriveFolderId,
              );
              if (gdriveId) {
                await supabase
                  .from("documentos")
                  .update({ gdrive_file_id: gdriveId })
                  .eq("id", insertResp.data.id);
              }
            } catch (errDrive) {
              console.warn(
                "[drive] falha ao espelhar",
                it.arquivo.name,
                errDrive,
              );
            }
          }
          okCount++;
        } catch (errInner) {
          console.error("erro upload de", it.arquivo.name, errInner);
          errCount++;
        }
      }
      // Se quem enviou foi o PARCEIRO, avisa o sino da equipe (interno).
      if (souParceiro && idsInseridos.length > 0) {
        notificarEquipe({
          tipo: "documento",
          titulo: `${okCount} documento(s) enviado(s) por ${usuario?.nome || "parceiro"}`,
          caso_id: casoId,
          foco_id: idsInseridos[0],
        });
      }
      if (okCount > 0) {
        toast.success(
          okCount +
            " documento" +
            (okCount === 1 ? "" : "s") +
            " adicionado" +
            (okCount === 1 ? "" : "s"),
        );
      }
      if (errCount > 0) {
        toast.error(
          errCount + " arquivo" + (errCount === 1 ? "" : "s") + " falharam. Ver console.",
        );
      }
      if (okCount > 0) {
        onChange();
        fechar();
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => (o ? setAberto(true) : fechar())}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-4 w-4 mr-2" />
          Adicionar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Adicionar documentos</DialogTitle>
          <DialogDescription>
            Selecione um ou vários arquivos. Cada um precisa de um tipo. Se escolher
            &quot;Outro&quot;, informe o nome do documento. Tamanho máximo: {MAX_FILE_SIZE_MB} MB
            por arquivo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Adicionar arquivos</Label>
            <Input
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/jpg,.doc,.docx,.xls,.xlsx"
              onChange={(e) => {
                adicionarArquivos(e.target.files);
                // limpa o input para permitir adicionar o mesmo arquivo de novo
                e.target.value = "";
              }}
            />
          </div>

          {itens.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">
              Nenhum arquivo selecionado.
            </p>
          )}

          {itens.length > 0 && (
            <ul className="space-y-3">
              {itens.map((it) => (
                <li key={it.id} className="border rounded-md p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{it.arquivo.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(it.arquivo.size)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                      onClick={() => removerItem(it.id)}
                      title="Remover este arquivo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div>
                    <Label className="text-xs">Tipo</Label>
                    <Selecao
                      opcoes={tiposOptions}
                      value={it.tipo}
                      onChange={(v) => atualizarTipo(it.id, v)}
                      placeholder="Selecione ou busque o tipo..."
                    />
                  </div>
                  {it.tipo === "outro" && (
                    <div>
                      <Label className="text-xs">Nome do documento (obrigatório)</Label>
                      <Input
                        placeholder="Ex.: Cartão do INSS, Decisão do MS..."
                        value={it.tipoPersonalizado}
                        onChange={(e) => atualizarPersonalizado(it.id, e.target.value)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Checkbox de visibilidade so faz sentido para o interno; o doc do
              parceiro e sempre visivel a ele. */}
          {!souParceiro && (
            <div className="flex items-center gap-2 pt-2">
              <input
                id="doc-visivel-parceiro"
                type="checkbox"
                checked={visivelParceiro}
                onChange={(e) => setVisivelParceiro(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="doc-visivel-parceiro" className="text-sm">
                Visíveis para o parceiro indicador
              </Label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={fechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={enviarTodos} disabled={!todosValidos || enviando}>
            {enviando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
            Enviar ({itens.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SolicitarDocBotao(props: {
  casoId: string;
  contatoCliente: boolean;
  usuarioId: string | null;
  processosAdmin: Array<ProcessoAdmin>;
  processosJudiciais: Array<ProcessoJudicial>;
  processosCarregados: boolean;
  onChange: () => void;
}) {
  const { casoId, contatoCliente, usuarioId, processosAdmin, processosJudiciais, processosCarregados, onChange } =
    props;
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState("");
  const [tipoPersonalizado, setTipoPersonalizado] = useState("");
  // Dá pra pedir VÁRIOS documentos de uma vez (Naira, 2026-08-26): cada tipo
  // "adicionado" vira uma solicitação própria — o cumprimento, os avisos e o
  // histórico continuam por documento.
  const [adicionados, setAdicionados] = useState<
    Array<{ tipo: string; tipoPersonalizado: string }>
  >([]);
  const [descricao, setDescricao] = useState("");
  const [origem, setOrigem] = useState("externa");
  // Prazo do parceiro ("enviar até", opcional). Vira prazo_at no fim do dia
  // BRT: aparece no kanban/e-mail e liga os lembretes 7d/3d/0d.
  const [prazo, setPrazo] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Flash no campo que ABRIU pro próximo documento — sem ele a pessoa não
  // percebe onde continuar (feedback da Naira, 2026-08-26).
  const [flashNovoCampo, setFlashNovoCampo] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Interna: quem da equipe vai providenciar — o banco abre a tarefa pra
  // essa pessoa (Naira, 2026-08-26).
  const [responsavelId, setResponsavelId] = useState("");
  // Frente do pedido: "" = não escolheu · "sem" = cliente sem processo ·
  // "admin:<id>" / "judicial:<id>". Decide a coluna do kanban (card #357).
  const [processoToken, setProcessoToken] = useState("");
  // Pedir ao cliente: aparece no portal dele (Documentos pedidos), onde ele
  // mesmo envia. Independe do parceiro — a equipe escolhe a cada pedido.
  const [pedirCliente, setPedirCliente] = useState(false);
  const [internos, setInternos] = useState<
    Array<{ id: string; nome: string | null; email: string | null }>
  >([]);

  useEffect(() => {
    // A lista serve pros dois casos: interna (quem providencia) e externa
    // (quem analisa quando o documento voltar).
    if (!aberto || internos.length > 0) return;
    listarInternosAtivos()
      .then(setInternos)
      .catch((e) => console.error("listarInternosAtivos:", e));
  }, [aberto, origem, internos.length]);

  const tiposOptions = TIPOS_DOCUMENTO_OPTIONS;

  const atualValido = !!tipo && (tipo !== "outro" || tipoPersonalizado.trim().length > 0);
  // Frentes do caso pro seletor. Com uma só, já vem escolhida — ninguém
  // precisa decidir o óbvio.
  const frentes = useMemo(
    () => [
      ...processosAdmin.map((p) => ({
        token: tokenDaFrente("admin", p.id),
        rotulo: "Requerimento " + (p.numero_requerimento || "(sem número)"),
      })),
      ...processosJudiciais.map((p) => ({
        token: tokenDaFrente("judicial", p.id),
        rotulo: "Processo judicial " + (p.numero_processo || "(sem número)"),
      })),
    ],
    [processosAdmin, processosJudiciais],
  );
  useEffect(() => {
    if (!aberto) return;
    setProcessoToken(frentes.length === 1 ? frentes[0].token : "");
  }, [aberto, frentes]);

  const valido =
    (atualValido || adicionados.length > 0) &&
    (origem !== "interna" || !!responsavelId) &&
    // Com processo no caso, escolher a frente é obrigatório (card #357) —
    // "Cliente sem processo" é uma das respostas. Se a leitura dos processos
    // falhou, ninguém sabe se há frente: trava em vez de gravar no escuro.
    processosCarregados &&
    (frentes.length === 0 || !!processoToken);

  function adicionarAtual() {
    if (!atualValido) return;
    setAdicionados((lista) => [
      ...lista,
      { tipo, tipoPersonalizado: tipoPersonalizado.trim() },
    ]);
    setTipo("");
    setTipoPersonalizado("");
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlashNovoCampo(true);
    flashTimer.current = setTimeout(() => setFlashNovoCampo(false), 2200);
  }

  async function criar() {
    if (!usuarioId || !valido) return;
    // O que estiver preenchido no form entra junto com os já adicionados.
    const pedidos = [...adicionados];
    if (atualValido) {
      pedidos.push({ tipo, tipoPersonalizado: tipoPersonalizado.trim() });
    }
    setEnviando(true);
    try {
      // UMA solicitação com a lista de documentos (Naira, 2026-08-26).
      // `tipo` legado = primeiro da lista (compat com triggers/exports);
      // `tipos` = [{tipo, label}] com o label já resolvido (o "outro"
      // carrega o nome customizado).
      const itens = pedidos.map((p) => ({
        tipo: p.tipo,
        label:
          p.tipo === "outro"
            ? p.tipoPersonalizado
            : TIPOS_DOCUMENTO_LABEL[p.tipo] || p.tipo,
      }));
      const prazoIsoBase = origem === "externa" && prazo ? inputDateBRParaIso(prazo) : null;
      const resp = await supabase
        .from("solicitacoes_documento")
        .insert({
          caso_id: casoId,
          tipo: itens[0].tipo,
          tipos: itens,
          descricao: descricao.trim() || null,
          status: "pendente",
          origem: origem,
          solicitado_por: usuarioId,
          // Interna: quem providencia. Externa: quem analisa quando voltar.
          responsavel_id: responsavelId || null,
          ...processoDoToken(processoToken),
          prazo_at: prazoIsoBase ? fimDoDiaBR(prazoIsoBase).toISOString() : null,
          visivel_cliente: pedirCliente,
        })
        .select("id")
        .single();
      if (resp.error) throw resp.error;
      // Nova pendente: sobe o badge da sidebar sem esperar o poll.
      window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
      toast.success(
        (itens.length > 1
          ? "Solicitação criada (" + itens.length + " documentos)"
          : "Solicitação criada") +
          (origem === "interna"
            ? " — tarefa aberta pro responsável"
            : " — tarefa de acompanhamento aberta"),
      );

      // Notifica parceiro por email (fire-and-forget; nao bloqueia UI).
      // A edge function checa as regras (origem=externa, caso com parceiro)
      // e silenciosamente nao envia se nao se aplicam.
      if (resp.data) {
        const solicId = (resp.data as { id: string }).id;
        supabase.functions
          .invoke("notify-solicitacao-doc", {
            body: { solicitacao_id: solicId },
          })
          .catch((err) => console.error("notify-solicitacao-doc falhou", err));
        // "Pedir ao cliente": avisa o cliente por e-mail (a function decide se envia).
        if (pedirCliente) {
          supabase.functions
            .invoke("notify-coleta-cliente", { body: { solicitacao_id: solicId } })
            .catch((err) => console.error("notify-coleta-cliente falhou", err));
        }
      }

      setTipo("");
      setTipoPersonalizado("");
      setAdicionados([]);
      setDescricao("");
      setOrigem("externa");
      setPrazo("");
      setResponsavelId("");
      setPedirCliente(false);
      setAberto(false);
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao criar solicitação");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-2" />
          Nova solicitação
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Solicitar documento</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Tipo de documento</Label>
            <div className={"rounded-md " + (flashNovoCampo ? DESTAQUE_CLASSE : "")}>
              <Selecao
                opcoes={tiposOptions}
                value={tipo}
                onChange={setTipo}
                placeholder="Selecione ou busque o tipo..."
              />
            </div>
          </div>
          {tipo === "outro" && (
            <div>
              <Label className="text-xs">Nome do documento (obrigatório)</Label>
              <Input
                placeholder="Ex.: Cartão do INSS, Decisão do MS..."
                value={tipoPersonalizado}
                onChange={(e) => setTipoPersonalizado(e.target.value)}
              />
            </div>
          )}
          {adicionados.length > 0 && (
            <ul className="space-y-1">
              {adicionados.map((a, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-2 rounded-md border px-2 py-1"
                >
                  <span className="text-sm truncate">
                    {a.tipo === "outro"
                      ? a.tipoPersonalizado
                      : TIPOS_DOCUMENTO_LABEL[a.tipo] || a.tipo}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setAdicionados((lista) => lista.filter((_, j) => j !== i))
                    }
                    title="Remover da lista"
                    aria-label={"Remover documento " + (i + 1)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={adicionarAtual}
            disabled={!atualValido}
          >
            <Plus className="h-4 w-4 mr-1" />
            Adicionar outro documento
          </Button>
          <div>
            <Label className="text-xs">Quem vai providenciar?</Label>
            <Selecao
  value={origem}
  onChange={setOrigem}
  opcoes={[
    { value: "externa", label: "Externa - parceiro ou cliente envia" },
    { value: "interna", label: "Interna - escritório providencia" },
  ]}
/>
          </div>
          {origem === "externa" && contatoCliente && (
            <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
              <span className="text-sm">
                Pedir ao cliente
                <span className="block text-xs text-muted-foreground">Aparece no portal do cliente, onde ele mesmo envia.</span>
              </span>
              <Switch checked={pedirCliente} onCheckedChange={setPedirCliente} aria-label="Pedir ao cliente" />
            </label>
          )}
          {origem === "externa" && !contatoCliente && (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              O contato com o cliente está desligado neste caso — para pedir direto a ele pelo portal,
              ligue "Contato com o cliente" na aba Visão geral.
            </p>
          )}
          {origem === "interna" && (
            <div>
              <Label className="text-xs">Responsável na equipe (obrigatório)</Label>
              <Selecao
  value={responsavelId}
  aria-label="Responsável na equipe"
  onChange={setResponsavelId}
  opcoes={[
    ...internos.map((u) => ({ value: u.id, label: u.nome || u.email || u.id })),
  ]}
  placeholder="Quem vai providenciar"
/>
              <p className="text-xs text-muted-foreground mt-1">
                A tarefa "Providenciar documentos" abre no nome dessa pessoa e se
                conclui sozinha quando a solicitação for atendida.
              </p>
            </div>
          )}
          {!processosCarregados && (
            <p className="text-xs text-destructive">
              Não consegui carregar os processos do caso — recarregue a página antes de pedir o
              documento.
            </p>
          )}
          {frentes.length > 0 && (
            <div>
              <Label className="text-xs">Processo *</Label>
              <Selecao
  value={processoToken}
  aria-label="Processo do pedido"
  onChange={setProcessoToken}
  opcoes={[
    { value: SEM_PROCESSO, label: "Cliente sem processo" },
    ...frentes.map((f) => ({ value: f.token, label: f.rotulo })),
  ]}
  placeholder="Escolha o processo"
/>
              <p className="text-xs text-muted-foreground mt-1">
                É o processo que decide em qual coluna o parceiro vê o pedido: requerimento
                vai para Administrativo, ação para Judiciais.
              </p>
            </div>
          )}
          {origem === "externa" && internos.length > 0 && (
            <div>
              <Label className="text-xs">Quem cuida quando o documento voltar (opcional)</Label>
              <Selecao
  value={responsavelId || "auto"}
  aria-label="Quem cuida quando o documento voltar"
  onChange={(v) => setResponsavelId(v === "auto" ? "" : v)}
  opcoes={[
    { value: "auto", label: "Definir automaticamente" },
    ...internos.map((u) => ({ value: u.id, label: u.nome || u.email || u.id })),
  ]}
  placeholder="Definir automaticamente"
/>
              <p className="text-xs text-muted-foreground mt-1">
                A tarefa que nascer com o documento — analisar o que chegou ou cumprir a
                exigência — abre no nome dessa pessoa.
              </p>
            </div>
          )}
          {origem === "externa" && (
            <div>
              <Label className="text-xs">Prazo para envio (opcional)</Label>
              <Input
                type="date"
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
                aria-label="Prazo para envio"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Aparece pro parceiro como "enviar até" no kanban e no e-mail, com lembretes
                automáticos 7 e 3 dias antes e no dia.
              </p>
            </div>
          )}
          <div>
            <Label className="text-xs">Observação</Label>
            <Textarea
              rows={3}
              placeholder="Detalhes sobre o documento necessário..."
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setAberto(false)} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={criar} disabled={enviando || !valido}>
            {enviando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
            {adicionados.length + (atualValido ? 1 : 0) > 1
              ? "Criar solicitação (" + (adicionados.length + (atualValido ? 1 : 0)) + " documentos)"
              : "Criar solicitação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===========================================================================
// Tab: Analise tecnica (so interno)
// ===========================================================================

interface TabAnaliseTecnicaProps {
  casoId: string;
  analises: Array<AnaliseTecnica>;
  usuarioId: string | null;
  onChange: () => void;
}

function TabAnaliseTecnica(props: TabAnaliseTecnicaProps) {
  const { casoId, analises, usuarioId, onChange } = props;
  const [aberto, setAberto] = useState(false);
  const [beneficio, setBeneficio] = useState("");
  const [rmi, setRmi] = useState("");
  const [valorAcao, setValorAcao] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [resumoParceiro, setResumoParceiro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [analisandoIA, setAnalisandoIA] = useState(false);

  async function analisarIA() {
    setAnalisandoIA(true);
    try {
      const { data, error } = await iaAnalise.gerar(casoId);
      if (data?.ok) {
        toast.success("Análise por IA gerada (versão " + data.versao + ")");
        onChange();
      } else if (error?.code === "nao_configurado" || error?.code === "desativado") {
        toast.error("Configure e ative a Integração de IA em Configurações.");
      } else {
        toast.error(error?.message || "Falha ao gerar análise");
      }
    } finally {
      setAnalisandoIA(false);
    }
  }

  const proximaVersao =
    analises.length > 0
      ? Math.max.apply(
          null,
          analises.map((a) => a.versao),
        ) + 1
      : 1;

  async function salvar() {
    if (!beneficio.trim() || !usuarioId) return;
    setSalvando(true);
    try {
      const rmiNum = rmi ? parseFloat(rmi.replace(",", ".")) : null;
      const valorNum = valorAcao ? parseFloat(valorAcao.replace(",", ".")) : null;
      const resp = await supabase.from("analises_tecnicas").insert({
        caso_id: casoId,
        versao: proximaVersao,
        beneficio_recomendado: beneficio.trim(),
        rmi_estimada: rmiNum,
        valor_estimado_acao: valorNum,
        resultado_json: { observacoes: observacoes.trim() || null },
        resumo_parceiro: resumoParceiro.trim() || null,
        criado_por: usuarioId,
      });
      if (resp.error) throw resp.error;
      toast.success("Análise técnica versão " + proximaVersao + " salva");
      setBeneficio("");
      setRmi("");
      setValorAcao("");
      setObservacoes("");
      setResumoParceiro("");
      setAberto(false);
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao salvar análise");
    } finally {
      setSalvando(false);
    }
  }

  function obsDaAnalise(a: AnaliseTecnica): string | null {
    if (!a.resultado_json) return null;
    const json = a.resultado_json;
    const obs = json["observacoes"];
    if (typeof obs === "string") return obs;
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">Análise técnica</CardTitle>
            <CardDescription>
              Histórico versionado. Não visível ao parceiro (exceto o resumo).
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline" onClick={analisarIA} disabled={analisandoIA}>
              {analisandoIA ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 mr-2" />
              )}
              Analisar com IA
            </Button>
            <Dialog open={aberto} onOpenChange={setAberto}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Nova versão
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Nova análise técnica (versão {proximaVersao})</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs">Benefício recomendado *</Label>
                    <Input
                      placeholder="Ex.: Aposentadoria por tempo de contribuição"
                      value={beneficio}
                      onChange={(e) => setBeneficio(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">RMI estimada (R$)</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={rmi}
                        onChange={(e) => setRmi(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Valor estimado da ação (R$)</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={valorAcao}
                        onChange={(e) => setValorAcao(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Observações (interno)</Label>
                    <Textarea
                      rows={6}
                      placeholder="Raciocínio jurídico, cálculos, fundamentação..."
                      value={observacoes}
                      onChange={(e) => setObservacoes(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Resumo para o parceiro (opcional)</Label>
                    <Textarea
                      rows={3}
                      placeholder="Versão simplificada exibida ao parceiro..."
                      value={resumoParceiro}
                      onChange={(e) => setResumoParceiro(e.target.value)}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setAberto(false)} disabled={salvando}>
                    Cancelar
                  </Button>
                  <Button onClick={salvar} disabled={salvando}>
                    {salvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Salvar versão
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {analises.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Nenhuma análise registrada. Crie a primeira versão.
          </p>
        ) : (
          <div className="space-y-3">
            {analises.map((a) => {
              const obs = obsDaAnalise(a);
              return (
                <div key={a.id} className="border rounded-md p-3">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <Badge>v{a.versao}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(a.created_at)}
                    </span>
                    {a.modelo_ia && (
                      <Badge variant="outline" className="text-xs">
                        IA: {a.modelo_ia}
                      </Badge>
                    )}
                  </div>
                  {a.beneficio_recomendado && (
                    <p className="text-sm font-medium">{a.beneficio_recomendado}</p>
                  )}
                  <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                    {a.rmi_estimada !== null && (
                      <div>
                        <span className="text-muted-foreground">RMI: </span>
                        <span>{formatMoney(a.rmi_estimada)}</span>
                      </div>
                    )}
                    {a.valor_estimado_acao !== null && (
                      <div>
                        <span className="text-muted-foreground">Valor da ação: </span>
                        <span>{formatMoney(a.valor_estimado_acao)}</span>
                      </div>
                    )}
                  </div>
                  {obs && (
                    <div className="mt-2 pt-2 border-t">
                      <p className="text-xs text-muted-foreground mb-1">Observações</p>
                      <Markdown>{obs}</Markdown>
                    </div>
                  )}
                  {a.resumo_parceiro && (
                    <div className="mt-2 pt-2 border-t">
                      <p className="text-xs text-muted-foreground mb-1">Resumo para o parceiro</p>
                      <Markdown>{a.resumo_parceiro}</Markdown>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ===========================================================================
// Tab: Comentarios (threads)
// ===========================================================================
//
// Substitui o antigo Chat por sistema de comentarios com threads:
//   - Top-level comments aparecem como "cards"
//   - Cada thread pode ter replies (1 nivel apenas, sem aninhamento profundo)
//   - "Novo comentario" abre input no topo
//   - "Responder" abre input inline dentro de um thread
//   - Email automatico pro destinatario (parceiro <-> interno) via edge function
//
// Padrao de comunicacao assincrona (nao e chat tempo real - sem polling
// frequente, recarrega quando usuario interage).

interface TabComentariosProps {
  casoId: string;
  comentarios: Array<ComentarioRow>;
  setComentarios: (c: Array<ComentarioRow>) => void;
  usuarioId: string | null;
  // Se false, caso nao tem parceiro vinculado - comentarios funcionam como
  // notas internas (so equipe ve). UI muda copy pra refletir isso.
  temParceiro: boolean;
  // Parceiro do caso: entra como opção no "Para:" pra dar pra direcionar o
  // comentário a ele, não só à equipe.
  parceiro: ParceiroLite | null;
  focoId?: string;
}

function tipoBadgeClasses(tipo: string | undefined | null): string {
  if (tipo === "interno") {
    return "bg-gold-soft/40 border border-gold/40 text-foreground";
  }
  if (tipo === "parceiro") {
    return "bg-secondary text-secondary-foreground border border-border";
  }
  return "bg-muted text-muted-foreground border border-border";
}

function tipoBadgeLabel(tipo: string | undefined | null): string {
  if (tipo === "interno") return "Equipe";
  if (tipo === "parceiro") return "Parceiro";
  return "?";
}

function TabComentarios(props: TabComentariosProps) {
  const { casoId, comentarios, setComentarios, usuarioId, temParceiro, parceiro, focoId } = props;
  const { usuario } = useAuth();
  // Interno pode excluir QUALQUER comentario (moderacao) - a RLS ja permite.
  // Autor pode excluir o proprio. Parceiro so ve excluir nos seus.
  const isInterno = usuario?.tipo === "interno";
  const foco = useFocoItem(focoId);

  // Estado: textos por thread (chave = parent_id ou "novo")
  const [novoTexto, setNovoTexto] = useState("");
  // Destinatario da conversa NOVA. So vale pra raiz da thread; resposta herda.
  const [destinatario, setDestinatario] = useState<string>(DESTINATARIO_TODOS);
  // Sugere a ultima pessoa da equipe que falou neste caso — quase sempre a
  // certa, porque a conversa ja esta correndo com ela. `sugerido` garante que a
  // sugestao entre UMA vez: depois disso quem manda e a escolha da pessoa, e o
  // polling de 30s nao pode desfaze-la.
  const sugerido = useRef(false);
  useEffect(() => {
    if (sugerido.current || comentarios.length === 0) return;
    sugerido.current = true;
    setDestinatario(sugerirDestinatario(comentarios));
  }, [comentarios]);
  const [enviando, setEnviando] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);

  // Chat estilo WhatsApp: todos os comentários em ordem cronológica (sem thread).
  const ordenados = useMemo(
    () =>
      comentarios
        .slice()
        .sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        ),
    [comentarios],
  );
  const fimRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [ordenados.length]);

  async function recarregar() {
    const resp = await supabase
      .from("comentarios")
      .select(
        "id, caso_id, parent_id, autor_id, texto, created_at, autor:autor_id(id, nome, email, tipo)",
      )
      .eq("caso_id", casoId)
      .order("created_at", { ascending: true });
    if (!resp.error) {
      setComentarios((resp.data || []) as unknown as Array<ComentarioRow>);
    }
  }

  async function enviarComentario(texto: string, parentId: string | null) {
    if (!texto.trim() || !usuarioId) return;
    setEnviando(true);
    try {
      const insertResp = await supabase
        .from("comentarios")
        .insert({
          caso_id: casoId,
          parent_id: parentId,
          autor_id: usuarioId,
          texto: texto.trim(),
          // So na raiz: a conversa tem um destinatario, a resposta herda dele.
          // DESTINATARIO_TODOS vira NULL, que e como o banco representa "Todos".
          destinatario_id:
            parentId === null && destinatario !== DESTINATARIO_TODOS ? destinatario : null,
        })
        .select("id")
        .single();
      if (insertResp.error) throw insertResp.error;
      const novoId = (insertResp.data as { id: string }).id;

      // Dispara email fire-and-forget. Nao bloqueia a UI nem mostra erro
      // ao usuario - se falhar, eh registrado no console e Resend logs.
      supabase.functions
        .invoke("notify-novo-comentario", {
          body: { comentario_id: novoId },
        })
        .then((r) => {
          if (r.error) console.warn("notify-novo-comentario:", r.error);
        });

      // Se quem comentou foi o PARCEIRO, avisa o sino da equipe (interno).
      if (usuario?.tipo === "parceiro") {
        notificarEquipe({
          tipo: "comentario",
          titulo: `Comentário de ${usuario.nome || "parceiro"}`,
          descricao: texto.trim().slice(0, 140),
          caso_id: casoId,
          foco_id: novoId,
          // Mesmo destinatario do comentario: o sino tem que contar a mesma
          // historia que o e-mail. Resposta herda da raiz, entao so a raiz
          // carrega destinatario.
          destinatario_id:
            parentId === null && destinatario !== DESTINATARIO_TODOS ? destinatario : null,
        });
      }

      // Limpa input e recarrega lista
      if (parentId === null) {
        setNovoTexto("");
      }
      await recarregar();
      toast.success(parentId === null ? "Comentário enviado" : "Resposta enviada");
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao enviar comentário");
    } finally {
      setEnviando(false);
    }
  }

  async function excluirComentario(id: string) {
    if (!confirm("Excluir este comentário? Replies também serão removidas.")) {
      return;
    }
    setExcluindoId(id);
    try {
      const resp = await supabase.from("comentarios").delete().eq("id", id);
      if (resp.error) throw resp.error;
      await recarregar();
      toast.success("Comentário excluído");
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao excluir");
    } finally {
      setExcluindoId(null);
    }
  }

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="px-4 py-2 border-b text-xs text-muted-foreground">
        {temParceiro
          ? "Conversa do caso entre equipe e parceiro. Cada mensagem avisa a outra parte por e-mail."
          : "Caso sem parceiro — funciona como notas internas da equipe. Outros internos são avisados por e-mail."}
      </div>

      {/* Histórico (balões) */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[26rem] min-h-[200px]">
        {ordenados.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-10">
            Nenhuma mensagem ainda. Escreva a primeira abaixo.
          </p>
        ) : (
          ordenados.map((c) => (
            <ComentarioBolha
              key={c.id}
              comentario={c}
              meu={c.autor_id === usuarioId}
              podeExcluir={c.autor_id === usuarioId || isInterno}
              onExcluir={() => excluirComentario(c.id)}
              excluindo={excluindoId === c.id}
              destacado={foco === c.id}
              usuarioId={usuarioId}
            />
          ))
        )}
        <div ref={fimRef} />
      </div>

      {/* Composer */}
      <div className="border-t p-3 space-y-2">
        <SeletorDestinatario
          value={destinatario}
          onChange={setDestinatario}
          parceiro={parceiro}
        />
        <div className="flex items-end gap-2">
          <Textarea
            rows={2}
            placeholder="Escreva uma mensagem..."
            value={novoTexto}
            onChange={(e) => setNovoTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                enviarComentario(novoTexto, null);
              }
            }}
            className="resize-none"
          />
          <Button
            onClick={() => enviarComentario(novoTexto, null)}
            disabled={enviando || !novoTexto.trim()}
          >
            {enviando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
        <p className="text-[10px] text-muted-foreground mt-1">Enter + Ctrl/⌘ envia.</p>
      </div>
    </Card>
  );
}

function ComentarioBolha(props: {
  comentario: ComentarioRow;
  meu: boolean;
  podeExcluir: boolean;
  onExcluir: () => void;
  excluindo: boolean;
  destacado?: boolean;
  usuarioId?: string | null;
}) {
  const { comentario, meu, podeExcluir, onExcluir, excluindo, destacado, usuarioId } = props;
  const autorNome = comentario.autor?.nome || comentario.autor?.email || "(sem nome)";
  const tipo = comentario.autor?.tipo;
  // Direcionamento: sem isto a escolha do "Para:" ficava só no banco e quem
  // recebia não sabia que o recado era pra ele.
  const paraMim = !!comentario.destinatario_id && comentario.destinatario_id === usuarioId;
  const paraQuem = paraMim
    ? "Para você"
    : comentario.destinatario
      ? "Para " + (comentario.destinatario.nome ?? "(sem nome)")
      : null;

  return (
    <div
      id={"foco-" + comentario.id}
      className={"flex " + (meu ? "justify-end" : "justify-start")}
    >
      <div
        className={
          "group max-w-[85%] sm:max-w-[75%] rounded-lg px-3 py-2 " +
          (meu ? "bg-primary text-primary-foreground" : "bg-muted text-foreground") +
          (destacado ? " ring-2 ring-[var(--gold)]" : "")
        }
      >
        {!meu && (
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-[11px] font-medium">{autorNome}</span>
            <span className={"text-[9px] px-1 rounded " + tipoBadgeClasses(tipo)}>
              {tipoBadgeLabel(tipo)}
            </span>
          </div>
        )}
        {/* A quem o recado foi endereçado. "Para você" ganha destaque porque é
            o que faz a pessoa saber que a bola está com ela. */}
        {paraQuem && (
          <div
            className={
              "mb-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium " +
              (meu
                ? "bg-primary-foreground/15 text-primary-foreground"
                : paraMim
                  ? "bg-[var(--gold-soft)]/60 border border-[var(--gold)]/40 text-foreground"
                  : "bg-background/60 text-muted-foreground")
            }
          >
            <AtSign className="h-2.5 w-2.5" />
            {paraQuem}
          </div>
        )}
        <p className="text-sm whitespace-pre-wrap break-words">{comentario.texto}</p>
        <div className={"flex items-center gap-2 mt-1 " + (meu ? "justify-end" : "")}>
          <span
            className={
              "text-[10px] " +
              (meu ? "text-primary-foreground/70" : "text-muted-foreground")
            }
          >
            {formatDateTime(comentario.created_at)}
          </span>
          {podeExcluir && (
            <button
              type="button"
              onClick={onExcluir}
              disabled={excluindo}
              aria-label="Excluir"
              className={
                "opacity-0 group-hover:opacity-100 transition-opacity " +
                (meu
                  ? "text-primary-foreground/70 hover:text-primary-foreground"
                  : "text-muted-foreground hover:text-destructive")
              }
            >
              {excluindo ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Trash2 className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ===========================================================================
// Tab: Repasses
// ===========================================================================

interface TabRepassesProps {
  casoId: string;
  repasses: Array<Repasse>;
  parceiroId: string | null;
  isInterno: boolean;
  onChange: () => void;
}

function TabRepasses(props: TabRepassesProps) {
  const { casoId, repasses, parceiroId, isInterno, onChange } = props;
  const [aberto, setAberto] = useState(false);
  const [totalRecebido, setTotalRecebido] = useState("");
  const [pctRepasse, setPctRepasse] = useState("30");
  const [pctParceiro, setPctParceiro] = useState(30);
  const [statusInicial, setStatusInicial] = useState("previsto");
  const [salvando, setSalvando] = useState(false);

  // Busca o % de repasse padrão do parceiro para pré-preencher o cálculo.
  useEffect(() => {
    if (!parceiroId) return;
    (async () => {
      const { data } = await supabase
        .from("usuarios")
        .select("percentual_parceiro")
        .eq("id", parceiroId)
        .maybeSingle();
      const pct = (data as { percentual_parceiro?: number } | null)
        ?.percentual_parceiro;
      if (pct != null) {
        setPctParceiro(Number(pct));
        setPctRepasse(String(pct));
      }
    })();
  }, [parceiroId]);

  // Valor do repasse = total recebido × % do parceiro (2 casas).
  const totalNum = parseFloat((totalRecebido || "").replace(",", "."));
  const pctNum = parseFloat((pctRepasse || "").replace(",", "."));
  const valorRepasse =
    !isNaN(totalNum) && totalNum > 0 && !isNaN(pctNum)
      ? Math.round(totalNum * pctNum) / 100
      : 0;

  const lista = isInterno ? repasses : repasses.filter((r) => r.parceiro_id === parceiroId);

  const total = lista.reduce((acc, r) => acc + (r.valor || 0), 0);
  const pago = lista.filter((r) => r.status === "pago").reduce((acc, r) => acc + (r.valor || 0), 0);
  const aPagar = lista
    .filter((r) => r.status === "a_pagar")
    .reduce((acc, r) => acc + (r.valor || 0), 0);
  const previsto = lista
    .filter((r) => r.status === "previsto")
    .reduce((acc, r) => acc + (r.valor || 0), 0);

  async function adicionar() {
    if (!parceiroId) {
      toast.error("Caso sem parceiro indicador.");
      return;
    }
    if (isNaN(totalNum) || totalNum <= 0) {
      toast.error("Informe o valor total recebido");
      return;
    }
    if (valorRepasse <= 0) {
      toast.error("Valor de repasse inválido");
      return;
    }
    setSalvando(true);
    try {
      const resp = await supabase.from("repasses").insert({
        caso_id: casoId,
        parceiro_id: parceiroId,
        valor: valorRepasse,
        percentual: Math.min(100, Math.max(0, pctNum || pctParceiro)),
        status: statusInicial,
      });
      if (resp.error) throw resp.error;
      toast.success("Repasse registrado");
      setTotalRecebido("");
      setAberto(false);
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao registrar repasse");
    } finally {
      setSalvando(false);
    }
  }

  async function atualizarStatus(r: Repasse, novoStatus: string) {
    try {
      const update: { status: string; data_pagamento?: string | null } = {
        status: novoStatus,
      };
      if (novoStatus === "pago") {
        update.data_pagamento = hojeChaveBR();
      }
      const resp = await supabase.from("repasses").update(update).eq("id", r.id);
      if (resp.error) throw resp.error;
      toast.success("Repasse atualizado");
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao atualizar repasse");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">Repasses</CardTitle>
            <CardDescription>
              Honorários do parceiro indicador ({pctParceiro}%).
            </CardDescription>
          </div>
          {isInterno && parceiroId && (
            <Dialog open={aberto} onOpenChange={setAberto}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  Novo repasse
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Registrar repasse</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <div>
                      <Label className="text-xs">Valor total recebido (R$)</Label>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={totalRecebido}
                        onChange={(e) => setTotalRecebido(e.target.value)}
                      />
                    </div>
                    <div className="w-20">
                      <Label className="text-xs">% parceiro</Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        value={pctRepasse}
                        onChange={(e) => setPctRepasse(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                    Repasse ao parceiro:{" "}
                    <span className="font-semibold">{formatMoney(valorRepasse)}</span>
                  </div>
                  <div>
                    <Label className="text-xs">Status inicial</Label>
                    <Selecao
  value={statusInicial}
  onChange={setStatusInicial}
  opcoes={[
    { value: "previsto", label: "Previsto" },
    { value: "a_pagar", label: "A pagar" },
    { value: "pago", label: "Pago" },
  ]}
/>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setAberto(false)} disabled={salvando}>
                    Cancelar
                  </Button>
                  <Button onClick={adicionar} disabled={salvando}>
                    {salvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Registrar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="border rounded-md p-3">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-base font-medium">{formatMoney(total)}</p>
          </div>
          <div className="border rounded-md p-3">
            <p className="text-xs text-muted-foreground">Previsto</p>
            <p className="text-base font-medium text-muted-foreground">{formatMoney(previsto)}</p>
          </div>
          <div className="border rounded-md p-3">
            <p className="text-xs text-muted-foreground">A pagar</p>
            <p className="text-base font-medium text-warning">{formatMoney(aPagar)}</p>
          </div>
          <div className="border rounded-md p-3">
            <p className="text-xs text-muted-foreground">Pago</p>
            <p className="text-base font-medium text-success">{formatMoney(pago)}</p>
          </div>
        </div>

        {lista.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Nenhum repasse registrado.
          </p>
        ) : (
          <ul className="space-y-2">
            {lista.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 border rounded-md p-3 flex-wrap"
              >
                <div>
                  <p className="text-sm font-medium">{formatMoney(r.valor)}</p>
                  <p className="text-xs text-muted-foreground">
                    Criado em {formatDate(r.created_at)}
                    {r.data_pagamento ? " - Pago em " + formatDate(r.data_pagamento) : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={r.status === "pago" ? "default" : "outline"}>
                    {STATUS_REPASSE_LABEL[r.status] || r.status}
                  </Badge>
                  {isInterno && r.status !== "pago" && (
                    <Selecao
  value={r.status}
  onChange={(v) => atualizarStatus(r, v)}
  opcoes={[
    { value: "previsto", label: "Previsto" },
    { value: "a_pagar", label: "A pagar" },
    { value: "pago", label: "Pago" },
  ]}
  className="h-8 w-32 text-xs"
/>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ===========================================================================
// Tab: Processos (so interno)
// ===========================================================================

interface TabProcessosProps {
  casoId: string;
  cliente: Cliente;
  usuarioId: string | null;
  isInterno: boolean;
  processosAdmin: Array<ProcessoAdmin>;
  processosJudiciais: Array<ProcessoJudicial>;
  // Setters do pai: gravar devolve a linha criada na MESMA ida ao banco
  // (.select().single()), entao ela entra na lista na hora. A recarga completa
  // vira so conferencia, em segundo plano (Naira, 2026-09-07).
  setProcessosAdmin: React.Dispatch<React.SetStateAction<Array<ProcessoAdmin>>>;
  setProcessosJudiciais: React.Dispatch<React.SetStateAction<Array<ProcessoJudicial>>>;
  focoId?: string;
  onChange: () => void | Promise<void>;
}

interface ResultadoBuscaLM {
  score: number;
  idprocessos: string | number;
  numero_processo: string;
  poloativo_nome: string;
  tribunal: string | null;
  juizo: string | null;
  processo_tema: string | null;
  inbox_atual: string | null;
}

function TabProcessos(props: TabProcessosProps) {
  // acoes de escrita dependem da permissao do vinculo (RBAC), nao do modo interno
  const { pode } = useAuth();
  const integracoes = useIntegracoesEscritorio();
  const tiposBeneficio = useTiposBeneficio();
  const {
    casoId,
    cliente,
    usuarioId,
    isInterno,
    processosAdmin,
    processosJudiciais,
    setProcessosAdmin,
    setProcessosJudiciais,
    focoId,
    onChange,
  } = props;
  const foco = useFocoItem(focoId);

  const [abrirAdmin, setAbrirAdmin] = useState(false);
  const [editAdminId, setEditAdminId] = useState<string | null>(null);
  const [numReq, setNumReq] = useState("");
  const [dataProtocolo, setDataProtocolo] = useState("");
  const [decisao, setDecisao] = useState("");
  const [dataDecisao, setDataDecisao] = useState("");
  const [numeroBeneficio, setNumeroBeneficio] = useState("");
  const [etapaAdmin, setEtapaAdmin] = useState("");
  const [parentAdmin, setParentAdmin] = useState("");
  const [tipoBeneficioAdmin, setTipoBeneficioAdmin] = useState("");
  const [salvandoAdmin, setSalvandoAdmin] = useState(false);

  const [abrirJud, setAbrirJud] = useState(false);
  const [editJudId, setEditJudId] = useState<string | null>(null);
  const [numProcesso, setNumProcesso] = useState("");
  const [vara, setVara] = useState("");
  const [comarca, setComarca] = useState("");
  const [uf, setUf] = useState("");
  const [dataDist, setDataDist] = useState("");
  const [situacaoJud, setSituacaoJud] = useState<"em_andamento" | "encerrado">("em_andamento");
  const [encerradoEm, setEncerradoEm] = useState("");
  const [etapaJud, setEtapaJud] = useState("");
  const [parentJud, setParentJud] = useState("");
  const [salvandoJud, setSalvandoJud] = useState(false);

  const [excluindo, setExcluindo] = useState<ProcNode | null>(null);
  const [excluindoLoading, setExcluindoLoading] = useState(false);

  // Quando a Naira cola/digita o número do processo judicial:
  //  1. Parse CNJ local — auto-preenche Tribunal/UF na hora pelo TR.
  //  2. Quando o número está completo (20 dígitos), consulta o DataJud
  //     (CNJ) pra puxar comarca (município) e vara (órgão julgador).
  // Não sobrescreve campos já preenchidos manualmente.
  const ultimaConsultaRef = useRef<string>("");
  const [consultandoDataJud, setConsultandoDataJud] = useState(false);

  function aoDigitarNumProcesso(novo: string) {
    setNumProcesso(novo);
    const parsed = parseCnj(novo);
    if (!parsed.valido) return;
    // Quando o número está válido (20 dígitos), o tribunal/UF são
    // determinísticos: SEMPRE sobrescreve. Isso evita state preso de
    // outras tentativas e bugs de "(atual)" no select.
    if (parsed.tribunal) setVara(parsed.tribunal);
    if (parsed.uf) setUf(parsed.uf);

    // Consulta DataJud só uma vez por número.
    const digitos = novo.replace(/\D/g, "");
    if (digitos === ultimaConsultaRef.current) return;
    ultimaConsultaRef.current = digitos;
    setConsultandoDataJud(true);
    supabase.functions
      .invoke("cnj-consulta-processo", {
        body: { numero: novo },
        headers: { "x-region": "sa-east-1" },
      })
      .then(({ data }) => {
        if (!data?.encontrado) return;
        // DataJud é fonte autoritativa: sobrescreve comarca/vara/UF também.
        if (data.comarca) setComarca(data.comarca);
        if (data.tribunal) setVara(data.tribunal);
        if (data.uf) setUf(data.uf);
      })
      .catch(() => {})
      .finally(() => setConsultandoDataJud(false));
  }

  // ---- Arvore de processos (admin + judicial num mesmo formato) ----
  const allNodes = useMemo<Array<ProcNode>>(
    () => [
      ...processosAdmin.map((p) => ({
        tipo: "admin" as const,
        id: p.id,
        parent_id: p.parent_id,
        parent_tipo: p.parent_tipo,
        etapa_tipo: p.etapa_tipo,
        numero: p.numero_requerimento,
        admin: p,
      })),
      ...processosJudiciais.map((p) => ({
        tipo: "judicial" as const,
        id: p.id,
        parent_id: p.parent_id,
        parent_tipo: p.parent_tipo,
        etapa_tipo: p.etapa_tipo,
        numero: p.numero_processo,
        judicial: p,
      })),
    ],
    [processosAdmin, processosJudiciais],
  );

  const idSet = useMemo(() => new Set(allNodes.map((n) => n.id)), [allNodes]);
  // Pai inexistente (registro removido) => tratamos como raiz, pra nao sumir.
  const isRaiz = (n: ProcNode) => !n.parent_id || !idSet.has(n.parent_id);
  const childrenOf = (id: string) => allNodes.filter((n) => n.parent_id === id);

  function descendantes(rootId: string): Set<string> {
    const out = new Set<string>();
    const pilha = [rootId];
    while (pilha.length) {
      const cur = pilha.pop() as string;
      for (const n of allNodes) {
        if (n.parent_id === cur && !out.has(n.id)) {
          out.add(n.id);
          pilha.push(n.id);
        }
      }
    }
    return out;
  }

  // Opcoes de pai: todos os processos menos o proprio e seus descendentes (evita ciclo).
  function parentOptions(selfId: string | null): Array<ProcNode> {
    const bloqueados = new Set<string>();
    if (selfId) {
      bloqueados.add(selfId);
      for (const d of descendantes(selfId)) bloqueados.add(d);
    }
    return allNodes.filter((n) => !bloqueados.has(n.id));
  }

  function nodeLabel(n: ProcNode): string {
    const t = n.tipo === "admin" ? "Adm" : "Jud";
    const num = n.numero || "(sem número)";
    return t + " . " + num + (n.etapa_tipo ? " . " + n.etapa_tipo : "");
  }

  function resetAdmin() {
    setEditAdminId(null);
    setNumReq("");
    setDataProtocolo("");
    setDecisao("");
    setDataDecisao("");
    setNumeroBeneficio("");
    setEtapaAdmin("");
    setParentAdmin("");
    setTipoBeneficioAdmin("");
  }
  function abrirNovoAdmin(parentId = "") {
    resetAdmin();
    setParentAdmin(parentId);
    setAbrirAdmin(true);
  }
  function abrirEditarAdmin(p: ProcessoAdmin) {
    setEditAdminId(p.id);
    setNumReq(p.numero_requerimento || "");
    setDataProtocolo(p.data_protocolo || "");
    setDecisao(p.decisao || "");
    setDataDecisao(p.data_decisao || "");
    setNumeroBeneficio(p.numero_beneficio || "");
    setEtapaAdmin(p.etapa_tipo || "");
    setParentAdmin(p.parent_id || "");
    setTipoBeneficioAdmin(p.tipo_beneficio || "");
    setAbrirAdmin(true);
  }

  function resetJud() {
    setEditJudId(null);
    setNumProcesso("");
    setVara("");
    setComarca("");
    setUf("");
    setDataDist("");
    setSituacaoJud("em_andamento");
    setEncerradoEm("");
    setEtapaJud("");
    setParentJud("");
  }
  function abrirNovoJud(parentId = "") {
    resetJud();
    setParentJud(parentId);
    setAbrirJud(true);
  }
  function abrirEditarJud(p: ProcessoJudicial) {
    setEditJudId(p.id);
    setNumProcesso(p.numero_processo || "");
    setVara(p.vara || "");
    setComarca(p.comarca || "");
    setUf(p.uf || "");
    setDataDist(p.data_distribuicao || "");
    setSituacaoJud(p.situacao ?? "em_andamento");
    setEncerradoEm(p.encerrado_em || "");
    setEtapaJud(p.etapa_tipo || "");
    setParentJud(p.parent_id || "");
    setAbrirJud(true);
  }

  // Checa numero duplicado (global) usando a coluna normalizada do banco.
  // Se a coluna ainda nao existir (migration nao aplicada), nao bloqueia aqui
  // e deixa o indice unico do banco ser a rede de seguranca.
  async function numeroDuplicado(
    tabela: "processos_admin" | "processos_judiciais",
    colunaNorm: string,
    numero: string,
    ignoreId: string | null,
  ): Promise<{ id: string; caso_id: string } | null> {
    const norm = numero.replace(/\D/g, "");
    if (!norm) return null;
    const resp = await supabase.from(tabela).select("id, caso_id").eq(colunaNorm, norm).limit(1);
    if (resp.error) return null;
    const found = (resp.data || [])[0] as { id: string; caso_id: string } | undefined;
    if (found && found.id !== ignoreId) return found;
    return null;
  }

  // ---- Busca no Legalmail ----
  const [abrirBuscaLM, setAbrirBuscaLM] = useState(false);
  const [buscandoLM, setBuscandoLM] = useState(false);
  const [resultadosLM, setResultadosLM] = useState<Array<ResultadoBuscaLM>>([]);
  const [selecionadosLM, setSelecionadosLM] = useState<Set<string>>(new Set());
  const [importandoLM, setImportandoLM] = useState(false);

  async function buscarLegalmail() {
    setBuscandoLM(true);
    setResultadosLM([]);
    setSelecionadosLM(new Set());
    setAbrirBuscaLM(true);
    try {
      const resp = await supabase.functions.invoke("check-legalmail-nome", {
        body: { nome: cliente.nome },
      });
      if (resp.error) throw resp.error;
      const r = resp.data as {
        processos_similares?: Array<ResultadoBuscaLM>;
        error?: string;
      };
      if (r.error) {
        toast.error("Erro do Legalmail: " + r.error);
        return;
      }
      const lista = r.processos_similares || [];
      setResultadosLM(lista);
      if (lista.length === 0) {
        toast.message("Nenhum processo similar encontrado no Legalmail.");
      } else {
        toast.success(
          lista.length +
            " processo" +
            (lista.length === 1 ? "" : "s") +
            " similar" +
            (lista.length === 1 ? "" : "es") +
            " encontrado" +
            (lista.length === 1 ? "" : "s") +
            ".",
        );
      }
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao buscar no Legalmail");
    } finally {
      setBuscandoLM(false);
    }
  }

  function toggleSelecionadoLM(idStr: string) {
    setSelecionadosLM((prev) => {
      const next = new Set(prev);
      if (next.has(idStr)) {
        next.delete(idStr);
      } else {
        next.add(idStr);
      }
      return next;
    });
  }

  async function importarSelecionadosLM() {
    if (selecionadosLM.size === 0) {
      toast.error("Selecione ao menos um processo");
      return;
    }
    setImportandoLM(true);
    try {
      const ids = Array.from(selecionadosLM).map((s) => Number(s));
      const resp = await supabase.functions.invoke("sync-legalmail-caso", {
        body: {
          caso_id: casoId,
          usuario_id: usuarioId,
          idprocessos: ids,
        },
      });
      if (resp.error) throw resp.error;
      const r = resp.data as {
        processos_criados?: number;
        processos_atualizados?: number;
        movimentacoes_importadas?: number;
        movimentacoes_ja_existentes?: number;
        movimentacoes_ignoradas?: number;
        erros?: Array<{ idprocesso: number; motivo: string }>;
      };
      const pc = r.processos_criados || 0;
      const pa = r.processos_atualizados || 0;
      const mi = r.movimentacoes_importadas || 0;
      const mj = r.movimentacoes_ja_existentes || 0;
      const mig = r.movimentacoes_ignoradas || 0;
      let msg = "Importado: ";
      msg += pc + " novo" + (pc === 1 ? "" : "s") + ", ";
      msg += pa + " atualizado" + (pa === 1 ? "" : "s") + ". ";
      msg += mi + " movimentaç" + (mi === 1 ? "ão" : "ões") + " importada" + (mi === 1 ? "" : "s");
      if (mj > 0) {
        msg += " (" + mj + " já existia" + (mj === 1 ? "" : "m") + ")";
      }
      if (mig > 0) {
        msg +=
          ". " +
          mig +
          " mov" +
          (mig === 1 ? "" : "s") +
          " ignorada" +
          (mig === 1 ? "" : "s") +
          " pela whitelist";
      }
      msg += ".";
      toast.success(msg);
      if (r.erros && r.erros.length > 0) {
        console.warn("erros no import legalmail:", r.erros);
        const detalhe = r.erros
          .slice(0, 3)
          .map((e) => "#" + e.idprocesso + ": " + e.motivo)
          .join(" | ");
        const resto = r.erros.length > 3 ? " (+" + (r.erros.length - 3) + ")" : "";
        toast.warning(r.erros.length + " erro(s) durante importação", {
          description: detalhe + resto,
          duration: 15000,
        });
      }
      setAbrirBuscaLM(false);
      setResultadosLM([]);
      setSelecionadosLM(new Set());
      onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao importar do Legalmail");
    } finally {
      setImportandoLM(false);
    }
  }

  async function salvarAdmin() {
    if (numReq.trim()) {
      const dup = await numeroDuplicado(
        "processos_admin",
        "numero_req_normalizado",
        numReq,
        editAdminId,
      );
      if (dup) {
        toast.error(
          dup.caso_id === casoId
            ? "Já existe um processo administrativo com esse número neste caso."
            : "Esse número de requerimento já está cadastrado em outro caso.",
        );
        return;
      }
    }
    setSalvandoAdmin(true);
    try {
      const parentTipo = parentAdmin
        ? (allNodes.find((n) => n.id === parentAdmin)?.tipo ?? null)
        : null;
      const payload = {
        caso_id: casoId,
        numero_requerimento: numReq.trim() || null,
        data_protocolo: dataProtocolo || null,
        decisao: decisao.trim() || null,
        data_decisao: dataDecisao || null,
        numero_beneficio: numeroBeneficio.trim() || null,
        etapa_tipo: etapaAdmin || null,
        parent_id: parentAdmin || null,
        parent_tipo: parentTipo,
        tipo_beneficio: tipoBeneficioAdmin || null,
      };
      // .select().single() devolve a linha gravada na mesma ida: da pra por na
      // lista sem esperar a recarga (Naira, 2026-09-07 — antes o dialog fechava
      // e a tela ficava ~3,4 s mostrando dado velho).
      const resp = editAdminId
        ? await supabase
            .from("processos_admin")
            .update(payload)
            .eq("id", editAdminId)
            .select("*")
            .single()
        : await supabase.from("processos_admin").insert(payload).select("*").single();
      if (resp.error) throw resp.error;
      const linha = resp.data as ProcessoAdmin | null;
      if (linha) {
        // A lista vem ordenada por created_at desc: novo entra em cima.
        setProcessosAdmin((atual) =>
          editAdminId ? atual.map((p) => (p.id === linha.id ? linha : p)) : [linha, ...atual],
        );
        // Recarga completa so pra conferir (o aviso "Atualizando…" avisa).
        void onChange();
      } else {
        // Sem a linha de volta (RLS, por exemplo) nao da pra ser otimista:
        // segura o botao ate a recarga trazer a verdade.
        await onChange();
      }
      toast.success(
        editAdminId ? "Processo administrativo atualizado" : "Processo administrativo registrado",
      );
      resetAdmin();
      setAbrirAdmin(false);
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string; code?: string };
      toast.error(
        errObj.code === "23505"
          ? "Número já cadastrado no sistema: esse requerimento já existe."
          : errObj.message || "Erro ao registrar processo",
      );
    } finally {
      setSalvandoAdmin(false);
    }
  }

  async function salvarJud() {
    const faltando: Array<string> = [];
    if (!numProcesso.trim()) faltando.push("Número do processo");
    if (!vara.trim()) faltando.push("Tribunal");
    if (!comarca.trim()) faltando.push("Comarca");
    if (!uf.trim()) faltando.push("UF");
    if (!dataDist) faltando.push("Data da distribuição");
    if (faltando.length > 0) {
      toast.error("Preencha os campos obrigatórios: " + faltando.join(", "));
      return;
    }
    if (numProcesso.trim()) {
      const dup = await numeroDuplicado(
        "processos_judiciais",
        "numero_proc_normalizado",
        numProcesso,
        editJudId,
      );
      if (dup) {
        toast.error(
          dup.caso_id === casoId
            ? "Já existe um processo judicial com esse número neste caso."
            : "Esse número de processo já está cadastrado em outro caso.",
        );
        return;
      }
    }
    setSalvandoJud(true);
    try {
      const parentTipo = parentJud
        ? (allNodes.find((n) => n.id === parentJud)?.tipo ?? null)
        : null;
      const payload = {
        caso_id: casoId,
        numero_processo: numProcesso.trim() || null,
        vara: vara.trim() || null,
        comarca: comarca.trim() || null,
        uf: uf.trim() || null,
        data_distribuicao: dataDist || null,
        situacao: situacaoJud,
        encerrado_em: situacaoJud === "encerrado" ? encerradoEm || null : null,
        etapa_tipo: etapaJud || null,
        parent_id: parentJud || null,
        parent_tipo: parentTipo,
      };
      const resp = editJudId
        ? await supabase
            .from("processos_judiciais")
            .update(payload)
            .eq("id", editJudId)
            .select("*")
            .single()
        : await supabase.from("processos_judiciais").insert(payload).select("*").single();
      if (resp.error) throw resp.error;
      const linha = resp.data as ProcessoJudicial | null;
      if (linha) {
        setProcessosJudiciais((atual) =>
          editJudId ? atual.map((p) => (p.id === linha.id ? linha : p)) : [linha, ...atual],
        );
        void onChange();
      } else {
        await onChange();
      }
      toast.success(editJudId ? "Processo judicial atualizado" : "Processo judicial registrado");
      resetJud();
      setAbrirJud(false);
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string; code?: string };
      toast.error(
        errObj.code === "23505"
          ? "Número já cadastrado no sistema: esse processo já existe."
          : errObj.message || "Erro ao registrar processo",
      );
    } finally {
      setSalvandoJud(false);
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const node = excluindo;
    setExcluindoLoading(true);
    try {
      // Religa os filhos ao "avo" (pai do no excluido) pra nao deixar orfaos.
      const temFilhos = allNodes.some((n) => n.parent_id === node.id);
      if (temFilhos) {
        const upd = { parent_id: node.parent_id, parent_tipo: node.parent_tipo };
        const r1 = await supabase.from("processos_admin").update(upd).eq("parent_id", node.id);
        if (r1.error) throw r1.error;
        const r2 = await supabase.from("processos_judiciais").update(upd).eq("parent_id", node.id);
        if (r2.error) throw r2.error;
      }
      const tabela = node.tipo === "admin" ? "processos_admin" : "processos_judiciais";
      const del = await supabase.from(tabela).delete().eq("id", node.id);
      if (del.error) throw del.error;
      // Some da lista na hora. Os filhos religados ao "avo" vem na recarga.
      if (node.tipo === "admin") {
        setProcessosAdmin((atual) => atual.filter((p) => p.id !== node.id));
      } else {
        setProcessosJudiciais((atual) => atual.filter((p) => p.id !== node.id));
      }
      toast.success("Processo excluído");
      setExcluindo(null);
      void onChange();
    } catch (err) {
      console.error(err);
      const errObj = err as { message?: string };
      toast.error(errObj.message || "Erro ao excluir processo");
    } finally {
      setExcluindoLoading(false);
    }
  }

  function renderNode(node: ProcNode, depth: number) {
    const filhos = childrenOf(node.id);
    return (
      <li key={node.tipo + ":" + node.id} className="space-y-2">
        <div
          id={"foco-" + node.id}
          className={"border rounded-md p-3 " + (foco === node.id ? DESTAQUE_CLASSE : "")}
        >
          {/* Selo de fase: divisão clara entre administrativo e judicial,
              mesmo quando um está aninhado sob o outro. */}
          <div className="mb-1.5">
            <span
              className={
                "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide " +
                (node.tipo === "admin"
                  ? "bg-muted text-muted-foreground"
                  : "bg-[var(--gold)]/15 text-foreground")
              }
            >
              {node.tipo === "admin" ? "Fase administrativa" : "Fase judicial"}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-medium">
                  {node.tipo === "admin" ? "Req.: " : "Processo: "}
                  <span className="font-mono tabular-nums">{node.numero || "-"}</span>
                </p>
                {node.etapa_tipo && (
                  <Badge variant="outline" className="text-xs">
                    {node.etapa_tipo}
                  </Badge>
                )}
                {node.admin?.tipo_beneficio && (
                  <Badge variant="outline" className="text-xs">
                    {node.admin.tipo_beneficio}
                  </Badge>
                )}
              </div>
              {node.tipo === "admin" ? (
                <>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {node.admin?.data_protocolo
                      ? "Protocolado em " + formatDate(node.admin.data_protocolo)
                      : "Sem data de protocolo"}
                    {node.admin?.data_decisao
                      ? " - Decidido em " + formatDate(node.admin.data_decisao)
                      : ""}
                  </p>
                  {node.admin?.decisao && (
                    <Badge variant="outline" className="mt-1">
                      {node.admin.decisao}
                    </Badge>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {node.judicial?.vara ? node.judicial.vara + " - " : ""}
                  {node.judicial?.comarca ? node.judicial.comarca : ""}
                  {node.judicial?.uf ? "/" + node.judicial.uf : ""}
                  {node.judicial?.data_distribuicao
                    ? " - Distribuído em " + formatDate(node.judicial.data_distribuicao)
                    : ""}
                  {node.judicial?.situacao === "encerrado" &&
                    " - Encerrado" +
                      (node.judicial.encerrado_em ? " em " + formatDate(node.judicial.encerrado_em) : "")}
                </p>
              )}
            </div>
            {isInterno && pode("casos:editar") && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() =>
                      node.tipo === "admin"
                        ? abrirEditarAdmin(node.admin as ProcessoAdmin)
                        : abrirEditarJud(node.judicial as ProcessoJudicial)
                    }
                  >
                    <Pencil className="h-4 w-4 mr-2" />
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => abrirNovoAdmin(node.id)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Sub-processo administrativo
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => abrirNovoJud(node.id)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Sub-processo judicial
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setExcluindo(node)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Excluir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        {filhos.length > 0 && (
          // Conector: linha vertical ligando o processo-pai aos derivados
          // (ex.: o judicial que nasceu do requerimento administrativo).
          <ul className="space-y-2 ml-4 pl-4 border-l-2 border-[var(--gold)]/30">
            {filhos.map((c) => renderNode(c, depth + 1))}
          </ul>
        )}
      </li>
    );
  }

  const adminRaizes = allNodes.filter((n) => n.tipo === "admin" && isRaiz(n));
  const judRaizes = allNodes.filter((n) => n.tipo === "judicial" && isRaiz(n));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Processos administrativos</CardTitle>
              <CardDescription>Requerimentos protocolados no INSS.</CardDescription>
            </div>
            {isInterno && pode("casos:editar") && (
              <Button size="sm" onClick={() => abrirNovoAdmin()}>
                <Plus className="h-4 w-4 mr-2" />
                Novo
              </Button>
            )}
            <Dialog open={abrirAdmin} onOpenChange={setAbrirAdmin}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editAdminId
                      ? "Editar processo administrativo"
                      : "Novo processo administrativo"}
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs">Número do requerimento</Label>
                    <Input
                      value={numReq}
                      onChange={(e) => setNumReq(e.target.value)}
                      placeholder="0000000000000000"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Tipo de benefício</Label>
                    <Selecao
                      value={tipoBeneficioAdmin || "__none__"}
                      onChange={(v) => setTipoBeneficioAdmin(v === "__none__" ? "" : v)}
                      placeholder="Selecione o benefício"
                      opcoes={[
                        { value: "__none__", label: "Não informado" },
                        // valor fora da lista (desativado nas Configurações): fica visível
                        ...(tipoBeneficioAdmin && !tiposBeneficio.includes(tipoBeneficioAdmin)
                          ? [{ value: tipoBeneficioAdmin, label: `${tipoBeneficioAdmin} (atual)` }]
                          : []),
                        ...tiposBeneficio.map((b) => ({ value: b, label: b })),
                      ]}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Processo de origem (pai)</Label>
                    <Selecao
  value={parentAdmin || "__none__"}
  onChange={(v) => setParentAdmin(v === "__none__" ? "" : v)}
  opcoes={[
    { value: "__none__", label: "Nenhum (principal)" },
    ...parentOptions(editAdminId).map((n) => ({ value: n.id, label: nodeLabel(n) })),
  ]}
  placeholder="Nenhum (principal)"
/>
                  </div>
                  <div>
                    <Label className="text-xs">Data do protocolo</Label>
                    <Input
                      type="date"
                      value={dataProtocolo}
                      onChange={(e) => setDataProtocolo(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Decisão (se houver)</Label>
                    <Input
                      value={decisao}
                      onChange={(e) => setDecisao(e.target.value)}
                      placeholder="Ex.: deferido, indeferido, em exigência..."
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Data da decisão</Label>
                    <Input
                      type="date"
                      value={dataDecisao}
                      onChange={(e) => setDataDecisao(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Número do benefício (NB)</Label>
                    <Input
                      value={numeroBeneficio}
                      onChange={(e) => setNumeroBeneficio(e.target.value)}
                      placeholder="Ex.: 123.456.789-0"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="ghost"
                    onClick={() => setAbrirAdmin(false)}
                    disabled={salvandoAdmin}
                  >
                    Cancelar
                  </Button>
                  <Button onClick={salvarAdmin} disabled={salvandoAdmin}>
                    {salvandoAdmin && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                    Salvar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {adminRaizes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Nenhum processo administrativo registrado.
            </p>
          ) : (
            <ul className="space-y-2">{adminRaizes.map((n) => renderNode(n, 0))}</ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">Processos judiciais</CardTitle>
              <CardDescription>Ações ajuizadas relacionadas ao caso.</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isInterno && pode("casos:editar") && integracoes.tem("legalmail") === true && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={buscarLegalmail}
                  disabled={buscandoLM || !cliente.nome}
                  title="Buscar processos no Legalmail pelo nome do cliente"
                >
                  {buscandoLM && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                  <Search className="h-4 w-4 mr-1" />
                  Buscar no Legalmail
                </Button>
              )}
              {isInterno && pode("casos:editar") && (
                <Button size="sm" onClick={() => abrirNovoJud()}>
                  <Plus className="h-4 w-4 mr-2" />
                  Novo
                </Button>
              )}
              <Dialog open={abrirJud} onOpenChange={setAbrirJud}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>
                      {editJudId ? "Editar processo judicial" : "Novo processo judicial"}
                    </DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">Número do processo *</Label>
                      <Input
                        value={numProcesso}
                        onChange={(e) => aoDigitarNumProcesso(e.target.value)}
                        placeholder="0000000-00.0000.0.00.0000"
                      />
                      {(() => {
                        const p = parseCnj(numProcesso);
                        if (!p.valido || !p.tribunal) return null;
                        return (
                          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 flex-wrap">
                            <span>
                              Identificado: {p.tribunal}
                              {p.uf ? ` (${p.uf})` : ""} · {p.segmento} · ano {p.ano}
                            </span>
                            {consultandoDataJud && (
                              <span className="inline-flex items-center gap-1">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                Consultando DataJud…
                              </span>
                            )}
                          </p>
                        );
                      })()}
                    </div>
                    <div>
                      <Label className="text-xs">Processo de origem (pai)</Label>
                      <Selecao
  value={parentJud || "__none__"}
  onChange={(v) => setParentJud(v === "__none__" ? "" : v)}
  opcoes={[
    { value: "__none__", label: "Nenhum (principal)" },
    ...parentOptions(editJudId).map((n) => ({ value: n.id, label: nodeLabel(n) })),
  ]}
  placeholder="Nenhum (principal)"
/>
                    </div>
                    <div>
                      <Label className="text-xs">Tribunal *</Label>
                      <Selecao
                        value={vara || undefined}
                        onChange={setVara}
                        placeholder="Selecione o tribunal"
                        opcoes={[
                          // Valor fora das listas (tribunal antigo ou digitado):
                          // continua visível, sem grupo, no topo.
                          ...(vara && !TRIBUNAIS.includes(vara)
                            ? [{ value: vara, label: `${vara} (atual)` }]
                            : []),
                          ...TRIBUNAIS_FEDERAIS.map((t) => ({
                            value: t,
                            label: t,
                            grupo: "Justiça Federal",
                          })),
                          ...TRIBUNAIS_ESTADUAIS.map((t) => ({
                            value: t,
                            label: t,
                            grupo: "Justiça Estadual",
                          })),
                        ]}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Comarca *</Label>
                        <Input
                          value={comarca}
                          onChange={(e) => setComarca(e.target.value)}
                          placeholder="Ex.: São Paulo"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">UF *</Label>
                        <Input
                          value={uf}
                          onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                          placeholder="SP"
                          maxLength={2}
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Data da distribuição *</Label>
                      <Input
                        type="date"
                        value={dataDist}
                        onChange={(e) => setDataDist(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-xs">Situação</Label>
                        <Selecao
                          value={situacaoJud}
                          onChange={(v) => setSituacaoJud(v as "em_andamento" | "encerrado")}
                          opcoes={[
                            { value: "em_andamento", label: "Em andamento" },
                            { value: "encerrado", label: "Encerrado" },
                          ]}
                          aria-label="Situação do processo"
                        />
                      </div>
                      {situacaoJud === "encerrado" && (
                        <div>
                          <Label className="text-xs">Encerrado em</Label>
                          <Input
                            type="date"
                            value={encerradoEm}
                            onChange={(e) => setEncerradoEm(e.target.value)}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <DialogFooter>
                    <Button
                      variant="ghost"
                      onClick={() => setAbrirJud(false)}
                      disabled={salvandoJud}
                    >
                      Cancelar
                    </Button>
                    <Button onClick={salvarJud} disabled={salvandoJud}>
                      {salvandoJud && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                      Salvar
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {judRaizes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Nenhum processo judicial registrado.
            </p>
          ) : (
            <ul className="space-y-2">{judRaizes.map((n) => renderNode(n, 0))}</ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={abrirBuscaLM} onOpenChange={setAbrirBuscaLM}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Processos no Legalmail</DialogTitle>
            <DialogDescription>
              Resultados de busca por nome para "{cliente.nome}". Marque os que quer importar.
            </DialogDescription>
          </DialogHeader>
          {buscandoLM && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground">
                Buscando no Legalmail (pode demorar alguns segundos)...
              </span>
            </div>
          )}
          {!buscandoLM && resultadosLM.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">
              Nenhum processo similar encontrado.
            </p>
          )}
          {!buscandoLM && resultadosLM.length > 0 && (
            <ul className="space-y-2">
              {resultadosLM.map((r) => {
                const idStr = String(r.idprocessos);
                const marcado = selecionadosLM.has(idStr);
                return (
                  <li key={idStr} className="border rounded-md p-3 flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => toggleSelecionadoLM(idStr)}
                      className="h-4 w-4 mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium">{r.numero_processo}</p>
                        <Badge variant="outline" className="text-xs" title="Similaridade do nome">
                          score {(r.score * 100).toFixed(0)}%
                        </Badge>
                        {r.inbox_atual && (
                          <Badge variant="secondary" className="text-xs">
                            {r.inbox_atual}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Polo ativo: {r.poloativo_nome}
                      </p>
                      {(r.juizo || r.tribunal) && (
                        <p className="text-xs text-muted-foreground">
                          {[r.juizo, r.tribunal].filter(Boolean).join(" - ")}
                        </p>
                      )}
                      {r.processo_tema && (
                        <p className="text-xs text-muted-foreground">Tema: {r.processo_tema}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAbrirBuscaLM(false)} disabled={importandoLM}>
              Cancelar
            </Button>
            <Button
              onClick={importarSelecionadosLM}
              disabled={importandoLM || buscandoLM || selecionadosLM.size === 0}
            >
              {importandoLM && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
              Importar selecionados ({selecionadosLM.size})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!excluindo}
        onOpenChange={(o) => {
          if (!o) setExcluindo(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir processo?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo && childrenOf(excluindo.id).length > 0
                ? "Este processo tem " +
                  childrenOf(excluindo.id).length +
                  " sub-processo(s). Eles serão mantidos e religados ao processo de origem deste. Esta ação não pode ser desfeita."
                : "Esta ação não pode ser desfeita."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindoLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmarExclusao();
              }}
              disabled={excluindoLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {excluindoLoading && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
