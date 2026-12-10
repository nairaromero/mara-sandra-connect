// Sheet (slide-in) para criar/editar tarefa. Reusado em /tarefas, na home
// (Minhas hoje) e na tab Tarefas do caso. "Aplicar template" só aparece
// quando há caso selecionado.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2, Trash2, ExternalLink, AlarmClock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Selecao } from "@/components/ui/selecao";
import { AvisoDeCarga } from "@/components/aviso-de-carga";
import { useCargaDoPainel } from "@/hooks/use-carga-do-painel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  atualizarTarefa,
  criarTarefa,
  listarCasosResumo,
  listarInternosAtivos,
  listarProcessosDoCaso,
  listarTemplates,
  obterContextoCaso,
  type ContextoCasoParaTemplate,
} from "@/lib/tarefas/queries";
import {
  criarTarefaAvisoFallback,
  enviarAvisoEvento,
  montarTextoAvisoEvento,
} from "@/lib/agenda/aviso";
import {
  extrairComprovante,
  extrairDePublicacao,
  limparCamposComprovante,
  mesmoNome,
  subirComprovanteDocumento,
  type CamposComprovante,
  NaoEAgendamento,
} from "@/lib/agenda/comprovante";
import { CampoComprovante } from "@/components/agenda/campo-comprovante";
import { prazoEmDiasNesteHorario } from "@/lib/tarefas/prazo-em-dias";
import { AvisoParceiroEvento } from "@/components/agenda/aviso-parceiro-evento";
import {
  PRIORIDADE_LABEL,
  STATUS_LABEL,
  STATUS_ORDEM,
  TIPO_LABEL,
  templateTemAgenda,
  templateCabeNoProcesso,
  ROTULO_NATUREZA,
  type ProcessoDoCasoOpcao,
  type TarefaComJoins,
  type TarefaStatus,
  type TarefaTemplateRow,
  type TarefaTipo,
} from "@/lib/tarefas/types";
import { buscarEventoMesmoDia, criarEvento } from "@/lib/agenda/queries";
import {
  SEM_PROCESSO,
  ehTokenJudicial,
  naturezaDoToken,
  processoDoToken,
  tokenDoProcesso,
  type ProcessoDoItem,
} from "@/lib/processos/token";
import type { AgendaTipo } from "@/lib/agenda/types";
import {
  calcularDueAtRelativo,
  dueAtDoPrazoFatal,
  fatalPorDiasUteis,
  prazoParceiroDoFatal,
} from "@/lib/agenda/helpers";
import {
  descreverAutoriaStatus,
  ehAnaliseInicial,
  ehPericiaEmSi,
  formatarDataHoraCurtaBR,
  formatarDueAtCurto,
  inputDateTimeValueFromIso,
  isoFromInputDateTime,
  nomeAmigavel,
  checklistPendente,
  substituirPlaceholders,
} from "@/lib/tarefas/helpers";
import { ConcluirTarefaDialog } from "@/components/tarefas/concluir-tarefa-dialog";
import type { SugestaoProximaTarefa } from "@/lib/tarefas/proxima-sugerida";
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
import { EtapasAcompanhamento } from "@/components/tarefas/etapas-acompanhamento";
import { AcompanhamentoPericia } from "@/components/tarefas/acompanhamento-pericia";
import { AcompanhamentoImplementacao } from "@/components/tarefas/acompanhamento-implementacao";
import { AcompanhamentoSolicitacaoCliente } from "@/components/tarefas/acompanhamento-solicitacao-cliente";
import { MontagemInicial } from "@/components/tarefas/montagem-inicial";
import { AnaliseCasoNovo } from "@/components/tarefas/analise-caso-novo";
import { AnaliseIndeferimento } from "@/components/tarefas/analise-indeferimento";
import { AguardandoExigencia, AnaliseDeferimento } from "@/components/tarefas/decisoes-janela";
import { ComparecimentoPericia } from "@/components/tarefas/comparecimento-pericia";
import { EnviarAvisoParceiro } from "@/components/tarefas/enviar-aviso-parceiro";
import { EtapaProvidenciarDocumento } from "@/components/tarefas/etapa-providenciar-documento";
import { EtapaCumprimentoExigencia } from "@/components/tarefas/etapa-cumprimento-exigencia";
import { EtapaProtocoloRealizado } from "@/components/tarefas/etapa-protocolo-realizado";
import { OrganizacaoDocumentos } from "@/components/tarefas/organizacao-documentos";
import { chaveDiaBR, dataHoraBR, ehFimDeSemanaBR, horaBR, hojeChaveBR } from "@/lib/fuso"
import { useDestaque } from "@/lib/destaque/destaque-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/use-auth";
import { periciaEhJudicial } from "@/lib/tarefas/pericia";
import { usePodeAcao } from "@/components/acao-protegida";
import {
  ETAPA_LABEL,
  avaliarAdiamento,
  buscarRelogio,
  buscarRelogiosDoCaso,
  relogioDoProcesso,
  mensagemTrava,
  recuaFimDeSemana,
  fatalEmDiasCorridos,
  relogioEtapasPrevistas,
  somarDias,
  relogioDaTarefa,
  resumoRelogio,
  type RelogioPrazo,
  type VeredictoAdiamento,
} from "@/lib/tarefas/relogio";
import { PedirProrrogacaoDialog } from "@/components/tarefas/relogio-prazo";
import { dataBR } from "@/lib/fuso";

type Modo =
  | {
      kind: "criar";
      casoIdInicial?: string | null;
      // Próxima tarefa sugerida pela IA ao concluir a anterior (card #306):
      // só PREENCHE o formulário — a pessoa confere e salva.
      sugestao?: SugestaoProximaTarefa | null;
    }
  | { kind: "editar"; tarefa: TarefaComJoins };

// Export pra outras telas abrirem o sheet (Atividades do caso, Agenda, Tarefas)
// sem redeclarar o Modo.
export type TarefaSheetModo = Modo;

interface Props {
  modo: Modo | null;                 // null = fechado
  onClose: () => void;
  onSaved: () => void;               // recarregar lista
  // Tarefa CONCLUÍDA aqui e a pessoa quer criar a próxima: o pai abre a criação,
  // com a sugestão da IA (card #306) ou em branco. Sem ele, concluir só fecha —
  // o popup não pede sugestão que não teria como virar tarefa.
  onConcluida?: (casoId: string | null, sugestao: SugestaoProximaTarefa | null) => void;
}

const TIPOS: TarefaTipo[] = ["interna", "prazo", "pericia", "pos_protocolo", "contato_cliente"];

