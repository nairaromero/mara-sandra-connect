// Acompanhamento do resultado da perícia — checagem de 10 em 10 dias.
//
// Aparece dentro do TarefaSheet/TarefaCard quando
// tarefa.metadata.acompanhamento_pericia === true.
//
// Dois botões:
//  - "Ainda sem resultado" → registra a conferência, cria andamento INTERNO
//    (não vai pro parceiro: são muitas checagens, viraria spam) e empurra o
//    prazo +10 dias. O andamento é vinculado ao processo do caso quando há
//    só um — a tarefa migrada do TI vem sem processo, e sem esse resgate o
//    andamento caía em "Andamentos Gerais", parecendo que nada aconteceu.
//  - "Resultado saiu" → encerra a tarefa e cria andamento VISÍVEL ao parceiro,
//    que é a notícia que ele espera.
//
// Perícia JUDICIAL (`ehPericiaJudicial`) não tem deferido/indeferido: o que sai
// é um LAUDO (favorável, parcial ou desfavorável) e o processo segue até a
// sentença. Os botões mudam, o andamento fala em laudo e a corrente seguinte é
// a de analisar o laudo — nunca a do Concedido (caso apontado pela Mara em
// 25/11/2026: o "deferido" lançou benefício concedido num processo judicial).
//
// O escalonamento (ouvidoria 30d / peticionar 60d / ajuizar 90d) NÃO mora
// aqui: é um job diário no banco. Se ninguém clicar em nada, o alerta nasce
// do mesmo jeito — é a diferença entre um lembrete e um controle de prazo.

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Loader2, Newspaper, Stethoscope } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/lib/supabase";
import type { TarefaComJoins } from "@/lib/tarefas/types";
import { useDestaque } from "@/lib/destaque/destaque-context";
import { dataHoraBR, formatarBR } from "@/lib/fuso";
import { useAuth } from "@/hooks/use-auth";
import { aplicarTemplateProgramatico } from "@/lib/tarefas/aplicador";
import { lerLista, lerUm } from "@/lib/leitura";
import { periciaAindaNaoAconteceu } from "@/lib/agenda/helpers";
import { prazoEmDiasNesteHorario } from "@/lib/tarefas/prazo-em-dias";
import { JustificarDialog } from "@/components/justificar-dialog";
import {
  andamentoDoLaudo,
  ehPericiaJudicial,
  META_ANALISE_LAUDO,
  META_LAUDO_PUBLICACAO_ID,
  META_LAUDO_PUBLICADO_EM,
  TEMPLATE_LAUDO_JUDICIAL,
  type LaudoPericia,
} from "@/lib/tarefas/pericia";

const DIAS_ENTRE_CHECAGENS = 10;

type Desfecho = "deferido" | "indeferido";
type Acao =
  | { tipo: "sem" }
  | { tipo: "desfecho"; desfecho: Desfecho }
  | { tipo: "laudo"; laudo: LaudoPericia };

const TEMPLATE_DO_DESFECHO: Record<Desfecho, string> = {
  deferido: "concedido",
  indeferido: "indeferido",
};

interface Props {
  tarefa: TarefaComJoins;
  onUpdated: () => void;
  compacto?: boolean;
  stopPropagation?: boolean;
}