// Valor único do select de processo: "" = nenhum, "admin:<id>" ou "judicial:<id>".
export function TarefaSheet({ modo, onClose, onSaved, onConcluida }: Props) {
  const aberto = modo !== null;
  const { marcar: marcarDestaque } = useDestaque();
  const { usuario, isAdmin } = useAuth();
  const editando = modo?.kind === "editar";
  // Salvar, Excluir e os blocos de etapa gravam em `tarefas` (e em `andamentos`).
  // Ao EDITAR, quem manda é a linha: com escopo `atribuidos` só a tarefa de quem
  // está logado. Ao CRIAR, basta ter a permissão (ele nasce responsável por ela).
  const tarefaAberta = modo?.kind === "editar" ? modo.tarefa : null;
  const podeMexer = usePodeAcao(
    tarefaAberta
      ? { escrever: "tarefas", linha: tarefaAberta as unknown as Record<string, unknown> }
      : { escrever: "tarefas" },
  );
  const tarefa = modo?.kind === "editar" ? modo.tarefa : null;

  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<TarefaTipo>("interna");
  // So pra tipo='pericia': true = a pericia EM SI (aparece na Agenda);
  // false = tarefa SOBRE a pericia (acompanhar resultado, contatar...).
  const [periciaEvento, setPericiaEvento] = useState(true);
  const [prioridade, setPrioridade] = useState<number>(3);
  const [status, setStatus] = useState<TarefaStatus>("a_fazer");
  const [casoId, setCasoId] = useState<string | null>(null);
  const [trocandoCaso, setTrocandoCaso] = useState(false);
  // Único valor para processo: "" = nenhum, "admin:<id>" ou "judicial:<id>".
  // "" = ainda não escolheu · SEM_PROCESSO = escolha consciente ·
  // "admin:<id>"/"judicial:<id>" = frente do caso. O processo decide a coluna
  // do kanban do parceiro (card #357), então escolher passou a ser obrigatório.
  const [processoToken, setProcessoToken] = useState<string>("");
  const [responsavelId, setResponsavelId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string>("");
  // Campo extra que aparece quando o template selecionado tem item
  // destino=agenda (ex: Perícia com parceiro). É o local da perícia.
  const [local, setLocal] = useState<string>("");

  // Campo extra que aparece quando o template tem item
  // destino=solicitacao_documento (ex: Exigência). É a lista/despacho do
  // INSS com os documentos pedidos — vai pra descrição da solicitação,
  // substituindo o placeholder {despacho} no template.
  const [docsExigencia, setDocsExigencia] = useState<string>("");
  // Prazo fatal informado ao aplicar template com item ancorado em
  // due_relative_to="prazo_fatal" (Exigência Judicial): "aaaa-mm-dd".
  const [prazoFatal, setPrazoFatal] = useState<string>("");
  // Data do indeferimento (template com a Análise de Indeferimento): é dela que
  // o relógio do caso conta os 10/20/25/30/40 dias (#397). "aaaa-mm-dd".
  const [dataIndeferimento, setDataIndeferimento] = useState<string>("");
  // Calculadora do fatal: data da publicação + prazo em dias úteis
  // (5/10/15/outro). Preenche prazoFatal, que segue editável — feriado não
  // é descontado, quem aplica confere.
  const [pubData, setPubData] = useState<string>("");
  const [prazoDias, setPrazoDias] = useState<string>("");
  const [prazoDiasCustom, setPrazoDiasCustom] = useState<string>("");

  const recalcularFatal = (pub: string, diasStr: string, custom: string) => {
    const dias = parseInt(diasStr === "outro" ? custom : diasStr, 10);
    if (!pub || !Number.isInteger(dias) || dias <= 0) return;
    const fatal = fatalPorDiasUteis(pub, dias);
    if (fatal) setPrazoFatal(fatal);
  };

  // Aviso ao parceiro embutido no agendamento por template de agenda
  // (perícia/audiência) — mesma mecânica do AgendaSheet.
  const [ctxCaso, setCtxCaso] = useState<ContextoCasoParaTemplate | null>(null);
  const [avisoAtivo, setAvisoAtivo] = useState(true);
  const [avisoTexto, setAvisoTexto] = useState("");
  const [avisoEditado, setAvisoEditado] = useState(false);
  // Comprovante de agendamento (Meu INSS): a IA lê o PDF/foto e preenche
  // data/local/protocolo/endereço; no salvar, o arquivo sobe pros Documentos
  // do caso seguindo a numeração dos arquivos existentes ("26 - …").
  const [comprovanteFile, setComprovanteFile] = useState<File | null>(null);
  // Muda a cada arquivo que NÃO ficou anexado: zera o seletor de arquivo.
  const [versaoComprovante, setVersaoComprovante] = useState(0);
  function removerComprovante() {
    setComprovanteFile(null);
    setComprovanteDivergente(null);
    setVersaoComprovante((v) => v + 1);
    // Zera o que o comprovante preencheu, para o comprovante certo (anexado
    // depois — só dá para trocar removendo primeiro) preencher do zero. #563.
    limparCamposComprovante({
      setQuando: (iso) => setDueDate(iso),
      setLocal,
      setProtocolo: setAvisoProtocolo,
      setEndereco: setAvisoEndereco,
      setAvisoEditado,
    });
    toast.info("Comprovante removido — os campos que ele preencheu foram limpos.", {
      description: "Anexe o comprovante certo para preencher de novo.",
    });
  }
  const [extraindoComprovante, setExtraindoComprovante] = useState(false);
  const [avisoProtocolo, setAvisoProtocolo] = useState<string>("");
  const [avisoEndereco, setAvisoEndereco] = useState<string>("");
  // Comprovante de OUTRA pessoa: nada é preenchido e o salvar fica BLOQUEADO
  // até a pessoa confirmar explicitamente que é o mesmo cliente ou anexar o
  // arquivo certo (pedido da Naira — aviso solto passava batido).
  const [comprovanteDivergente, setComprovanteDivergente] = useState<{
    campos: CamposComprovante;
    file: File | null; // null = veio de publicação colada (nada a subir)
    requerente: string;
  } | null>(null);
  // Alternativa ao arquivo: colar o texto da publicação/intimação.
  const [publicacaoColada, setPublicacaoColada] = useState("");

  function aplicarComprovante(campos: CamposComprovante, file: File | null) {
    if (campos.data) {
      setDueDate(`${campos.data}T${campos.hora || "09:00"}`);
    }
    if (campos.local) setLocal(campos.local);
    setAvisoProtocolo(campos.protocolo ?? "");
    setAvisoEndereco(campos.endereco ?? "");
    setAvisoEditado(false); // regenera o aviso com os dados do comprovante
    if (file) setComprovanteFile(file);
  }

  function avisarSeDataPassada(campos: CamposComprovante) {
    if (campos.data && campos.data < hojeChaveBR()) {
      const [a, m, d] = campos.data.split("-");
      toast.warning(
        `Atenção: a perícia é de ${d}/${m}/${a} — data que JÁ PASSOU. Confira se é a publicação/comprovante atual.`,
      );
      return true;
    }
    return false;
  }

  async function lerPublicacaoColada() {
    if (!publicacaoColada.trim()) {
      toast.error("Cole o texto da publicação primeiro.");
      return;
    }
    if (!ctxCaso?.cliente_nome) {
      toast.error("Os dados do caso ainda estão carregando — tente de novo em instantes.");
      return;
    }
    setExtraindoComprovante(true);
    setComprovanteDivergente(null);
    try {
      const campos = await extrairDePublicacao(publicacaoColada.trim());
      if (!campos) {
        toast.error("Não consegui ler a publicação — preencha os campos na mão.");
        return;
      }
      if (!mesmoNome(campos.requerente, ctxCaso?.cliente_nome)) {
        setComprovanteDivergente({ campos, file: null, requerente: campos.requerente ?? "" });
        return;
      }
      aplicarComprovante(campos, null);
      if (!avisarSeDataPassada(campos)) {
        toast.success("Publicação lida — confira os campos preenchidos.");
      }
    } catch (e) {
      if (e instanceof NaoEAgendamento) {
        toast.error("Não é uma publicação de agendamento", { description: e.message });
        return;
      }
      console.error("extrair publicação falhou:", e);
      toast.error("Falha ao ler a publicação. Preencha os campos na mão.");
    } finally {
      setExtraindoComprovante(false);
    }
  }

  async function lerComprovante(file: File) {
    // Sem o nome do cliente carregado, a trava de "comprovante de outra
    // pessoa" não teria com o que comparar (review #3).
    if (!ctxCaso?.cliente_nome) {
      toast.error("Os dados do caso ainda estão carregando — tente de novo em instantes.");
      setVersaoComprovante((v) => v + 1);
      return;
    }
    setExtraindoComprovante(true);
    setComprovanteDivergente(null);
    // Recusado, ilegível ou com erro: o arquivo não fica — e o campo não pode
    // continuar mostrando o nome dele como se estivesse anexado.
    let ficou = false;
    try {
      const campos = await extrairComprovante(file);
      if (!campos) {
        toast.error("Não consegui ler o comprovante — preencha os campos na mão.");
        return;
      }
      // O comprovante é do cliente certo? Nome divergente = arquivo da pessoa
      // errada, o erro clássico. Bloqueia até resolverem.
      if (!mesmoNome(campos.requerente, ctxCaso?.cliente_nome)) {
        setComprovanteDivergente({
          campos,
          file,
          requerente: campos.requerente ?? "",
        });
        ficou = true;
        return;
      }
      aplicarComprovante(campos, file);
      ficou = true;
      // Comprovante velho: perícia com data já passada some da lista de
      // Ativos e parece que o agendamento "não funcionou".
      if (!avisarSeDataPassada(campos)) {
        toast.success("Comprovante lido — confira os campos preenchidos.");
      }
    } catch (e) {
      if (e instanceof NaoEAgendamento) {
        toast.error("Não é um comprovante de agendamento", { description: e.message });
        return;
      }
      console.error("extrair comprovante falhou:", e);
      toast.error("Falha ao ler o comprovante. Preencha os campos na mão.");
    } finally {
      if (!ficou) setVersaoComprovante((v) => v + 1);
      setExtraindoComprovante(false);
    }
  }

  // Clientes e responsáveis: carregados ao abrir, com a falha visível no
  // painel (useCargaDoPainel — antes, duas cópias e `.catch(() => {})`).
  const cargaCasos = useCargaDoPainel(aberto, listarCasosResumo, "a lista de clientes");
  const cargaInternos = useCargaDoPainel(aberto, listarInternosAtivos, "a lista de responsáveis");
  const casos = cargaCasos.dados;
  const internos = cargaInternos.dados;
  const [templates, setTemplates] = useState<TarefaTemplateRow[]>([]);
  const [templateSelecionado, setTemplateSelecionado] = useState<string>("");
  // Responsável POR ITEM quando o template cria mais de uma tarefa. index =
  // posição do item no template (template_item_index). respId aceita um uuid
  // de interno, "herdar" (usa o responsável do form) ou "sem".
  const [extrasResp, setExtrasResp] = useState<
    Array<{ index: number; titulo: string; respId: string }>
  >([]);
  const [processosDoCaso, setProcessosDoCaso] = useState<ProcessoDoCasoOpcao[]>([]);
  const [processosProntos, setProcessosProntos] = useState(true);

  const [salvando, setSalvando] = useState(false);
  // Diálogo de adiamento de prazo fatal: exige justificativa antes de salvar.
  const [confirmandoAdiamento, setConfirmandoAdiamento] = useState(false);
  // Relógio do caso (#397): a tarefa de uma etapa travada carrega o relógio
  // para a tela avisar ANTES de salvar — o banco é quem recusa de verdade.
  const [relogio, setRelogio] = useState<RelogioPrazo | null>(null);
  const [veredicto, setVeredicto] = useState<VeredictoAdiamento | null>(null);
  const [pedindoProrrogacao, setPedindoProrrogacao] = useState<string | null>(null);
  // Relógio aberto do caso, ao CRIAR (montagem aplicada à mão num caso que já
  // tem relógio: a data vem da etapa, não do form).
  const [relogiosDoCaso, setRelogiosDoCaso] = useState<RelogioPrazo[]>([]);
  // Avisos do agendamento (data passada / perícia duplicada) num AlertDialog;
  // a ref pula as checagens UMA vez quando a pessoa manda seguir.
  const [avisosAgenda, setAvisosAgenda] = useState<string[] | null>(null);
  const ignorarAvisosAgenda = useRef(false);
  const [justificativa, setJustificativa] = useState("");
  // Popup de conclusão/exclusão: pôr Status em "Feito" (modo concluir) ou o
  // botão Excluir do rodapé (modo excluir) abrem o MESMO popup do card —
  // inclusive nas tarefas de desfecho, onde ele oferece só excluir com motivo.
  const [concluindoNoSheet, setConcluindoNoSheet] = useState<TarefaComJoins | null>(null);
  const [modoPopupSheet, setModoPopupSheet] = useState<"concluir" | "excluir">("concluir");

  // Template atual selecionado tem item destino=agenda? Se sim, o save
  // cria evento na agenda + tarefas extras com prazos relativos. UI
  // também mostra campo "Local" e rótulos diferentes.
  const templateAgenda = templateSelecionado
    ? templates.find((t) => t.nome === templateSelecionado && templateTemAgenda(t)) ?? null
    : null;

  // Template atual tem item destino=solicitacao_documento? Se sim,
  // mostra o campo "Documentos solicitados" no form.
  const templateTemSolicitacao = templateSelecionado
    ? templates
        .find((t) => t.nome === templateSelecionado)
        ?.itens.some((i) => i.destino === "solicitacao_documento") ?? false
    : false;

  // Template atual tem item ancorado no prazo fatal (Exigência Judicial)?
  // Se sim, o form mostra o campo de data do fatal — obrigatório no salvar.
  const templateTemPrazoFatalForm = templateSelecionado
    ? templates
        .find((t) => t.nome === templateSelecionado)
        ?.itens.some((i) => i.due_relative_to === "prazo_fatal") ?? false
    : false;

  const templateTemAnaliseIndeferimento = templateSelecionado
    ? templates
        .find((t) => t.nome === templateSelecionado)
        ?.itens.some((i) => i.meta?.analise_indeferimento === true) ?? false
    : false;

  // Templates em que a data da tarefa principal é AUTOMÁTICA (#397): o campo
  // Data some e o form mostra a data que o sistema vai usar.
  // Template só cabe no processo da natureza dele: quem manda é o processo.
  const naturezaProcesso = naturezaDoToken(processoToken);
  const templatesDoProcesso = useMemo(
    () => templates.filter((t) => templateCabeNoProcesso(t, naturezaProcesso)),
    [templates, naturezaProcesso],
  );
  const templatesFora = templates.length - templatesDoProcesso.length;
  // Trocou o processo e o template escolhido não cabe mais: sai, com aviso.
  useEffect(() => {
    if (!templateSelecionado) return;
    const t = templates.find((x) => x.nome === templateSelecionado);
    if (!t || templateCabeNoProcesso(t, naturezaProcesso)) return;
    // Sai o template E o que ele preencheu: senão sobrava título, descrição e
    // tipo de "Perícia INSS" num processo judicial, prontos para salvar.
    setTemplateSelecionado("");
    setTitulo("");
    setDescricao("");
    setTipo("interna");
    setPrioridade(3);
    setDueDate("");
    setLocal("");
    setComprovanteFile(null);
    setComprovanteDivergente(null);
    setVersaoComprovante((v) => v + 1);
    toast.info(
      `O template "${t.rotulo ?? t.nome}" não cabe em processo ${ROTULO_NATUREZA[naturezaProcesso!]}. O que ele tinha preenchido foi limpo.`,
    );
  }, [naturezaProcesso, templateSelecionado, templates]);

  const tplSel = templateSelecionado
    ? templates.find((t) => t.nome === templateSelecionado) ?? null
    : null;
  const soAndamentosSel =
    !!tplSel && tplSel.itens.length > 0 && tplSel.itens.every((i) => i.destino === "andamento");
  const mainItemSel = tplSel
    ? tplSel.itens.find((i) => i.destino === "agenda") ??
      tplSel.itens.find((i) => !i.destino || i.destino === "tarefa") ??
      null
    : null;
  const metaMainSel = (mainItemSel?.meta ?? {}) as Record<string, unknown>;
  const fatalPadraoDias = (tplSel?.itens.find((i) => typeof i.meta?.fatal_padrao_dias === "number")
    ?.meta?.fatal_padrao_dias ?? null) as number | null;
  // O relógio vale por PROCESSO: o do processo escolhido no form (#397).
  const procEscolhido = processoDoToken(processoToken);
  const relogioDoCasoNovo = relogioDoProcesso(
    relogiosDoCaso,
    procEscolhido.processo_admin_id,
    procEscolhido.processo_judicial_id,
  );
  const montagemComRelogio =
    metaMainSel.montagem_inicial === true &&
    metaMainSel.montagem_requerimento !== true &&
    relogioDoCasoNovo?.status === "aberto" &&
    !!relogioDoCasoNovo.etapas.montagem;
  const dataAutomatica =
    !editando &&
    !!tplSel &&
    (soAndamentosSel ||
      metaMainSel.analise_indeferimento === true ||
      metaMainSel.analise_deferimento === true ||
      metaMainSel.aguardando_exigencia === true ||
      montagemComRelogio);

  const agendaTipoDoTemplate = templateAgenda
    ? ((templateAgenda.itens.find((i) => i.destino === "agenda")?.tipo ?? "") as string)
    : "";
  const avisoAplicavel =
    !editando &&
    (agendaTipoDoTemplate === "pericia" || agendaTipoDoTemplate === "audiencia") &&
    !!casoId &&
    !!ctxCaso?.parceiro_id;

  const relogioRef = tarefaAberta ? relogioDaTarefa(tarefaAberta.metadata) : null;
  const relogioId = relogioRef?.id ?? null;
  useEffect(() => {
    setRelogio(null);
    if (!relogioId) return;
    let cancelado = false;
    buscarRelogio(relogioId)
      .then((r) => {
        if (!cancelado) setRelogio(r);
      })
      // Sem o relógio a tela só deixa de AVISAR antes; quem trava é o banco,
      // e a recusa dele vira toast no salvar.
      .catch((e) => console.error("[tarefa-sheet] relógio do caso:", e));
    return () => {
      cancelado = true;
    };
  }, [relogioId]);

  useEffect(() => {
    setRelogiosDoCaso([]);
    if (editando || !casoId) return;
    let cancelado = false;
    buscarRelogiosDoCaso(casoId)
      .then((r) => {
        if (!cancelado) setRelogiosDoCaso(r);
      })
      .catch((e) => console.error("[tarefa-sheet] relógio do caso:", e));
    return () => {
      cancelado = true;
    };
  }, [editando, casoId]);

  // Trocou de template: o fatal é de cada template, nunca herdado do anterior
  // (o padrão hoje + 30 da exigência INSS vazava para a judicial). A exigência
  // INSS já vem com hoje + 30, editável se o INSS der menos.
  useEffect(() => {
    if (editando) return;
    // Conta do próximo dia útil: exigência que chega na sexta começa na segunda.
    setPrazoFatal(fatalPadraoDias ? fatalEmDiasCorridos(hojeChaveBR(), fatalPadraoDias) : "");
    setPrazoDias("");
    setPrazoDiasCustom("");
  }, [editando, templateSelecionado, fatalPadraoDias]);

  // Contexto do caso (parceiro, nomes) pro aviso — atualiza quando muda o caso.
  useEffect(() => {
    if (!casoId) {
      setCtxCaso(null);
      return;
    }
    let cancelado = false;
    obterContextoCaso(casoId, processoToken)
      .then((c) => {
        if (!cancelado) setCtxCaso(c);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [casoId, processoToken]);

  // Texto padrão do aviso — regenera até a pessoa editar na mão.
  useEffect(() => {
    if (!avisoAplicavel || avisoEditado || !ctxCaso) return;
    const natureza: "admin" | "judicial" =
      periciaEhJudicial({
        emProcessoJudicial: ehTokenJudicial(processoToken),
        template: templateSelecionado,
      })
        ? "judicial"
        : "admin";
    let cancelado = false;
    montarTextoAvisoEvento({
      tipo: agendaTipoDoTemplate === "audiencia" ? "audiencia" : "pericia",
      natureza,
      cliente: ctxCaso.cliente_nome,
      servico: ctxCaso.servico || ctxCaso.tipo_beneficio,
      startIso: dueDate ? isoFromInputDateTime(dueDate) : null,
      local: local.trim() || null,
      // Sem comprovante, o número vem do processo selecionado no form
      // (judicial = nº do processo; admin = nº do requerimento).
      protocolo: avisoProtocolo || ctxCaso.protocolo || null,
      endereco: avisoEndereco || null,
    })
      .then((t) => {
        if (!cancelado) setAvisoTexto(t);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
     
  }, [avisoAplicavel, avisoEditado, ctxCaso, agendaTipoDoTemplate, dueDate, local, templateSelecionado, processoToken, avisoProtocolo, avisoEndereco]);

  // Carrega listas auxiliares uma vez (ao abrir).
  useEffect(() => {
    if (!aberto) return;
    // Mostra TODOS os templates ativos não-ocultos. Quando o template tem
    // item destino=agenda (ex: "Perícia (com parceiro)"), o salvar() cria
    // o agenda_evento + tarefas extras com datas relativas.
    listarTemplates().then(setTemplates).catch(() => {});
  }, [aberto]);

  // Carrega processos do caso quando muda. Limpa quando não há caso.
  // `processosProntos` separa "caso sem frente" de "não consegui ler": com a
  // escolha obrigatória, lista vazia por erro liberaria salvar sem frente.
  useEffect(() => {
    if (!casoId) {
      setProcessosDoCaso([]);
      setProcessosProntos(true);
      return;
    }
    setProcessosProntos(false);
    listarProcessosDoCaso(casoId)
      .then((ps) => {
        setProcessosDoCaso(ps);
        setProcessosProntos(true);
      })
      .catch((e) => {
        console.error("listarProcessosDoCaso:", e);
        setProcessosDoCaso([]);
        setProcessosProntos(false);
      });
  }, [casoId]);

  // Quando a Naira escolhe um template (modo criar), popula o form. Se o
  // template tem item destino=agenda (ex: "Perícia com parceiro"), esse
  // item vira o "main" — a Data/hora do form passa a ser o start da
  // perícia. Os demais itens (destino=tarefa) ficam pra criação no salvar()
  // com prazos relativos ao start da perícia.
  // Quando não tem item destino=agenda, comportamento clássico: itens[0]
  // popula o form, demais viram tarefas extras.
  useEffect(() => {
    if (editando) return;
    if (!templateSelecionado || !casoId) {
      setExtrasResp([]);
      return;
    }
    const tpl = templates.find((t) => t.nome === templateSelecionado);
    if (!tpl || tpl.itens.length === 0) {
      setExtrasResp([]);
      return;
    }
    const agendaItem = tpl.itens.find((i) => i.destino === "agenda");
    // Main = item de agenda (se houver) → form é a perícia. Senão, o
    // primeiro item destino=tarefa (ou sem destino). Itens destino=
    // andamento NUNCA viram main — eles são sempre criados como
    // andamento no extras loop.
    const primeiroTarefa = tpl.itens.find(
      (i) => !i.destino || i.destino === "tarefa",
    );
    const main = agendaItem ?? primeiroTarefa ?? tpl.itens[0];
    let cancelado = false;
    (async () => {
      const ctx = await obterContextoCaso(casoId, processoToken);
      if (cancelado) return;
      const ph = {
        nome_cliente: ctx.cliente_nome,
        protocolo: ctx.protocolo,
        cpf: ctx.cliente_cpf,
        servico: ctx.servico,
        processo: ctx.numero_processo_judicial,
      };
      setTitulo(substituirPlaceholders(main.titulo, ph));
      setDescricao(substituirPlaceholders(main.descricao ?? "", ph));
      setTipo((main.tipo as TarefaTipo) || "interna");
      setPrioridade(main.prioridade ?? 3);
      // Responsáveis por item: o executor_email de cada item do template é o
      // default; sem executor (ou sem match), herda do responsável do form.
      const emailParaIdPrefill = new Map<string, string>();
      for (const u of internos) {
        if (u.email) emailParaIdPrefill.set(u.email.toLowerCase(), u.id);
      }
      setExtrasResp(
        tpl.itens
          .map((item, i) => ({ item, i }))
          .filter(
            ({ item }) =>
              item !== main && (!item.destino || item.destino === "tarefa"),
          )
          .map(({ item, i }) => ({
            index: i,
            titulo: substituirPlaceholders(item.titulo, ph),
            respId: item.executor_email
              ? (emailParaIdPrefill.get(item.executor_email.toLowerCase()) ??
                "herdar")
              : "herdar",
          })),
      );
      // Main também tem executor default no template — pré-seleciona se a
      // Naira ainda não escolheu ninguém no form.
      if (main.executor_email) {
        const mainResp = emailParaIdPrefill.get(main.executor_email.toLowerCase());
        if (mainResp) setResponsavelId((prev) => prev ?? mainResp);
      }
      if (agendaItem) {
        // Pra agenda: form começa vazio (Naira preenche data/hora/local).
        // Não inferimos data — perícia é específica.
        setDueDate("");
        setLocal("");
      } else if (typeof main.offset_dias === "number") {
        setDueDate(inputDateTimeValueFromIso(prazoEmDiasNesteHorario(main.offset_dias)));
      } else {
        setDueDate("");
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [templateSelecionado, casoId, processoToken, templates, editando, internos]);

  // Sincroniza o formulário com o modo (abertura).
  useEffect(() => {
    if (!modo) return;
    if (modo.kind === "criar") {
      setTitulo("");
      setDescricao("");
      setTipo("interna");
      setPrioridade(3);
      setStatus("a_fazer");
      setCasoId(modo.casoIdInicial ?? null);
      setTrocandoCaso(false);
      setProcessoToken("");
      setResponsavelId(null);
      setDueDate("");
      setLocal("");
      setDocsExigencia("");
      setPrazoFatal("");
      setDataIndeferimento("");
      // "Publicado em" já nasce com o HOJE de Brasília (a Naira agenda da
      // Espanha; a data do navegador virava amanhã de madrugada — review #4).
      setPubData(hojeChaveBR());
      setPrazoDias("");
      setPrazoDiasCustom("");
      setAvisoAtivo(true);
      setAvisoTexto("");
      setAvisoEditado(false);
      setComprovanteFile(null);
      setExtraindoComprovante(false);
      setComprovanteDivergente(null);
      setPublicacaoColada("");
      setAvisoProtocolo("");
      setAvisoEndereco("");
      setAvisosAgenda(null);
      ignorarAvisosAgenda.current = false;
      setPericiaEvento(true);
      setExtrasResp([]);
      setTemplateSelecionado("");
      // Sugestão da IA: preenche o que ela trouxe; o resto segue o padrão.
      const sug = modo.sugestao;
      if (sug) {
        setTitulo(sug.titulo);
        setDescricao(sug.descricao ?? "");
        setTipo(sug.tipo);
        setPericiaEvento(ehPericiaEmSi(sug));
        setPrioridade(sug.prioridade);
        setResponsavelId(sug.responsavel_id);
        setDueDate(inputDateTimeValueFromIso(sug.due_at));
        setProcessoToken(tokenDoProcesso(sug));
      }
    } else {
      const t = modo.tarefa;
      setTitulo(t.titulo);
      setDescricao(t.descricao ?? "");
      setTipo(t.tipo);
      setPericiaEvento(ehPericiaEmSi(t));
      setPrioridade(t.prioridade);
      setStatus(t.status);
      setCasoId(t.caso_id);
      setTrocandoCaso(false);
      setProcessoToken(tokenDoProcesso(t));
      setResponsavelId(t.responsavel_id);
      setDueDate(inputDateTimeValueFromIso(t.due_at));
      setLocal("");
      setDocsExigencia("");
      setExtrasResp([]);
      setTemplateSelecionado("");
    }
  }, [modo]);

  const fechar = useCallback(() => {
    if (salvando) return;
    onClose();
  }, [salvando, onClose]);

  function parseProcesso(): ProcessoDoItem {
    if (!casoId) return { processo_admin_id: null, processo_judicial_id: null };
    return processoDoToken(processoToken);
  }

  /**
   * Adiar tarefa de prazo fatal exige justificativa. Ao detectar que a nova
   * data é POSTERIOR à atual numa tarefa marcada `prazo_fatal`, o salvamento
   * para e o diálogo assume — a justificativa vira andamento interno, para
   * ficar registrado por que o prazo não foi cumprido.
   *
   * Só adiamento dispara: antecipar prazo fatal é sempre livre.
   */
  /** O que o form mostra no lugar do campo Data quando a data é automática. */
  function textoDataAutomatica(): string {
    const amanha = somarDias(hojeChaveBR(), 1);
    // "Vence amanhã" = o primeiro dia da contagem, que é o próximo dia útil:
    // na sexta (e no fim de semana), segunda.
    const vence = fatalEmDiasCorridos(hojeChaveBR(), 1);
    const venceJanela =
      "Vence " + (vence === amanha ? "amanhã" : "segunda") + " (" + dataBR(vence) + ")";
    if (soAndamentosSel) return "Este template só registra andamento no caso — não cria tarefa.";
    if (metaMainSel.analise_indeferimento === true) {
      if (!dataIndeferimento) {
        return "Informe a data do indeferimento abaixo: a análise vence 10 dias depois dela.";
      }
      const e = relogioEtapasPrevistas(dataIndeferimento);
      return (
        "Análise vence em " + dataBR(e.analise) + " · montagem " + dataBR(e.montagem) +
        " · revisão " + dataBR(e.revisao) + " · protocolo " + dataBR(e.protocolo) +
        " · limite " + dataBR(e.limite) + " (só com a Mara)."
      );
    }
    if (metaMainSel.analise_deferimento === true) {
      return (
        venceJanela + ". Pode ser adiada até " +
        dataBR(recuaFimDeSemana(fatalEmDiasCorridos(hojeChaveBR(), 10))) +
        "; depois, decida: está tudo certo ou entrar com revisão."
      );
    }
    if (metaMainSel.aguardando_exigencia === true) {
      const teto = prazoFatal ? recuaFimDeSemana(somarDias(prazoFatal, -3)) : null;
      return (
        venceJanela + ". Pode ser adiada até " +
        (teto ? dataBR(teto) : "3 dias antes do fatal") +
        " — o prazo do parceiro. Depois, decida se pede dilação."
      );
    }
    if (montagemComRelogio && relogioDoCasoNovo?.etapas.montagem) {
      return "Vence em " + dataBR(relogioDoCasoNovo.etapas.montagem) + " (dia 20 do prazo deste processo).";
    }
    return "Data calculada pelo sistema.";
  }

  function adiandoPrazoFatal(novoDueAt: string | null): boolean {
    if (!editando || !tarefa) return false;
    const fatal = (tarefa.metadata as { prazo_fatal?: boolean } | null)?.prazo_fatal === true;
    if (!fatal || !tarefa.due_at || !novoDueAt) return false;
    return new Date(novoDueAt).getTime() > new Date(tarefa.due_at).getTime();
  }

  // Retorna true quando persistiu (e fechou o sheet); false nas validações
  // que interrompem. statusForcado: o popup de conclusão usa pra salvar TODAS
  // as edições pendentes junto com o status=feito (nada digitado se perde).
  async function salvar(
    justificativa?: string,
    statusForcado?: TarefaStatus,
  ): Promise<boolean> {
    const statusEfetivo = statusForcado ?? status;
    if (!titulo.trim()) {
      toast.error("Título é obrigatório.");
      return false;
    }
    // O processo define em qual coluna o parceiro vê o item (card #357).
    // Com processo no caso, escolher é obrigatório — inclusive "Cliente sem
    // processo", que é uma resposta, não um campo esquecido.
    if (casoId && !processosProntos) {
      toast.error("Não consegui carregar os processos do caso", {
        description: "Sem essa lista não dá para dizer em que frente a tarefa entra.",
      });
      return false;
    }
    if (casoId && processosDoCaso.length > 0 && !processoToken) {
      toast.error("Escolha o processo da tarefa", {
        description: 'Se ainda não há processo, marque "Cliente sem processo".',
      });
      return false;
    }
    const dueCalculado = isoFromInputDateTime(dueDate);
    if (justificativa === undefined) setVeredicto(null);
    // Janela (sem relógio): até o teto é livre; passar dele o banco recusa.
    const tetoJanela = (tarefa?.metadata as { teto_em?: string } | null)?.teto_em;
    if (
      justificativa === undefined && tarefa && tetoJanela && !relogioRef && !isAdmin &&
      dueCalculado && tarefa.due_at && dueCalculado > tarefa.due_at &&
      chaveDiaBR(dueCalculado) > tetoJanela
    ) {
      toast.error("Prazo travado", {
        description:
          "Esta tarefa vai no máximo até " + dataBR(tetoJanela) +
          ". A partir daí, decida pelos botões da tarefa.",
      });
      return false;
    }
    if (justificativa === undefined && relogio && relogioRef && tarefa) {
      const v = avaliarAdiamento(relogio, relogioRef.etapa, tarefa.due_at, dueCalculado, isAdmin);
      if (v.tipo === "so_ate_amanha") {
        toast.error("Reta final do prazo: só dá para adiar até amanhã", {
          description:
            "Faltam 3 dias ou menos para " + dataBR(relogio.planejado_em) +
            ". Escolha no máximo " + dataBR(v.amanha) + ".",
        });
        return false;
      }
      if (v.tipo === "pedir_mara") {
        // Sem gate aqui de propósito. `pedir_prorrogacao` exige
        // `tarefas:gerenciar`, e TODO caminho até `salvar()` já passa por
        // `podeMexer` (usePodeAcao com escrever: "tarefas"), que cobra a MESMA
        // permissão e ainda confere o escopo da linha — é mais estrito. Um
        // `podeChamar` aqui nunca reprovaria ninguém: seria código morto com
        // cara de rede de segurança, que é pior do que rede nenhuma.
        setPedindoProrrogacao(dueCalculado ? chaveDiaBR(dueCalculado) : null);
        return false;
      }
      setVeredicto(v);
    }
    if (justificativa === undefined && adiandoPrazoFatal(dueCalculado)) {
      setConfirmandoAdiamento(true);
      return false;
    }
    setSalvando(true);
    try {
      const due_at = dueCalculado;
      // Prazo não cai em fim de semana — quem decide é o BANCO, na gravação
      // (uma regra só). A tela compara o que mandou com o que voltou e avisa.
      const avisarSeOPrazoMudou = (gravado: string | null | undefined) => {
        if (!due_at || !gravado) return;
        if (new Date(gravado).getTime() !== new Date(due_at).getTime()) {
          toast.info(`O prazo caía no fim de semana: ficou para ${dataBR(gravado)}.`);
        }
      };
      // Ao editar, o prazo só vai no pedido se a pessoa MEXEU na data. Senão,
      // corrigir o título de uma tarefa atrasada reenviava o prazo (com os
      // segundos arredondados) e a data dela mudava sozinha.
      const prazoMudou =
        !tarefa || inputDateTimeValueFromIso(tarefa.due_at) !== (dueDate ?? "");
      const proc = parseProcesso();
      if (editando && tarefa) {
        if (statusEfetivo === "feito" && tarefa.status !== "feito") {
          const pendente = checklistPendente(tarefa);
          if (pendente) {
            toast.error("Esta tarefa se conclui pelo próprio botão dela", {
              description: "Use " + pendente + " — é ele que dispara o andamento e o próximo passo.",
            });
            setSalvando(false);
            return false;
          }
        }
        const atualizada = await atualizarTarefa({
          id: tarefa.id,
          patch: {
            titulo: titulo.trim(),
            descricao: descricao.trim() || null,
            tipo,
            prioridade,
            status: statusEfetivo,
            caso_id: casoId,
            responsavel_id: responsavelId,
            ...(prazoMudou ? { due_at } : {}),
            processo_admin_id: proc.processo_admin_id,
            processo_judicial_id: proc.processo_judicial_id,
            // Preserva o metadata e grava a flag da agenda quando e pericia.
            ...(tipo === "pericia"
              ? {
                  metadata: {
                    ...((tarefa.metadata as Record<string, unknown> | null) ?? {}),
                    pericia_evento: periciaEvento,
                  },
                }
              : {}),
          },
        });
        if (prazoMudou) avisarSeOPrazoMudou(atualizada.due_at);
        // Registra o adiamento do prazo fatal como andamento INTERNO: fica
        // gravado por que não foi cumprido, sem expor isso ao parceiro.
        if (justificativa && tarefa.caso_id) {
          const de = tarefa.due_at ? formatarDueAtCurto(tarefa.due_at) : "sem prazo";
          const para = due_at ? formatarDueAtCurto(due_at) : "sem prazo";
          const { error: errAnd } = await supabase.from("andamentos").insert({
            caso_id: tarefa.caso_id,
            processo_admin_id: proc.processo_admin_id,
            processo_judicial_id: proc.processo_judicial_id,
            origem: "interno",
            titulo: "Prazo fatal adiado — " + titulo.trim(),
            descricao:
              "Prazo adiado de " + de + " para " + para + "." +
              "\n\nJustificativa: " + justificativa.trim(),
            data_evento: new Date().toISOString(),
            criado_por: usuario?.id ?? null,
            visivel_parceiro: false,
            metadata: {
              adiamento_prazo_fatal: true,
              tarefa_id: tarefa.id,
              due_anterior: tarefa.due_at,
              due_novo: due_at,
            },
          });
          if (errAnd) {
            // O prazo já foi adiado; falhar aqui não deve desfazer isso, mas a
            // pessoa precisa saber que o registro não ficou.
            toast.warning("Prazo adiado, mas o registro da justificativa falhou", {
              description: errAnd.message,
            });
          }
        }
        toast.success(justificativa ? "Prazo adiado e justificativa registrada." : "Tarefa atualizada.");
      } else {
        // Modo criar.
        // Template define dois cenários:
        //  A) Tem item destino=agenda → "main" é o EVENTO de agenda. Form
        //     vira a perícia. Demais itens são tarefas extras com prazos
        //     relativos ao start_at do evento (due_relative_to=agenda /
        //     sexta_antes_agenda).
        //  B) Não tem destino=agenda → "main" é tarefa[0]. Form cria a
        //     tarefa principal. Demais itens viram tarefas extras (hoje + offset).
        //  C) Sem template → cria 1 tarefa do form (default).
        const tpl = templateSelecionado
          ? templates.find((t) => t.nome === templateSelecionado)
          : null;
        const tplItens = tpl?.itens ?? [];
        const agendaItem = tpl?.itens.find((i) => i.destino === "agenda") ?? null;
        // Mesmo critério do prefill: main NUNCA é destino=andamento
        // (esses sempre vão pelo extras loop). Prioriza agenda → primeiro
        // tarefa (ou sem destino) → fallback itens[0] (edge case).
        const primeiroTarefa = tpl?.itens.find(
          (i) => !i.destino || i.destino === "tarefa",
        ) ?? null;
        // Template SÓ de andamentos (ex.: Em Análise): não existe tarefa
        // principal — salvar cria apenas os andamentos (bug da auditoria
        // 2026-09-01: o form virava uma tarefa com tipo vazio e travava).
        const soAndamentos =
          !!tpl && tplItens.length > 0 &&
          tplItens.every((i) => i.destino === "andamento");
        const mainItem = soAndamentos
          ? null
          : agendaItem ?? primeiroTarefa ?? tplItens[0] ?? null;

        // Indeferido não sai sem a data do indeferimento: é dela que o relógio
        // do caso conta as etapas (#397).
        if (templateTemAnaliseIndeferimento && !dataIndeferimento) {
          toast.error("Informe a data do indeferimento.", {
            description: "É dela que o sistema conta o prazo do caso (análise, montagem, revisão e protocolo).",
          });
          setSalvando(false);
          return false;
        }
        if (templateTemAnaliseIndeferimento && dataIndeferimento > hojeChaveBR()) {
          toast.error("A data do indeferimento não pode ser no futuro.");
          setSalvando(false);
          return false;
        }

        // Template ancorado no prazo fatal (Exigência Judicial) não sai sem a
        // data — o FATAL derivaria de nada. Idem a exigência INSS.
        if ((templateTemPrazoFatalForm || fatalPadraoDias) && !prazoFatal) {
          toast.error("Informe o prazo fatal da publicação.");
          setSalvando(false);
          return false;
        }

        // Comprovante de outra pessoa pendente de decisão: não deixa salvar.
        if (comprovanteDivergente) {
          toast.error(
            "O comprovante anexado é de outra pessoa. Confirme que é o mesmo cliente ou anexe o arquivo certo.",
          );
          setSalvando(false);
          return false;
        }

        // Contexto pra substituir placeholders e lookup de e-mail→uuid
        // (compartilhado entre main + extras).
        const ctx = casoId ? await obterContextoCaso(casoId, processoToken) : null;
        const ph = {
          // {motivo} = o que a pessoa escreveu em Observações no momento do
          // agendamento. É o que o parceiro lê no andamento do guichê — sem
          // isso ele receberia "Motivo: {motivo}" literal.
          motivo: descricao.trim() || "não informado",
          nome_cliente: ctx?.cliente_nome ?? "",
          protocolo: ctx?.protocolo ?? "",
          cpf: ctx?.cliente_cpf ?? "",
          servico: ctx?.servico ?? "",
          // Quando o template tem item destino=solicitacao_documento, o
          // texto do despacho/lista de documentos vem do campo do form
          // (docsExigencia). No fluxo automático INSS, o edge function
          // popula despacho com o trecho extraído do e-mail.
          despacho: docsExigencia.trim(),
          processo: ctx?.numero_processo_judicial ?? "",
          // Formata direto da string do input (sem passar por Date — fuso).
          prazo_fatal: prazoFatal ? prazoFatal.split("-").reverse().join("/") : "",
        };
        const emailParaId = new Map<string, string>();
        for (const u of internos) {
          if (u.email) emailParaId.set(u.email.toLowerCase(), u.id);
        }

        // ============== MAIN ==============
        let agendaStart: Date | null = null;
        // O compromisso criado pelo template: vai gravado nas tarefas dele.
        let eventoIdCriado: string | null = null;
        if (agendaItem) {
          // Form values criam o agenda_evento.
          if (!dueDate) {
            toast.error("Data e hora da perícia são obrigatórias.");
            setSalvando(false);
            return false;
          }
          const startIso = isoFromInputDateTime(dueDate)!;
          agendaStart = new Date(startIso);
          const dur = agendaItem.duracao_min ?? 60;
          const endIso = new Date(agendaStart.getTime() + dur * 60_000).toISOString();

          // Guardas do agendamento (data passada / duplicado), num diálogo do
          // app — o confirm nativo não aparece em vídeo nem combina com o
          // resto da UI. "Agendar mesmo assim" rechama salvar() pulando as
          // checagens UMA vez (a ref é consumida logo abaixo).
          const pularAvisos = ignorarAvisosAgenda.current;
          ignorarAvisosAgenda.current = false;
          if (!pularAvisos) {
            const avisos: string[] = [];
            if (agendaStart.getTime() < Date.now()) {
              const quando = dataHoraBR(agendaStart);
              avisos.push(
                `A data do agendamento (${quando}) JÁ PASSOU — o evento vai direto pra aba Arquivados.`,
              );
            }
            if (casoId) {
              const jaExiste = await buscarEventoMesmoDia(
                casoId,
                ((agendaItem.tipo as AgendaTipo) || "pericia"),
                startIso,
              );
              if (jaExiste) {
                const hora = horaBR(jaExiste.start_at);
                const rotuloEv =
                  (agendaItem.tipo as string) === "audiencia" ? "audiência" : "perícia";
                avisos.push(
                  `Este cliente já tem ${rotuloEv} marcada neste dia (às ${hora}).`,
                );
              }
            }
            if (ehFimDeSemanaBR(startIso)) {
              avisos.push(
                `A data do agendamento (${dataHoraBR(startIso)}) cai num FIM DE SEMANA (sábado ou domingo) — confira se está certa.`,
              );
            }
            if (avisos.length > 0) {
              setAvisosAgenda(avisos);
              setSalvando(false);
              return false;
            }
          }
          // Aviso direto marcado ANTES do insert: o trigger só cria a tarefa
          // "Enviar aviso ao parceiro" quando a flag falta.
          const enviaAviso = avisoAplicavel && avisoAtivo && !!avisoTexto.trim();
          const novoEvento = await criarEvento({
            tipo: (agendaItem.tipo as AgendaTipo) || "pericia",
            titulo: titulo.trim(),
            descricao: descricao.trim() || null,
            start_at: startIso,
            end_at: endIso,
            local: local.trim() || null,
            caso_id: casoId,
            responsavel_id: responsavelId,
            processo_admin_id: proc.processo_admin_id,
            processo_judicial_id: proc.processo_judicial_id,
            ...(enviaAviso ? { metadata: { aviso_direto: true } } : {}),
          });
          marcarDestaque(novoEvento.id);
          eventoIdCriado = novoEvento.id;

          if (enviaAviso && casoId) {
            try {
              await enviarAvisoEvento({
                casoId,
                eventoId: novoEvento.id,
                tipoAviso:
                  (agendaItem.tipo as string) === "audiencia"
                    ? "audiencia_aviso"
                    : "pericia_aviso",
                texto: avisoTexto.trim(),
                autorId: usuario?.id ?? null,
              });
            } catch (e) {
              console.error("aviso ao parceiro falhou:", e);
              try {
                await criarTarefaAvisoFallback({
                  casoId,
                  eventoId: novoEvento.id,
                  tipoAviso:
                    (agendaItem.tipo as string) === "audiencia"
                      ? "audiencia_aviso"
                      : "pericia_aviso",
                  texto: avisoTexto.trim(),
                  responsavelId: usuario?.id ?? null,
                  clienteNome: ctxCaso?.cliente_nome ?? "",
                });
                toast.error(
                  "O envio do aviso FALHOU — criei a tarefa 'Enviar aviso ao parceiro' pra não se perder.",
                );
              } catch (e2) {
                console.error("fallback do aviso também falhou:", e2);
                toast.error(
                  "Evento criado, mas o aviso ao parceiro FALHOU — envie manualmente pelos Comentários do caso.",
                );
              }
            }
          }

          // Comprovante lido sobe pros Documentos do caso, seguindo a
          // numeração dos arquivos já existentes ("25 - …" → "26 - …").
          if (comprovanteFile && casoId) {
            try {
              await subirComprovanteDocumento(casoId, comprovanteFile, usuario?.id ?? null);
            } catch (e) {
              console.error("upload do comprovante falhou:", e);
              toast.error(
                "Perícia criada, mas o upload do comprovante falhou — anexe manualmente em Documentos.",
              );
            }
          }
        } else if (!soAndamentos) {
          // Comportamento clássico: form cria tarefa principal.
          const firstMeta = (mainItem?.meta ?? {}) as Record<string, unknown>;
          const metaCriacao: Record<string, unknown> = tpl
            ? {
                template_aplicado: tpl.nome,
                ...(dataIndeferimento ? { data_indeferimento: dataIndeferimento } : {}),
                ...(prazoFatal ? { prazo_fatal_em: prazoFatal } : {}),
                template_item_index: 0,
                aplicado_manualmente: true,
                ...firstMeta,
              }
            : {};
          if (tipo === "pericia") metaCriacao.pericia_evento = periciaEvento;
          const novaTarefa = await criarTarefa({
            titulo: titulo.trim(),
            descricao: descricao.trim() || null,
            tipo,
            prioridade,
            caso_id: casoId,
            responsavel_id: responsavelId,
            due_at,
            processo_admin_id: proc.processo_admin_id,
            processo_judicial_id: proc.processo_judicial_id,
            metadata: Object.keys(metaCriacao).length > 0 ? metaCriacao : undefined,
          });
          marcarDestaque(novaTarefa.id);
          avisarSeOPrazoMudou(novaTarefa.due_at);
        }

        // ============== EXTRAS (todos itens que não foram o main) ==============
        let extras = 0;
        let extrasAndamento = 0;
        if (tpl && tplItens.length > 0) {
          for (let i = 0; i < tplItens.length; i++) {
            const item = tplItens[i];
            if (item === mainItem) continue;          // skip o main (já criado)
            if (item.destino === "agenda") continue;  // ignora outros agenda (1 agenda só)

            // ----- destino=andamento → cria registro em `andamentos` -----
            if (item.destino === "andamento") {
              const visivel = item.visivel_parceiro ?? true;
              const { data: novoAnd, error: errAnd } = await supabase
                .from("andamentos")
                .insert({
                  caso_id: casoId,
                  processo_admin_id: proc.processo_admin_id,
                  processo_judicial_id: proc.processo_judicial_id,
                  origem: "interno",
                  titulo: substituirPlaceholders(item.titulo, ph),
                  descricao:
                    substituirPlaceholders(item.descricao ?? "", ph) || null,
                  data_evento: new Date().toISOString(),
                  criado_por: usuario?.id ?? null,
                  visivel_parceiro: visivel,
                  metadata: {
                    template_aplicado: tpl.nome,
                ...(dataIndeferimento ? { data_indeferimento: dataIndeferimento } : {}),
                ...(prazoFatal ? { prazo_fatal_em: prazoFatal } : {}),
                    template_item_index: i,
                    aplicado_manualmente: true,
                    ...(item.meta ?? {}),
                  },
                })
                .select("id")
                .single();
              if (errAnd) throw errAnd;
              marcarDestaque(novoAnd.id);
              // Fire-and-forget: notifica parceiro por e-mail se visível.
              if (visivel) {
                supabase.functions
                  .invoke("notify-novo-andamento", {
                    body: { andamento_id: novoAnd.id },
                  })
                  .catch(() => {});
              }
              extrasAndamento++;
              continue;
            }

            // ----- destino=solicitacao_documento → cria solicitação -----
            if (item.destino === "solicitacao_documento" && casoId) {
              const tituloSub = substituirPlaceholders(item.titulo, ph);
              const descSub = substituirPlaceholders(item.descricao ?? "", ph);
              // Exigência judicial: a IA reescreve o trecho da publicação em
              // linguagem simples pro parceiro (mesma ideia do fluxo automático
              // do INSS). IA fora do ar ou sem chave → segue o texto do
              // template — nunca bloqueia a aplicação.
              let descricaoSolic = descSub || tituloSub;
              // "Enviar até" do parceiro = fatal digitado no form − 3 (nunca o
              // fatal cru): alimenta o kanban dele, o e-mail, os lembretes
              // automáticos e a data da mensagem da IA.
              const prazoParceiroAt = prazoFatal ? prazoParceiroDoFatal(prazoFatal) : null;
              if (
                (item.meta as { mensagem_ia?: string } | undefined)?.mensagem_ia ===
                  "exigencia_judicial" &&
                docsExigencia.trim()
              ) {
                try {
                  const { data: ia } = await supabase.functions.invoke(
                    "mensagem-parceiro-exigencia",
                    {
                      body: {
                        tipo: "judicial",
                        despacho: docsExigencia.trim(),
                        prazo_parceiro: prazoParceiroAt ? chaveDiaBR(prazoParceiroAt) : null,
                        nome_cliente: ctx?.cliente_nome ?? null,
                      },
                    },
                  );
                  const msg = (ia as { mensagem?: string | null } | null)?.mensagem;
                  if (msg && msg.trim().length >= 40) {
                    descricaoSolic = msg.trim();
                  } else {
                    toast.info("IA indisponível — a solicitação saiu com o texto padrão.");
                  }
                } catch {
                  toast.info("IA indisponível — a solicitação saiu com o texto padrão.");
                }
              }
              const { data: solic, error: errSolic } = await supabase
                .from("solicitacoes_documento")
                .insert({
                  caso_id: casoId,
                  tipo: (item.tipo as string) || "outro",
                  descricao: descricaoSolic,
                  status: "pendente",
                  solicitado_por: usuario?.id ?? null,
                  origem: `template:${tpl.nome}`,
                  data_solicitacao: new Date().toISOString(),
                  prazo_at: prazoParceiroAt,
                  // O pedido herda a frente escolhida na tarefa: é ela que
                  // decide a coluna do kanban do parceiro (card #357). Sem
                  // isto, exigência de requerimento caía em Judiciais quando o
                  // caso também tinha ação (achado do teste da Naira, 18/09).
                  ...proc,
                })
                .select("id")
                .single();
              if (errSolic) throw errSolic;
              marcarDestaque(solic.id);
              extrasAndamento++; // contagem genérica de "não-tarefa" criados
              continue;
            }

            // ----- destino=tarefa (default) -----
            // Responsável: o select por item (UI) manda. "herdar" = usa o
            // responsável do form; "sem" = fica vazio. Se o select não
            // renderizou (edge: prefill não rodou), cai no comportamento
            // antigo: form → executor_email do template.
            const escolhido = extrasResp.find((e) => e.index === i);
            let respFinal: string | null;
            if (escolhido) {
              respFinal =
                escolhido.respId === "herdar"
                  ? responsavelId
                  : escolhido.respId === "sem"
                    ? null
                    : escolhido.respId;
            } else {
              respFinal = responsavelId;
              if (!respFinal && item.executor_email) {
                respFinal = emailParaId.get(item.executor_email.toLowerCase()) ?? null;
              }
            }
            const ancora = item.due_relative_to ?? "hoje";
            const extraDueAt =
              ancora === "prazo_fatal"
                ? dueAtDoPrazoFatal(prazoFatal, item.offset_dias)
                : typeof item.meta?.fatal_padrao_dias === "number" && prazoFatal
                  ? // prazo LEGAL: o sistema trabalha com o fatal menos 1
                    dueAtDoPrazoFatal(prazoFatal, -1)
                : ancora === "agenda" || ancora === "sexta_antes_agenda"
                  ? calcularDueAtRelativo(ancora, agendaStart, item.offset_dias)
                  : calcularDueAtRelativo("hoje", null, item.offset_dias);
            const tarefaExtra = await criarTarefa({
              caso_id: casoId,
              processo_admin_id: proc.processo_admin_id,
              processo_judicial_id: proc.processo_judicial_id,
              responsavel_id: respFinal,
              tipo: (item.tipo as TarefaTipo) || "interna",
              prioridade: item.prioridade ?? 3,
              titulo: substituirPlaceholders(item.titulo, ph),
              descricao:
                substituirPlaceholders(item.descricao ?? "", ph) || null,
              due_at: extraDueAt,
              metadata: {
                template_aplicado: tpl.nome,
                ...(dataIndeferimento ? { data_indeferimento: dataIndeferimento } : {}),
                ...(prazoFatal ? { prazo_fatal_em: prazoFatal } : {}),
                template_item_index: i,
                aplicado_manualmente: true,
                ancora_prazo: ancora,
                // O compromisso que ancorou a tarefa e o offset dela: é o que
                // deixa a tarefa acompanhar se a perícia for remarcada.
                ...(eventoIdCriado ? { evento_id: eventoIdCriado } : {}),
                ...(typeof item.offset_dias === "number"
                  ? { ancora_offset_dias: item.offset_dias }
                  : {}),
                // Data da perícia gravada NA TAREFA, não só no evento da
                // agenda. O escalonamento (ouvidoria 30d / peticionar 60d /
                // ajuizar 90d) conta daqui — se dependesse do evento, bastava
                // alguém apagar a perícia depois pra tarefa virar órfã e
                // nunca escalonar. Aconteceu em produção antes desta linha.
                ...(agendaStart ? { pericia_em: agendaStart.toISOString() } : {}),
                ...(item.meta ?? {}),
              },
            });
            marcarDestaque(tarefaExtra.id);
            extras++;
          }
        }

        // Trecho dinâmico do toast (X tarefa(s) + Y andamento(s)).
        const partesTrecho: string[] = [];
        if (extras > 0) partesTrecho.push(`${extras} tarefa${extras === 1 ? "" : "s"}`);
        if (extrasAndamento > 0) partesTrecho.push(`${extrasAndamento} andamento${extrasAndamento === 1 ? "" : "s"}`);
        const trechoExtras = partesTrecho.join(" + ");

        if (agendaItem) {
          toast.success(
            partesTrecho.length === 0
              ? "Perícia agendada."
              : `Perícia agendada + ${trechoExtras}.`,
          );
          onSaved();
          onClose();
          return true;
        }

        const totalTarefas = 1 + extras;
        toast.success(
          extrasAndamento === 0
            ? totalTarefas === 1
              ? "Tarefa criada."
              : `${totalTarefas} tarefas criadas (${extras} adicional${extras === 1 ? "" : "is"} do template).`
            : `Tarefa criada + ${trechoExtras}.`,
        );
      }
      onSaved();
      onClose();
      return true;
    } catch (e) {
      console.error("[tarefa-sheet] salvar falhou:", e);
      const trava = mensagemTrava(e);
      if (trava) {
        toast.error("Prazo travado", { description: trava });
        return false;
      }
      const anyErr = e as { message?: string; details?: string; hint?: string };
      let msg =
        anyErr?.message || anyErr?.details || anyErr?.hint || "";
      if (!msg) {
        try {
          msg = JSON.stringify(e);
        } catch {
          msg = String(e);
        }
      }
      toast.error(`Falha: ${msg}`);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  // Excluir com motivo: abre o MESMO popup do card, ja no modo excluir —
  // um unico dialog de motivo em toda a feature (revisao 2026-09-02).
  function abrirExcluir() {
    if (!editando || !tarefa) return;
    setModoPopupSheet("excluir");
    setConcluindoNoSheet(tarefa);
  }


  return (
    <Sheet open={aberto} onOpenChange={(o) => !o && fechar()}>
      <SheetContent
        className="w-full sm:max-w-md overflow-y-auto"
        // Nova tarefa não fecha por clique fora nem Esc: quem abriu (inclusive
        // pelo "Próxima tarefa do caso") perdia o que digitou sem querer. Sair
        // só pelo X ou pelo Cancelar. Na edição continua como antes.
        onInteractOutside={editando ? undefined : (e) => e.preventDefault()}
        onEscapeKeyDown={editando ? undefined : (e) => e.preventDefault()}
      >
        <SheetHeader>
          <SheetTitle>{editando ? "Editar tarefa" : "Nova tarefa"}</SheetTitle>
          {editando && podeMexer && tarefa && (
            <SheetDescription className="space-y-0.5">
              {/* Autoria (trigger): quem criou e quem concluiu/cancelou. */}
              <span className="block">
                Criada em {formatarDataHoraCurtaBR(tarefa.created_at)}
                {tarefa.criador?.nome ? ` por ${nomeAmigavel(tarefa.criador.nome)}` : ""} ·
                origem {tarefa.origem}
              </span>
              {descreverAutoriaStatus(tarefa) && (
                <span className="block">{descreverAutoriaStatus(tarefa)}</span>
              )}
            </SheetDescription>
          )}
        </SheetHeader>

        <div className="space-y-4 py-4">
          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { acompanhamento_processual?: boolean })?.acompanhamento_processual && (
              <EtapasAcompanhamento tarefa={tarefa} onUpdated={onSaved} />
          )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { acompanhamento_pericia?: boolean })
              ?.acompanhamento_pericia === true && (
              <AcompanhamentoPericia tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            ((tarefa.metadata as { montagem_inicial?: boolean })?.montagem_inicial === true ||
              (tarefa.metadata as { montagem_requerimento?: boolean })?.montagem_requerimento === true) && (
              <MontagemInicial tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            ehAnaliseInicial(tarefa.metadata) && (
              <AnaliseCasoNovo tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { analise_indeferimento?: boolean })?.analise_indeferimento === true && (
              <AnaliseIndeferimento tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { aguardando_exigencia?: boolean })?.aguardando_exigencia === true && (
              <AguardandoExigencia tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { analise_deferimento?: boolean })?.analise_deferimento === true && (
              <AnaliseDeferimento tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { acompanhamento_implementacao?: boolean })
              ?.acompanhamento_implementacao === true && (
              <AcompanhamentoImplementacao tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { acompanhamento_cliente_doc?: boolean })
              ?.acompanhamento_cliente_doc === true && (
              <AcompanhamentoSolicitacaoCliente tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { confirmar_comparecimento?: boolean })
              ?.confirmar_comparecimento === true && (
              <ComparecimentoPericia tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            !!(tarefa.metadata as { enviar_aviso?: object })?.enviar_aviso && (
              <EnviarAvisoParceiro tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { cumprimento_exigencia?: boolean })?.cumprimento_exigencia && (
              <EtapaCumprimentoExigencia tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { protocolo_realizado?: boolean })?.protocolo_realizado && (
              <EtapaProtocoloRealizado tarefa={tarefa} onUpdated={onSaved} />
            )}

          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { organizacao_documentos?: boolean })
              ?.organizacao_documentos === true && (
              <OrganizacaoDocumentos tarefa={tarefa} onUpdated={onSaved} />
            )}

          {/* etapa nova do lote do kanban (#357): anexa documento e cumpre o
              pedido — escreve em `documentos` e `solicitacoes_documento`, então
              segue a mesma trava das outras etapas */}
          {editando && podeMexer && tarefa &&
            (tarefa.metadata as { providenciar_documento?: boolean })
              ?.providenciar_documento === true && (
              <EtapaProvidenciarDocumento tarefa={tarefa} onUpdated={onSaved} />
            )}

          <div className="space-y-1.5">
            {/* Rótulo "Cliente" (Naira, 2026-09-05): o vínculo gravado é caso_id,
                mas as opções listam nomes de cliente e hoje caso↔cliente é 1:1 —
                pra quem usa, escolher o caso É escolher o cliente. */}
            <Label>Cliente</Label>
            {/* Editando uma tarefa que ja tem caso, o normal e querer ABRIR o
                cliente — nao trocar de caso. Um Select solto aqui reatribuia a
                tarefa a outro cliente com um clique torto, sem confirmacao.
                Entao: nome vira link pro caso e a troca fica atras de um botao. */}
            {editando && casoId && !trocandoCaso ? (
              <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                <Link
                  to="/casos/$id"
                  params={{ id: casoId }}
                  onClick={() => fechar()}
                  className="inline-flex items-center gap-1.5 text-sm font-medium hover:text-[var(--gold)] hover:underline"
                  title="Abrir o caso deste cliente"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  {casos.find((c) => c.id === casoId)?.cliente_nome ?? "Abrir caso"}
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-xs text-muted-foreground"
                  onClick={() => setTrocandoCaso(true)}
                >
                  Trocar cliente
                </Button>
              </div>
            ) : (
              <>
                {/* Combobox com busca: 395+ casos, rolar a lista nao dava. */}
                <Selecao
                  opcoes={[
                    { value: "sem", label: "Sem cliente" },
                    ...casos.map((c) => ({
                      value: c.id,
                      label: c.cliente_nome ?? "(sem nome)",
                    })),
                  ]}
                  value={casoId ?? "sem"}
                  onChange={(v) => {
                    setCasoId(v === "sem" ? null : v);
                    setProcessoToken("");
                  }}
                  placeholder="Sem cliente"
                  buscaPlaceholder="Buscar cliente..."
                  vazio="Nenhum cliente encontrado."
                  data-selecao="cliente"
                />
                <AvisoDeCarga
                  erro={cargaCasos.erro}
                  carregando={cargaCasos.carregando}
                  onTentar={cargaCasos.recarregar}
                />
                {editando && trocandoCaso && (
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-muted-foreground">
                      Trocar o caso reatribui esta tarefa a outro cliente.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-xs"
                      onClick={() => {
                        setTrocandoCaso(false);
                        setCasoId(modo.kind === "editar" ? modo.tarefa.caso_id : null);
                      }}
                    >
                      Cancelar troca
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>

          {casoId && processosDoCaso.length > 0 && (
            <div className="space-y-1.5">
              <Label>Processo *</Label>
              <Selecao
  value={processoToken}
  onChange={setProcessoToken}
  opcoes={[
    { value: SEM_PROCESSO, label: "Cliente sem processo" },
    ...processosDoCaso.map((p) => ({ value: `${p.natureza}:${p.id}`, label: p.rotulo })),
  ]}
  placeholder="Escolha o processo"
/>
              <p className="text-xs text-muted-foreground">
                É o processo que decide em qual coluna o parceiro vê a tarefa:
                requerimento vai para Administrativo, ação para Judiciais. Sem processo
                ainda, marque "Cliente sem processo".
              </p>
            </div>
          )}

          {!editando && casoId && templates.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-dashed p-3 bg-muted/30">
              <Label>Template (atalho)</Label>
              <Selecao
  value={templateSelecionado}
  onChange={setTemplateSelecionado}
  opcoes={[
    // O item mostra o resumo do template em cinza; a BUSCA procura no
    // `label`, que é texto puro — procurar dentro de JSX não funciona, e
    // rótulo que some da busca é item que a pessoa não acha.
    ...templatesDoProcesso.map((t) => {
      const tarefasN = t.itens.filter((i) => !i.destino || i.destino === "tarefa").length;
      const andamentosN = t.itens.filter((i) => i.destino === "andamento").length;
      const solicN = t.itens.filter((i) => i.destino === "solicitacao_documento").length;
      const partes: string[] = [];
      if (templateTemAgenda(t)) partes.push("agenda");
      if (tarefasN > 0) partes.push(`${tarefasN} tarefa${tarefasN === 1 ? "" : "s"}`);
      if (andamentosN > 0) partes.push(`${andamentosN} andamento${andamentosN === 1 ? "" : "s"}`);
      if (solicN > 0) partes.push(`${solicN} solicitação${solicN === 1 ? "" : "ões"} de doc`);
      const resumo = partes.join(" + ") || "vazio";
      const nome = t.rotulo ?? t.nome;
      return {
        value: t.nome,
        label: `${nome} (${resumo})`,
        conteudo: (
          <>
            {nome} <span className="text-muted-foreground">({resumo})</span>
          </>
        ),
      };
    }),
  ]}
  placeholder="Escolha um template"
/>
              {templatesFora > 0 && naturezaProcesso && (
                <p className="text-xs text-muted-foreground">
                  {templatesFora === 1 ? "1 template não aparece" : `${templatesFora} templates não aparecem`}{" "}
                  porque o processo escolhido é {ROTULO_NATUREZA[naturezaProcesso]}.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {templateSelecionado ? (
                  templateAgenda ? (
                    <>
                      <strong>Esse template cria um evento na agenda</strong> (a perícia em si)
                      {(() => {
                        const t = templateAgenda;
                        const extras = t.itens.filter((i) => i.destino !== "agenda").length;
                        return extras > 0
                          ? ` + ${extras} tarefa${extras === 1 ? "" : "s"} com prazos relativos à data da perícia.`
                          : ".";
                      })()}
                      {" "}Preencha data, hora e local da perícia abaixo.
                    </>
                  ) : (
                    <>
                      Os campos abaixo foram preenchidos com os dados do template.{" "}
                      <strong>Você pode editar tudo antes de salvar.</strong>
                      {(() => {
                        const t = templates.find((x) => x.nome === templateSelecionado);
                        const extras = (t?.itens.length ?? 0) - 1;
                        return extras > 0 ? (
                          <>
                            {" "}Ao salvar, {extras} tarefa{extras === 1 ? "" : "s"} adicional
                            {extras === 1 ? "" : "is"} do template ser{extras === 1 ? "á" : "ão"} criada
                            {extras === 1 ? "" : "s"} com os valores padrão.
                          </>
                        ) : null;
                      })()}
                    </>
                  )
                ) : (
                  <>
                    Selecionar um template preenche os campos abaixo (você pode editar antes de salvar). Sem template, preencha manualmente.
                  </>
                )}
              </p>
            </div>
          )}

          {!editando &&
            agendaTipoDoTemplate === "pericia" &&
            !!casoId && (
              <div className="space-y-1.5 rounded-lg border border-dashed p-3 bg-muted/30">
                <Label htmlFor="t-comprovante">
                  Comprovante do agendamento (PDF/foto) ou publicação
                </Label>
                <CampoComprovante
                id="t-comprovante"
                arquivo={comprovanteFile}
                lendo={extraindoComprovante}
                versao={versaoComprovante}
                onEscolher={lerComprovante}
                onRemover={removerComprovante}
              />
                <p className="text-xs text-muted-foreground">
                  {extraindoComprovante ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" /> Lendo o
                      comprovante…
                    </span>
                  ) : comprovanteFile ? (
                    <>
                      <strong>{comprovanteFile.name}</strong> lido — data, local,
                      protocolo e endereço preenchidos. Ao salvar, o arquivo
                      entra nos Documentos do caso seguindo a numeração.
                    </>
                  ) : (
                    <>
                      Anexe o comprovante e a IA preenche data, local, protocolo
                      e endereço — e o arquivo sobe pros Documentos do caso ao
                      salvar.
                    </>
                  )}
                </p>
                <div className="space-y-1.5 border-t border-dashed pt-2">
                  <Label
                    htmlFor="t-publicacao-colada"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    …ou cole o texto da publicação/intimação
                  </Label>
                  <Textarea
                    id="t-publicacao-colada"
                    rows={3}
                    value={publicacaoColada}
                    onChange={(e) => setPublicacaoColada(e.target.value)}
                    placeholder="Cole aqui a publicação (Legalmail/DJE) que marcou a perícia — a IA preenche os campos do mesmo jeito."
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={extraindoComprovante || !publicacaoColada.trim()}
                    onClick={lerPublicacaoColada}
                  >
                    {extraindoComprovante ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    Ler publicação
                  </Button>
                </div>
                {comprovanteDivergente && (
                  <div className="space-y-2 rounded-md border border-red-300 bg-red-50/70 p-3">
                    <p className="text-sm font-medium text-red-900">
                      Comprovante de outra pessoa — nada foi preenchido.
                    </p>
                    <p className="text-xs text-red-900/80">
                      O comprovante é de{" "}
                      <strong>{comprovanteDivergente.requerente}</strong>, mas o
                      caso é de <strong>{ctxCaso?.cliente_nome}</strong>. Anexe o
                      arquivo certo — ou, se tiver certeza de que é a mesma
                      pessoa (nome grafado diferente no cadastro), confirme
                      abaixo. Enquanto isso, o salvar fica bloqueado.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          aplicarComprovante(
                            comprovanteDivergente.campos,
                            comprovanteDivergente.file,
                          );
                          setComprovanteDivergente(null);
                          toast.success(
                            "Comprovante aceito — confira os campos preenchidos.",
                          );
                        }}
                      >
                        Confirmei — é o mesmo cliente
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setComprovanteDivergente(null);
                          setVersaoComprovante((v) => v + 1);
                        }}
                      >
                        Descartar arquivo
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

          {!(soAndamentosSel && !editando) && (<>
          <div className="space-y-1.5">
            <Label htmlFor="t-titulo">Título</Label>
            <Input
              id="t-titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex: Comunicar parceiro sobre indeferimento"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="t-descricao">Descrição</Label>
            <Textarea
              id="t-descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Notas, contexto, links..."
              rows={4}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Selecao
  value={tipo}
  onChange={(v) => setTipo(v as TarefaTipo)}
  opcoes={[
    ...TIPOS.map((t) => ({ value: t, label: TIPO_LABEL[t] })),
  ]}
/>
              {tipo === "pericia" && (
                <label className="flex items-start gap-2 pt-1 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={periciaEvento}
                    onChange={(e) => setPericiaEvento(e.target.checked)}
                    className="mt-0.5 accent-[var(--gold)]"
                  />
                  <span>
                    É a perícia em si — aparece na <strong>Agenda</strong>. Desmarque
                    pra tarefa sobre a perícia (acompanhar resultado, contatar…).
                  </span>
                </label>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Prioridade</Label>
              <Selecao
  value={String(prioridade)}
  onChange={(v) => setPrioridade(Number(v))}
  opcoes={[
    ...[1, 2, 3, 4].map((p) => ({ value: String(p), label: PRIORIDADE_LABEL[p] })),
  ]}
/>
            </div>
          </div>
          </>)}

          {editando && (
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Selecao
  value={status}
  aria-label="Status"
  onChange={(v) => {
                  // "Feito" abre o popup de conclusão (não muda o status direto):
                  // Concluir tarefa (→ próxima sugerida) / Excluir com motivo.
                  if (v === "feito" && tarefa && tarefa.status !== "feito") {
                    setModoPopupSheet("concluir");
                    setConcluindoNoSheet(tarefa);
                    return;
                  }
                  setStatus(v as TarefaStatus);
                }}
  opcoes={[
    ...(STATUS_ORDEM.includes(status)
                    ? STATUS_ORDEM
                    : [...STATUS_ORDEM, status]
                  ).map((s) => ({ value: s, label: STATUS_LABEL[s] })),
  ]}
/>
            </div>
          )}

          {dataAutomatica ? (
            <div className="space-y-1.5" data-testid="data-automatica">
              <Label>Data</Label>
              <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
                {textoDataAutomatica()}
              </p>
            </div>
          ) : (
          <div className="space-y-1.5">
            <Label htmlFor="t-due">
              {templateAgenda ? "Data e hora da perícia" : "Data"}
            </Label>
            <Input
              id="t-due"
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            {relogio && relogioRef && relogio.status === "aberto" && (
              <p className="text-xs text-muted-foreground" data-testid="relogio-linha">
                <span className="font-medium text-foreground">
                  {ETAPA_LABEL[relogioRef.etapa]}
                </span>
                {relogio.etapas[relogioRef.etapa]
                  ? " até " + dataBR(relogio.etapas[relogioRef.etapa] as string)
                  : ""}
                {" · "}
                {resumoRelogio(relogio)}
                {relogio.origem_estimada && " · data do indeferimento não informada"}
              </p>
            )}
          </div>
          )}

          {templateAgenda && (
            <div className="space-y-1.5">
              <Label htmlFor="t-local">Local</Label>
              <Input
                id="t-local"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                placeholder="Ex: APS Cabreúva, endereço, sala..."
              />
            </div>
          )}

          {!editando &&
            (agendaTipoDoTemplate === "pericia" ||
              agendaTipoDoTemplate === "audiencia") &&
            !!casoId &&
            !!ctxCaso &&
            !ctxCaso.parceiro_id && (
              <p className="rounded-md border border-dashed bg-muted/40 p-2.5 text-xs text-muted-foreground">
                Este caso não tem parceiro indicador — nenhum aviso será enviado
                e não nascerá tarefa de aviso.
              </p>
            )}

          {avisoAplicavel && (
            <AvisoParceiroEvento
              rotulo={agendaTipoDoTemplate === "audiencia" ? "audiência" : "perícia"}
              ativo={avisoAtivo}
              onAtivoChange={setAvisoAtivo}
              texto={avisoTexto}
              onTextoChange={(v) => {
                setAvisoTexto(v);
                setAvisoEditado(true);
              }}
            />
          )}

          {templateTemSolicitacao && !editando && (
            <div className="space-y-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/40 p-3">
              <Label htmlFor="t-docs-exigencia" className="text-amber-900">
                {templateTemPrazoFatalForm
                  ? "Documentos solicitados pela Justiça"
                  : "Documentos solicitados pelo INSS"}
              </Label>
              <Textarea
                id="t-docs-exigencia"
                value={docsExigencia}
                onChange={(e) => setDocsExigencia(e.target.value)}
                placeholder={
                  templateTemPrazoFatalForm
                    ? "Cole aqui o trecho da publicação (Legalmail) com os documentos pedidos. A IA reescreve em linguagem simples pro parceiro; se estiver indisponível, esse texto vai como está."
                    : "Cole aqui o trecho do despacho/exigência do INSS com a lista de documentos pedidos. Esse texto vai pra descrição da solicitação que aparece ao parceiro."
                }
                rows={4}
              />
              <p className="text-xs text-amber-900/70">
                {templateTemPrazoFatalForm ? (
                  <>
                    A IA reescreve esse trecho em linguagem simples — é a versão
                    reescrita que o parceiro vê na aba{" "}
                    <strong>Documentos solicitados</strong> do caso.
                  </>
                ) : (
                  <>
                    Esse texto fica visível ao parceiro na aba{" "}
                    <strong>Documentos solicitados</strong> do caso.
                  </>
                )}
              </p>
            </div>
          )}

          {templateTemAnaliseIndeferimento && !editando && (
            <div className="space-y-1.5 rounded-lg border border-dashed border-red-300 bg-red-50/40 p-3">
              <Label htmlFor="t-data-indeferimento" className="text-red-900">
                Data do indeferimento
              </Label>
              <Input
                id="t-data-indeferimento"
                type="date"
                max={hojeChaveBR()}
                value={dataIndeferimento}
                onChange={(e) => setDataIndeferimento(e.target.value)}
              />
              <p className="text-xs text-red-900/70">
                O prazo do caso conta desta data: análise em 10 dias, montagem em 20,
                revisão em 25, protocolo em 30 (limite 40, só com a Mara).
              </p>
            </div>
          )}

          {!!fatalPadraoDias && !templateTemPrazoFatalForm && !editando && (
            <div className="space-y-1.5 rounded-lg border border-dashed border-red-300 bg-red-50/40 p-3">
              <Label htmlFor="t-prazo-fatal-inss" className="text-red-900">
                Prazo fatal da exigência
              </Label>
              <Input
                id="t-prazo-fatal-inss"
                type="date"
                value={prazoFatal}
                onChange={(e) => setPrazoFatal(e.target.value)}
              />
              <p className="text-xs text-red-900/70">
                {fatalPadraoDias} dias corridos. Mude só quando o INSS der prazo menor. O
                parceiro recebe 3 dias antes.
              </p>
            </div>
          )}

          {templateTemPrazoFatalForm && !editando && (
            <div className="space-y-2 rounded-lg border border-dashed border-red-300 bg-red-50/40 p-3">
              <Label className="text-red-900">Prazo judicial</Label>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label
                    htmlFor="t-pub-data"
                    className="text-xs font-normal text-red-900/80"
                  >
                    Publicado em
                  </Label>
                  <Input
                    id="t-pub-data"
                    type="date"
                    value={pubData}
                    onChange={(e) => {
                      setPubData(e.target.value);
                      recalcularFatal(e.target.value, prazoDias, prazoDiasCustom);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-normal text-red-900/80">
                    Prazo (dias úteis)
                  </Label>
                  <Selecao
  value={prazoDias}
  aria-label="Prazo em dias úteis"
  onChange={(v) => {
                      setPrazoDias(v);
                      recalcularFatal(pubData, v, prazoDiasCustom);
                    }}
  opcoes={[
    { value: "5", label: "5 dias" },
    { value: "10", label: "10 dias" },
    { value: "15", label: "15 dias" },
    { value: "outro", label: "Outro…" },
  ]}
  placeholder="Escolher"
/>
                </div>
              </div>
              {prazoDias === "outro" && (
                <Input
                  type="number"
                  min={1}
                  placeholder="Quantos dias úteis?"
                  aria-label="Prazo em dias úteis (outro)"
                  value={prazoDiasCustom}
                  onChange={(e) => {
                    setPrazoDiasCustom(e.target.value);
                    recalcularFatal(pubData, "outro", e.target.value);
                  }}
                />
              )}
              <div className="space-y-1">
                <Label
                  htmlFor="t-prazo-fatal"
                  className="text-xs font-normal text-red-900/80"
                >
                  Prazo fatal (fim do prazo judicial)
                </Label>
                <Input
                  id="t-prazo-fatal"
                  type="date"
                  value={prazoFatal}
                  onChange={(e) => setPrazoFatal(e.target.value)}
                />
              </div>
              <p className="text-xs text-red-900/70">
                Calculado em dias úteis a partir do dia útil seguinte à
                publicação. Feriado não é descontado — confira e ajuste o fatal
                se precisar. A tarefa FATAL é criada para o dia útil anterior.
              </p>
            </div>
          )}

          {!(soAndamentosSel && !editando) && (
          <div className="space-y-1.5">
            <Label>
              {!editando && extrasResp.length > 0
                ? "Responsável (tarefa principal)"
                : "Responsável"}
            </Label>
            {/* Com várias tarefas no template, mostra QUAL é a principal —
                mesmo estilo das extras logo abaixo. */}
            {!editando && extrasResp.length > 0 && titulo.trim() && (
              <p className="text-xs text-muted-foreground">{titulo}</p>
            )}
            <Selecao
  value={responsavelId ?? "sem"}
  onChange={(v) => setResponsavelId(v === "sem" ? null : v)}
  opcoes={[
    { value: "sem", label: editando ? "Sem responsável" : "Definir automaticamente" },
    ...internos.map((u) => ({ value: u.id, label: u.nome ?? "(sem nome)" })),
  ]}
/>
            <AvisoDeCarga
              erro={cargaInternos.erro}
              carregando={cargaInternos.carregando}
              onTentar={cargaInternos.recarregar}
            />
          </div>
          )}

          {/* Template que cria mais tarefas: um responsável por tarefa extra,
              pré-preenchido com o executor padrão do template. */}
          {!editando && extrasResp.length > 0 && (
            <div className="space-y-2 rounded-md border p-3">
              <Label>Responsáveis das outras tarefas do template</Label>
              {extrasResp.map((e) => (
                <div key={e.index} className="space-y-1">
                  <p className="text-xs text-muted-foreground">{e.titulo}</p>
                  <Selecao
  value={e.respId}
  onChange={(v) =>
                      setExtrasResp((prev) =>
                        prev.map((x) =>
                          x.index === e.index ? { ...x, respId: v } : x,
                        ),
                      )}
  opcoes={[
    { value: "herdar", label: "Mesmo da tarefa principal" },
    { value: "sem", label: "Definir automaticamente" },
    ...internos.map((u) => ({ value: u.id, label: u.nome ?? "(sem nome)" })),
  ]}
/>
                </div>
              ))}
            </div>
          )}

        </div>

        <SheetFooter className="gap-2 sm:gap-2">
          {editando && podeMexer && (
            <Button
              variant="ghost"
              onClick={abrirExcluir}
              disabled={salvando}
              className="mr-auto text-destructive hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
              Excluir
            </Button>
          )}
          <Button variant="outline" onClick={fechar} disabled={salvando}>
            {podeMexer ? "Cancelar" : "Fechar"}
          </Button>
          {/* Sem argumento de propósito: passar o evento do clique aqui faria
              `justificativa` chegar preenchida e pular o diálogo do prazo fatal. */}
          {podeMexer && (
            <Button onClick={() => void salvar()} disabled={salvando}>
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>

      {/* Adiar prazo fatal: exige justificativa, que vira andamento interno.
          Não bloqueia — a pessoa pode ter um motivo legítimo —, mas obriga a
          dizer qual, e deixa isso gravado no caso. */}
      <AlertDialog open={confirmandoAdiamento} onOpenChange={setConfirmandoAdiamento}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlarmClock className="h-5 w-5 text-destructive" />
              Isso é um prazo fatal
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Você está adiando de{" "}
                  <strong className="text-foreground">
                    {tarefa?.due_at ? formatarDueAtCurto(tarefa.due_at) : "sem prazo"}
                  </strong>{" "}
                  para{" "}
                  <strong className="text-foreground">
                    {formatarDueAtCurto(isoFromInputDateTime(dueDate))}
                  </strong>
                  . Prazo fatal não deveria ser adiado.
                </p>
                {veredicto?.tipo === "justificar" && veredicto.tiraDaProxima && (
                  <p className="text-destructive">
                    Isso tira {veredicto.tiraDaProxima.dias}{" "}
                    {veredicto.tiraDaProxima.dias === 1 ? "dia" : "dias"} da etapa
                    seguinte ({ETAPA_LABEL[veredicto.tiraDaProxima.etapa].toLowerCase()}): a
                    data dela não muda.
                  </p>
                )}
                <p>
                  Se for realmente necessário, escreva o motivo. Ele fica registrado
                  como andamento interno no caso — <strong>o parceiro não vê</strong>.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-1.5">
            <Label className="text-xs">Justificativa</Label>
            <Textarea
              rows={3}
              autoFocus
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder="Por que o prazo não pôde ser cumprido?"
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setJustificativa("");
                // Devolve o campo à data original: cancelar tem que desfazer o
                // adiamento, senão a pessoa salva depois sem passar por aqui.
                setDueDate(inputDateTimeValueFromIso(tarefa?.due_at ?? null));
              }}
            >
              Manter o prazo
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={justificativa.trim().length < 10}
              onClick={() => {
                const j = justificativa.trim();
                setConfirmandoAdiamento(false);
                setJustificativa("");
                void salvar(j);
              }}
            >
              Adiar mesmo assim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {tarefa && relogio && (
        <PedirProrrogacaoDialog
          aberto={pedindoProrrogacao !== null}
          tarefaId={tarefa.id}
          relogio={relogio}
          dataSugerida={pedindoProrrogacao}
          onFechar={(enviado) => {
            setPedindoProrrogacao(null);
            // O prazo continua o de antes até a Mara decidir.
            setDueDate(inputDateTimeValueFromIso(tarefa.due_at ?? null));
            if (enviado) onSaved();
          }}
        />
      )}

      {/* Guardas do agendamento: data passada / perícia duplicada no dia. */}
      <AlertDialog
        open={!!avisosAgenda}
        onOpenChange={(o) => {
          if (!o) setAvisosAgenda(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlarmClock className="h-5 w-5 text-destructive" />
              Tem certeza que quer agendar?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {(avisosAgenda ?? []).map((a) => (
                  <p key={a}>{a}</p>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar e corrigir</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                ignorarAvisosAgenda.current = true;
                setAvisosAgenda(null);
                void salvar();
              }}
            >
              Agendar mesmo assim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Popup de conclusão/exclusão: Status="Feito" ou o botão Excluir.
          Só para quem pode escrever na tarefa — ele grava direto. */}
      {podeMexer && (
      <ConcluirTarefaDialog
        tarefa={concluindoNoSheet}
        modoInicial={modoPopupSheet}
        onClose={() => setConcluindoNoSheet(null)}
        // Concluir daqui salva TODAS as edições pendentes do painel junto com
        // o status (revisão 2026-09-02: antes só o status ia pro banco e o que
        // estava digitado se perdia). salvar() fecha o sheet quando persiste.
        concluir={async () => {
          setStatus("feito");
          const ok = await salvar(undefined, "feito");
          if (!ok) {
            throw new Error("A tarefa não foi salva — revise o painel.");
          }
        }}
        // O popup já se fecha (onClose acima) antes de chamar estes dois.
        onCriarProxima={onConcluida && ((t, sugestao) => onConcluida(t.caso_id, sugestao))}
        onExcluida={() => {
          onSaved();
          onClose();
        }}
      />
      )}
    </Sheet>
  );
}