function fmt(d: Date): string {
  return formatarBR(d, { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function AcompanhamentoPericia({
  tarefa,
  onUpdated,
  compacto = false,
  stopPropagation = false,
}: Props) {
  const meta = (tarefa.metadata ?? {}) as {
    pericia_em?: string;
    checagens?: string[];
    [META_LAUDO_PUBLICADO_EM]?: string;
  };
  const laudoPublicadoEm = meta[META_LAUDO_PUBLICADO_EM]
    ? new Date(meta[META_LAUDO_PUBLICADO_EM] as string)
    : null;
  const checagens = meta.checagens ?? [];
  const periciaEm = meta.pericia_em ? new Date(meta.pericia_em) : null;
  const diasDesde = periciaEm
    ? Math.floor((Date.now() - periciaEm.getTime()) / 86400_000)
    : null;

  const judicial = ehPericiaJudicial(tarefa);
  const [agindo, setAgindo] = useState<"sem" | Desfecho | LaudoPericia | null>(null);
  // Resultado de perícia que ainda não aconteceu: espera a justificativa.
  const [aJustificar, setAJustificar] = useState<Acao | null>(null);
  const { usuario } = useAuth();
  const { marcar: marcarDestaque } = useDestaque();

  // Tarefa migrada do Tramitação Inteligente chega sem processo vinculado, e o
  // andamento herdava esse vazio. Como a tela do caso agrupa andamentos por
  // processo, ele caía sozinho em "Andamentos Gerais" — longe do processo onde
  // a perícia está — e parecia que o clique não tinha feito nada. Quando o caso
  // tem um único processo, não há ambiguidade: vincula nele. Com mais de um,
  // continua sem vínculo (chutar o processo errado é pior que não vincular).
  async function resolverProcesso(): Promise<{
    processo_admin_id: string | null;
    processo_judicial_id: string | null;
  }> {
    if (tarefa.processo_admin_id || tarefa.processo_judicial_id) {
      return {
        processo_admin_id: tarefa.processo_admin_id,
        processo_judicial_id: tarefa.processo_judicial_id,
      };
    }

    // Pelo túnel de leitura: consulta que falha não pode virar "caso sem
    // processo" — o andamento iria para "Andamentos Gerais" sem ninguém saber.
    const [admIds, judIds] = await Promise.all([
      lerLista<{ id: string }>(
        supabase.from("processos_admin").select("id").eq("caso_id", tarefa.caso_id!),
        "requerimentos do caso",
      ),
      lerLista<{ id: string }>(
        supabase.from("processos_judiciais").select("id").eq("caso_id", tarefa.caso_id!),
        "processos judiciais do caso",
      ),
    ]);

    if (admIds.length === 1 && judIds.length === 0) {
      return { processo_admin_id: admIds[0].id, processo_judicial_id: null };
    }
    if (judIds.length === 1 && admIds.length === 0) {
      return { processo_admin_id: null, processo_judicial_id: judIds[0].id };
    }
    return { processo_admin_id: null, processo_judicial_id: null };
  }

  // O que o clique registra. Desfecho (INSS) emenda no template Concedido ou
  // Indeferido (pedido da Naira, 2026-09-01); laudo (judicial) emenda na
  // análise do laudo. Um clique é uma coisa OU outra — é o tipo que impede o
  // Concedido de nascer de um laudo.
  // Laudo ou resultado de uma perícia que ainda não aconteceu: alguma coisa
  // mudou. O sistema deixa, mas pergunta e exige a justificativa (Naira,
  // 30/11/2026). "Ainda sem resultado" não precisa: é o esperado.
  function responder(acao: Acao) {
    if (acao.tipo !== "sem" && periciaAindaNaoAconteceu(meta, Date.now())) {
      setAJustificar(acao);
      return;
    }
    void registrar(acao);
  }

  async function registrar(acao: Acao, justificativa?: string) {
    if (agindo) return;
    const saiu = acao.tipo !== "sem";
    const laudo = acao.tipo === "laudo" ? acao.laudo : undefined;
    const desfecho = acao.tipo === "desfecho" ? acao.desfecho : undefined;
    // Botão de um mundo na perícia do outro: não registra.
    if (saiu && judicial !== !!laudo) return;
    setAgindo(laudo ?? desfecho ?? "sem");
    try {
      const agora = new Date();
      const dia = fmt(agora);
      const texto = laudo
        ? andamentoDoLaudo(laudo, dia)
        : desfecho
          ? {
              titulo: `Resultado da perícia — ${desfecho === "indeferido" ? "INDEFERIDO" : "DEFERIDO"} (${dia})`,
              descricao: "Resultado da perícia saiu; acompanhamento encerrado.",
            }
          : {
              titulo: `Conferência: ${judicial ? "laudo da perícia judicial" : "resultado da perícia"} ainda não saiu — ${dia}`,
              descricao: `Conferido em ${dia}. Próxima conferência em ${DIAS_ENTRE_CHECAGENS} dias.`,
            };
      let semVinculo = false;
      // O processo desta perícia: vai no andamento E na corrente seguinte
      // (Concedido/Indeferido), que é deste processo e de nenhum outro (#397).
      let vinculo: { processo_admin_id: string | null; processo_judicial_id: string | null } = {
        processo_admin_id: tarefa.processo_admin_id,
        processo_judicial_id: tarefa.processo_judicial_id,
      };

      // A tarefa como está AGORA no banco: o gatilho da publicação e a
      // remarcação escrevem no metadata por fora, e a cópia do card pode ser de
      // antes — gravar por cima dela apagaria o aviso do laudo e o vínculo.
      const atual = await lerUm<{ metadata: Record<string, unknown> | null }>(
        supabase.from("tarefas").select("metadata").eq("id", tarefa.id).maybeSingle(),
        "a tarefa de conferência",
      );
      const metaAtual = (atual?.metadata ?? tarefa.metadata ?? {}) as Record<string, unknown>;

      if (tarefa.caso_id) {
        vinculo = await resolverProcesso();
        semVinculo = !vinculo.processo_admin_id && !vinculo.processo_judicial_id;
        // A natureza vale pelo processo JÁ resolvido: tarefa antiga, sem
        // processo, num caso cujo único processo é judicial, mostrava os botões
        // do INSS — e "deferido" lançaria Concedido no processo judicial.
        const judicialDeFato = ehPericiaJudicial({
          metadata: metaAtual,
          processo_judicial_id: vinculo.processo_judicial_id,
        });
        if (saiu && judicialDeFato !== !!laudo) {
          toast.error(
            judicialDeFato
              ? "Esta perícia é de processo judicial: o que se registra é o laudo."
              : "Esta perícia é do INSS: o que se registra é o resultado.",
            { description: "Ligue a tarefa ao processo certo e registre de novo." },
          );
          return;
        }
        const { data: and, error } = await supabase
          .from("andamentos")
          .insert({
            caso_id: tarefa.caso_id,
            processo_admin_id: vinculo.processo_admin_id,
            processo_judicial_id: vinculo.processo_judicial_id,
            origem: "interno",
            titulo: texto.titulo,
            descricao:
              texto.descricao +
              (justificativa
                ? ` Registrado antes da data marcada para a perícia. Justificativa: ${justificativa}`
                : ""),
            data_evento: agora.toISOString(),
            // Só a notícia boa vai pro parceiro. As conferências sem novidade
            // são ruído pra quem está do lado de fora.
            visivel_parceiro: saiu,
            metadata: {
              acompanhamento_pericia: true,
              resultado_saiu: saiu,
              tarefa_id: tarefa.id,
              ...(laudo ? { laudo_pericia_judicial: laudo } : {}),
              ...(justificativa ? { registrado_antes_da_pericia: justificativa } : {}),
            },
          })
          .select("id")
          .single();
        if (error) throw error;
        marcarDestaque(and.id as string);
        if (saiu) {
          supabase.functions
            .invoke("notify-novo-andamento", { body: { andamento_id: and.id } })
            .catch(() => {});
        }
      }

      const novoDue = saiu
        ? null
        : prazoEmDiasNesteHorario(DIAS_ENTRE_CHECAGENS);

      const { error: errT } = await supabase
        .from("tarefas")
        .update({
          status: saiu ? "feito" : tarefa.status,
          completed_at: saiu ? agora.toISOString() : null,
          due_at: novoDue,
          metadata: {
            ...metaAtual,
            checagens: [
              ...(Array.isArray(metaAtual.checagens) ? (metaAtual.checagens as string[]) : checagens),
              agora.toISOString(),
            ],
            ...(saiu ? { resultado_em: agora.toISOString() } : {}),
            ...(laudo ? { laudo_pericia_judicial: laudo } : {}),
            ...(justificativa ? { registrado_antes_da_pericia: justificativa } : {}),
          },
        })
        .eq("id", tarefa.id);
      if (errT) throw errT;

      // Desfecho emenda no template certo (Concedido / Indeferido); laudo
      // judicial emenda na análise do laudo.
      const proximo = laudo
        ? TEMPLATE_LAUDO_JUDICIAL
        : desfecho
          ? TEMPLATE_DO_DESFECHO[desfecho]
          : null;
      // Uma análise por LAUDO. Não nasce outra quando:
      //  - a publicação DESTE laudo (a que avisou esta conferência) já abriu a
      //    dela — esteja aberta ou já concluída;
      //  - já há uma análise de laudo aberta neste processo pelo botão (laudo
      //    anterior ainda em análise).
      // Publicação de outro laudo não conta: cada uma tem a sua tarefa.
      let analiseJaAberta = false;
      if (laudo && tarefa.caso_id && vinculo.processo_judicial_id) {
        const publicacao = metaAtual[META_LAUDO_PUBLICACAO_ID];
        const base = () =>
          supabase
            .from("tarefas")
            .select("id")
            .eq("caso_id", tarefa.caso_id!)
            .eq("processo_judicial_id", vinculo.processo_judicial_id!)
            .eq(`metadata->>${META_ANALISE_LAUDO}`, "true")
            .limit(1);
        const [daPublicacao, doBotao] = await Promise.all([
          typeof publicacao === "string"
            ? lerLista<{ id: string }>(
                base().eq("metadata->>origem_andamento_id", publicacao),
                "análise aberta pela publicação deste laudo",
              )
            : Promise.resolve([]),
          lerLista<{ id: string }>(
            base()
              .in("status", ["a_fazer", "fazendo"])
              .eq("metadata->>template_aplicado", TEMPLATE_LAUDO_JUDICIAL),
            "análise de laudo aberta neste processo",
          ),
        ]);
        analiseJaAberta = daPublicacao.length > 0 || doBotao.length > 0;
      }

      if (proximo && tarefa.caso_id && !analiseJaAberta) {
        try {
          await aplicarTemplateProgramatico({
            nomeTemplate: proximo,
            casoId: tarefa.caso_id,
            clienteNome: tarefa.caso?.cliente?.nome ?? "cliente",
            responsavelId: tarefa.responsavel_id,
            autorId: usuario?.id ?? null,
            processoAdminId: vinculo.processo_admin_id,
            processoJudicialId: vinculo.processo_judicial_id,
          });
        } catch (e) {
          toast.warning(`${laudo ? "Laudo" : "Resultado"} registrado, mas a sequência não abriu`, {
            description:
              ((e as { message?: string }).message ?? "") +
              (laudo
                ? " — abra à mão a tarefa de analisar o laudo."
                : " — aplique o template " +
                  (desfecho === "indeferido" ? "Indeferido" : "Concedido") +
                  " à mão."),
          });
        }
      }

      toast.success(
        laudo
          ? analiseJaAberta
            ? "Laudo registrado — a análise deste laudo já foi aberta neste processo."
            : "Laudo registrado — análise do laudo aberta. O processo segue até a sentença."
          : saiu
            ? desfecho === "indeferido"
              ? "Indeferido registrado — análise do indeferimento aberta."
              : "Deferimento registrado — análise e implantação abertas."
            : `Conferência registrada. Próxima em ${DIAS_ENTRE_CHECAGENS} dias.`,
        // Sem vínculo, o andamento não entra no card do processo — dizer onde
        // ele foi parar evita a leitura de que o clique não fez nada.
        semVinculo
          ? {
              description:
                "O andamento ficou em “Andamentos Gerais”: o caso tem mais de um processo, então não dá pra vincular sozinho.",
            }
          : undefined,
      );
      onUpdated();
    } catch (err) {
      const e = err as { message?: string };
      toast.error(e.message || "Não foi possível registrar.");
    } finally {
      setAgindo(null);
    }
  }

  return (
    <div
      className={
        (compacto ? "space-y-1.5" : "space-y-2 rounded-md border p-3 bg-muted/20") +
        " text-sm"
      }
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
    >
      {!compacto && (
        <div className="flex items-center gap-2">
          <Stethoscope className="h-4 w-4 text-[var(--gold)]" />
          <span className="font-medium">
            {judicial ? "Laudo da perícia judicial" : "Resultado da perícia"}
          </span>
          {diasDesde !== null && (
            <Badge variant="outline" className="font-normal">
              {diasDesde}d desde a perícia
            </Badge>
          )}
          {checagens.length > 0 && (
            <Badge variant="outline" className="font-normal">
              {checagens.length} conferência{checagens.length > 1 ? "s" : ""}
            </Badge>
          )}
        </div>
      )}

      {judicial && laudoPublicadoEm && tarefa.status !== "feito" && (
        <p className="text-xs flex items-center gap-1 text-amber-800 dark:text-amber-300">
          <Newspaper className="h-3.5 w-3.5 shrink-0" />
          Chegou publicação sobre o laudo em {fmt(laudoPublicadoEm)} — leia o laudo e registre.
        </p>
      )}

      {tarefa.status === "feito" ? (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {judicial ? "Laudo registrado." : "Resultado registrado."}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={agindo !== null}
              onClick={() => responder({ tipo: "sem" })}
            >
              {agindo === "sem" ? (
                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
              ) : (
                <Clock className="h-3.5 w-3.5 mr-1" />
              )}
              {judicial ? "Ainda sem laudo" : "Ainda sem resultado"}
            </Button>
            {judicial
              ? (
                  [
                    ["favoravel", "Laudo favorável"],
                    ["parcial", "Parcialmente favorável"],
                    ["desfavoravel", "Laudo desfavorável"],
                  ] as const
                ).map(([laudo, rotulo]) => (
                  <Button
                    key={laudo}
                    size="sm"
                    variant={laudo === "favoravel" ? "default" : "outline"}
                    disabled={agindo !== null}
                    onClick={() => responder({ tipo: "laudo", laudo })}
                  >
                    {agindo === laudo ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    )}
                    {rotulo}
                  </Button>
                ))
              : (
                  [
                    ["deferido", "Saiu — deferido"],
                    ["indeferido", "Saiu — indeferido"],
                  ] as const
                ).map(([desfecho, rotulo]) => (
                  <Button
                    key={desfecho}
                    size="sm"
                    variant={desfecho === "deferido" ? "default" : "outline"}
                    disabled={agindo !== null}
                    onClick={() => responder({ tipo: "desfecho", desfecho })}
                  >
                    {agindo === desfecho ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    )}
                    {rotulo}
                  </Button>
                ))}
          </div>
          {!compacto && (
            <p className="text-xs text-muted-foreground">
              {judicial ? (
                <>
                  Sem laudo, a conferência volta em {DIAS_ENTRE_CHECAGENS} dias. O laudo não é a
                  decisão: ao registrar, abre a análise do laudo e o processo segue até a sentença.
                </>
              ) : (
                <>
                  Sem resultado, a conferência volta em {DIAS_ENTRE_CHECAGENS} dias. Aos 30, 60 e 90
                  dias da perícia nascem sozinhos os alertas de ouvidoria, peticionamento e
                  ajuizamento.
                </>
              )}
            </p>
          )}
        </>
      )}
      <JustificarDialog
        aberto={aJustificar !== null}
        titulo="A perícia ainda não aconteceu"
        pergunta={
          `Esta perícia está marcada para ${periciaEm ? dataHoraBR(periciaEm) : "uma data futura"} e ainda não aconteceu. ` +
          `Tem certeza de que quer registrar ${judicial ? "o laudo" : "o resultado"} dela?`
        }
        rotulo="Por que registrar antes da data?"
        ajuda="A justificativa fica no andamento do caso, com seu nome e a data."
        placeholder="Ex.: perícia antecipada; o laudo já foi juntado"
        rotuloConfirmar="Registrar"
        onFechar={() => setAJustificar(null)}
        onConfirmar={(texto) => {
          const acao = aJustificar;
          setAJustificar(null);
          if (acao) void registrar(acao, texto);
        }}
      />
    </div>
  );
}
