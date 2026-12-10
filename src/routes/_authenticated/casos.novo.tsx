import { prazoEmDiasNesteHorario } from "@/lib/tarefas/prazo-em-dias";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { cpfValido } from "@shared/documento-campos";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Eye, EyeOff, Plus, X, FileText, FileDown } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import {
  BuscarNoTiDialog,
  BuscarNoLegalmailDialog,
  type ClienteTi,
  type GrupoLegalmail,
} from "@/components/buscar-cliente-externo-dialog";
import { mensagemDeErroEdge } from "@/lib/edge-function-error";
import { useTiposBeneficio } from "@/hooks/use-tipos-beneficio";
import { supabase } from "@/lib/supabase";
import { TIPOS_DOCUMENTO_OPTIONS } from "@/lib/documentos/tipos";
import { MAX_FILE_SIZE_MB, validateFileSizes } from "@/lib/upload-limits";
import { normalizarLinkPasta } from "@/lib/documentos/pasta-externa";
import { ClientOnly } from "@/components/client-only";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Selecao } from "@/components/ui/selecao";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PreencherComDocumentos,
  type ArquivoLido,
  type CamposLidos,
} from "@/components/preencher-com-documentos";
import { NovoParceiroDialog } from "@/components/novo-parceiro-dialog";
import { notificarEquipe } from "@/lib/notificar";
import { criarTarefa, listarInternosAtivos } from "@/lib/tarefas/queries";
import { DrivePickerDialog, type DriveImportedFile } from "@/components/drive-picker-dialog";
import {
  abrirDrivePicker,
  isGoogleDriveConfigured,
  type DrivePickedFile,
} from "@/lib/google-drive";
import { separarTelefone, telefoneCompleto, telefoneParaEnvio } from "@/lib/telefone";
import { TelefoneComPais } from "@/components/telefone-com-pais";

export const Route = createFileRoute("/_authenticated/casos/novo")({
  component: NovoCasoPage,
});

type TipoDocumento = string;

interface DocUpload {
  id: string;
  file: File | null;
  tipo: TipoDocumento;
  tipoPersonalizado: string;
  // Quando o doc veio do Drive, guarda o file_id pra dedupe futura.
  gdriveFileId?: string;
  // Caminho da subpasta no Drive (ex.: "Diversos"). Vazio = raiz/manual.
  pastaRelativa?: string;
}

// Helpers de mascara e validacao
function maskCPF(v: string) {
  return v
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

const schema = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo").max(150),
  cpf: z
    .string()
    .min(14, "CPF incompleto")
    .refine((v) => cpfValido(v.replace(/\D/g, "")), "CPF inválido"),
  data_nascimento: z.string().min(1, "Informe a data de nascimento"),
  telefone: z.string().trim().refine(telefoneCompleto, "Telefone incompleto"),
  email: z.string().trim().email("E-mail inválido").max(150).optional().or(z.literal("")),
  senha_meu_inss: z.string().max(100).optional().or(z.literal("")),
  endereco: z.string().max(200).optional().or(z.literal("")),
  observacoes_cliente: z.string().max(1000).optional().or(z.literal("")),
  tipo_beneficio: z.string().min(1, "Selecione o tipo de benefício"),
  natureza: z.enum(["previdenciario", "civel"]),
  cliente_interno: z.boolean().optional(),
  // o parceiro autoriza (ou não) a gente a entrar em contato com o cliente
  autoriza_contato_cliente: z.boolean().optional(),
  parceiro_id: z.string().optional().or(z.literal("")),
  tarefa_responsavel_id: z.string().optional().or(z.literal("")),
  observacoes_caso: z.string().max(1000).optional().or(z.literal("")),
});

type FormValues = z.infer<typeof schema>;

interface ParceiroOption {
  id: string;
  nome: string | null;
  email: string | null;
}

interface ClienteExistenteRow {
  id: string;
  casos: Array<{ id: string }> | null;
}

interface ClienteInsertRow {
  id: string;
}

interface CasoInsertRow {
  id: string;
}

interface PostgresError {
  code?: string;
  message?: string;
}

function NovoCasoPage() {
  const { usuario, pode, escritorio } = useAuth();
  const marcaEscritorio = escritorio?.marca?.nome_exibicao?.trim() || "o escritório";
  const tiposBeneficio = useTiposBeneficio();
  const navigate = useNavigate();
  const [parceiros, setParceiros] = useState<Array<ParceiroOption>>([]);
  const [internos, setInternos] = useState<
    Array<{ id: string; nome: string | null; email: string | null }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  // Pop-up: o parceiro confirma a autorização de contato ao salvar.
  const [confirmarContatoAberto, setConfirmarContatoAberto] = useState(false);
  const contatoConfirmadoRef = useRef(false);
  // Os documentos sobem um por vez: sem contador o botao fica girando calado
  // por vários segundos quando o cadastro traz muitos anexos (Naira, 2026-09-07).
  const [progressoUpload, setProgressoUpload] = useState<{ feito: number; total: number } | null>(
    null,
  );
  const [showPwd, setShowPwd] = useState(false);
  // Marca que o cliente veio do TI (escolhido pelo nome na busca). Quando true,
  // ao salvar o caso disparamos o sync automatico (importa andamentos +
  // vincula processos) — sem precisar sincronizar manualmente depois.
  const [achadoNoTI, setAchadoNoTI] = useState(false);
  // Idem pro Legalmail: guarda os processos da pessoa escolhida, pra importar
  // junto com a criacao do caso. O Legalmail nao devolve CPF, entao daqui so
  // vem o nome — o resto do cadastro fica pra equipe completar.
  const [processosLegalmail, setProcessosLegalmail] = useState<Array<number>>([]);
  const [docs, setDocs] = useState<Array<DocUpload>>([]);
  // #434: a pasta que vem por link. Quem indica o caso muitas vezes tem tudo
  // numa pasta do OneDrive e não anexa nada — o link vale tanto quanto o anexo.
  const [linkPasta, setLinkPasta] = useState("");
  // Dialog do Google Drive Picker. O parente chama abrirDrivePicker direto
  // antes de abrir o dialog, e so abre o dialog quando o Picker retorna com
  // arquivos selecionados. Isso evita race conditions onde o dialog fechava
  // sozinho durante a interacao com o Picker.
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

  const isInterno = usuario?.tipo === "interno";
  // criar caso e casos:editar (financeiro nao tem): o banco recusaria no salvar
  useEffect(() => {
    if (usuario && !pode("casos:editar")) navigate({ to: "/casos" });
  }, [usuario, pode, navigate]);

  // Nao da pra gravar sem dizer de onde veio o cliente: ou marca "cliente
  // interno", ou escolhe o parceiro indicador. Antes os dois vazios salvavam
  // um caso sem parceiro (= interno) calado. Parceiro logado nao escolhe (o
  // caso ja fica no nome dele), entao a regra so vale pro interno. useForm
  // reaplica _options a cada render, entao o resolver novo passa a valer
  // quando o usuario termina de carregar.
  const schemaComParceiro = useMemo(
    () =>
      schema.superRefine((v, ctx) => {
        if (!isInterno) return;
        if (!v.cliente_interno && !v.parceiro_id) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["parceiro_id"],
            message: 'Selecione o parceiro indicador ou marque "Cliente interno do escritório"',
          });
        }
      }),
    [isInterno],
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(schemaComParceiro),
    defaultValues: {
      nome: "",
      cpf: "",
      data_nascimento: "",
      telefone: "",
      email: "",
      senha_meu_inss: "",
      endereco: "",
      observacoes_cliente: "",
      tipo_beneficio: "",
      natureza: "previdenciario",
      cliente_interno: false,
      autoriza_contato_cliente: false,
      parceiro_id: "",
      tarefa_responsavel_id: "",
      observacoes_caso: "",
    },
  });

  const clienteInternoWatch = form.watch("cliente_interno");

  // Normaliza data vinda do TI para YYYY-MM-DD (formato do input date).
  function coerceData(d: string | null | undefined): string {
    if (!d) return "";
    const s = String(d).trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (br) return `${br[3]}-${br[2]}-${br[1]}`;
    return "";
  }

  // Busca o cliente no Tramitacao Inteligente pelo CPF e pre-preenche o form.
  // Usa check-ti-cliente que, quando o cliente ainda nao existe localmente,
  // retorna customer_ti sem gravar nada.
  // Cliente escolhido pelo nome na busca do TI: preenche o formulario inteiro.
  // O TI devolve CPF, entao aqui da pra completar quase tudo — e por isso ele e
  // a melhor fonte pra cadastro.
  function preencherComTi(c: ClienteTi) {
    setAchadoNoTI(true);
    let campos = 0;
    if (c.nome) {
      form.setValue("nome", c.nome, { shouldValidate: true, shouldDirty: true });
      campos++;
    }
    if (c.cpf) {
      form.setValue("cpf", maskCPF(c.cpf), { shouldValidate: true, shouldDirty: true });
      campos++;
    }
    const nasc = coerceData(c.data_nascimento);
    if (nasc) {
      form.setValue("data_nascimento", nasc, { shouldValidate: true, shouldDirty: true });
      campos++;
    }
    if (c.telefone) {
      form.setValue("telefone", telefoneParaEnvio(separarTelefone(c.telefone).ddi, separarTelefone(c.telefone).numero), {
        shouldValidate: true,
        shouldDirty: true,
      });
      campos++;
    }
    if (c.email) {
      form.setValue("email", c.email, { shouldValidate: true, shouldDirty: true });
      campos++;
    }
    toast.success(
      `${c.nome}: ${campos} campo${campos === 1 ? "" : "s"} preenchido${
        campos === 1 ? "" : "s"
      }. Ao salvar, os andamentos do TI vem junto.`,
    );
  }

  // Cliente escolhido no Legalmail: so o nome vem, porque a API nao expoe o CPF
  // do polo ativo. Os processos ficam guardados pra entrar depois que o caso
  // existir (sync-legalmail-caso precisa de caso_id).
  function preencherComLegalmail(g: GrupoLegalmail) {
    form.setValue("nome", g.nome, { shouldValidate: true, shouldDirty: true });
    const ids = g.processos.map((p) => Number(p.legalmail_id)).filter((n) => Number.isFinite(n));
    setProcessosLegalmail(ids);
    toast.success(
      `${g.nome}: nome preenchido. ${ids.length} processo(s) do Legalmail entram ao salvar.` +
        (g.match !== "cliente_novo" ? " Atencao: ja existe cliente com esse nome." : ""),
    );
  }

  useEffect(() => {
    if (!isInterno) return;
    (async () => {
      const { data, error } = await supabase
        .from("usuarios_escritorio")
        .select("id, nome, email")
        .eq("eh_parceiro", true)
        .order("nome", { ascending: true });
      if (error) {
        console.error(error);
        return;
      }
      const parceirosData = (data || []) as Array<ParceiroOption>;
      setParceiros(parceirosData);
    })();
    listarInternosAtivos().then(setInternos).catch(console.error);
  }, [isInterno]);

  // A tarefa de novo cliente sai por padrão pra quem está cadastrando —
  // sem responsável ela ficava perdida na fila geral.
  useEffect(() => {
    if (!isInterno || !usuario?.id) return;
    if (!form.getValues("tarefa_responsavel_id")) {
      form.setValue("tarefa_responsavel_id", usuario.id);
    }
  }, [isInterno, usuario?.id, form]);

  // Aplica os campos lidos do documento e joga os arquivos na lista de
  // documentos do caso, já com o tipo certo — assim o RG e o comprovante ficam
  // arquivados no caso sem a pessoa anexar duas vezes.
  //
  // Só preenche campo VAZIO: se a pessoa já digitou algo, o que ela digitou
  // vale mais que a leitura da IA e não pode ser sobrescrito.
  function preencherComDocumentos(campos: CamposLidos, arquivos: Array<ArquivoLido>) {
    const atual = form.getValues();

    if (campos.nome && !atual.nome.trim()) {
      form.setValue("nome", campos.nome, { shouldValidate: true, shouldDirty: true });
    }
    if (campos.cpf && !atual.cpf.trim()) {
      form.setValue("cpf", maskCPF(campos.cpf), { shouldValidate: true, shouldDirty: true });
    }
    if (campos.data_nascimento && !atual.data_nascimento.trim()) {
      form.setValue("data_nascimento", campos.data_nascimento, {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
    if (campos.endereco && !(atual.endereco ?? "").trim()) {
      // A coluna aceita 200 caracteres; corta aqui pra o insert não estourar.
      form.setValue("endereco", campos.endereco.slice(0, 200), {
        shouldValidate: true,
        shouldDirty: true,
      });
    }

    setDocs((prev) => {
      // Não duplica se a pessoa ler duas vezes: compara nome + tamanho, que é o
      // que dá pra comparar sem ler o conteúdo de novo.
      const jaTem = (f: File) =>
        prev.some((d) => d.file && d.file.name === f.name && d.file.size === f.size);
      const novos = arquivos
        .filter((a) => !jaTem(a.file))
        .map((a) => ({
          id: crypto.randomUUID(),
          file: a.file,
          tipo: a.tipo as TipoDocumento,
          tipoPersonalizado: "",
        }));
      return novos.length > 0 ? [...prev, ...novos] : prev;
    });
  }

  function addDocsFromFiles(files: FileList | null) {
    if (!files) return;
    const novos: Array<DocUpload> = [];
    for (let i = 0; i < files.length; i++) {
      novos.push({
        id: crypto.randomUUID(),
        file: files[i],
        tipo: "",
        tipoPersonalizado: "",
      });
    }
    setDocs((prev) => [...prev, ...novos]);
  }

  // Recebe arquivos importados do Google Drive (ja baixados como File pelo
  // DrivePickerDialog) e adiciona ao array `docs` ja com tipo pre-inferido.
  // Ao submit do form, eles seguem o mesmo upload-flow dos files manuais.
  async function addDocsFromDrive(arquivos: Array<DriveImportedFile>) {
    const novos: Array<DocUpload> = arquivos.map((a) => ({
      id: crypto.randomUUID(),
      file: a.file,
      tipo: a.tipo,
      tipoPersonalizado: a.tipoPersonalizado,
      gdriveFileId: a.gdriveFileId,
      pastaRelativa: a.pastaRelativa,
    }));
    setDocs((prev) => [...prev, ...novos]);
  }

  function addDocVazio() {
    setDocs((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        file: null,
        tipo: "",
        tipoPersonalizado: "",
      },
    ]);
  }

  function removeDoc(id: string) {
    setDocs((prev) => prev.filter((d) => d.id !== id));
  }

  function updateDocFile(id: string, file: File | null) {
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, file } : d)));
  }

  function updateDocTipo(id: string, tipo: TipoDocumento) {
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, tipo, tipoPersonalizado: "" } : d)));
  }

  function updateDocPersonalizado(id: string, texto: string) {
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, tipoPersonalizado: texto } : d)));
  }

  async function onSubmit(values: FormValues) {
    if (!usuario) return;

    // Trava dura, alem do schema: sem parceiro e sem "cliente interno" o caso
    // nao grava. Antes caia no else e virava caso sem parceiro (interno).
    if (isInterno && !values.cliente_interno && !values.parceiro_id) {
      const msg = 'Selecione o parceiro indicador ou marque "Cliente interno do escritório"';
      form.setError("parceiro_id", { type: "manual", message: msg });
      toast.error(msg);
      return;
    }

    // Validacao de tamanho dos arquivos antes de qualquer insert.
    // Falha cedo evita criar cliente+caso e travar no upload depois.
    const arquivosParaSubir = docs.map((d) => d.file).filter((f): f is File => f !== null);
    if (arquivosParaSubir.length > 0) {
      const errosTamanho = validateFileSizes(arquivosParaSubir);
      if (errosTamanho.length > 0) {
        // Mostra ate 3 erros pra nao explodir a tela
        errosTamanho.slice(0, 3).forEach((e) => toast.error(e));
        if (errosTamanho.length > 3) {
          toast.error("Mais " + (errosTamanho.length - 3) + " arquivo(s) acima do limite.");
        }
        return;
      }
    }

    // Parceiro autorizando o contato com o cliente: confirma no pop-up antes de criar.
    const souParceiro = usuario.tipo === "parceiro";
    if (souParceiro && values.autoriza_contato_cliente && !contatoConfirmadoRef.current) {
      setConfirmarContatoAberto(true);
      return;
    }
    contatoConfirmadoRef.current = false;

    setSubmitting(true);
    try {
      const cpfDigits = values.cpf.replace(/\D/g, "");
      let parceiroId: string | null;
      if (isInterno) {
        // Se marcou "cliente interno", caso fica sem parceiro
        if (values.cliente_interno) {
          parceiroId = null;
        } else {
          parceiroId = values.parceiro_id || null;
        }
      } else {
        // Parceiro logado vira automaticamente parceiro_id do caso
        parceiroId = usuario.id;
      }

      // 1) Insere cliente SEM senha. A senha do MEU INSS e gravada por
      // RPC criptografada no passo 1b (set_senha_meu_inss).
      const clienteResp = await supabase
        .from("clientes")
        .insert({
          nome: values.nome.trim(),
          cpf: cpfDigits,
          data_nascimento: values.data_nascimento,
          telefone: values.telefone.trim(),
          email: values.email ? values.email.trim() || null : null,
          endereco: values.endereco ? values.endereco.trim() || null : null,
          observacoes: values.observacoes_cliente
            ? values.observacoes_cliente.trim() || null
            : null,
        })
        .select("id")
        .single();

      const clienteErr = clienteResp.error as PostgresError | null;
      const clienteInsert = clienteResp.data as ClienteInsertRow | null;

      if (clienteErr) {
        const clienteErrCode = clienteErr.code;
        if (clienteErrCode === "23505") {
          const existenteResp = await supabase
            .from("clientes")
            .select("id, casos(id)")
            .eq("cpf", cpfDigits)
            .maybeSingle();

          const existente = existenteResp.data as ClienteExistenteRow | null;
          const casosExistente = existente ? existente.casos : null;
          const primeiroCaso =
            casosExistente && casosExistente.length > 0 ? casosExistente[0] : null;
          const casoExistenteId = primeiroCaso ? primeiroCaso.id : null;

          await supabase.from("alertas_duplicidade").insert({
            cpf_tentado: cpfDigits,
            parceiro_solicitante_id: parceiroId,
            caso_existente_id: casoExistenteId,
          });

          toast.success(
            "Cliente já cadastrado. Sua solicitação foi registrada e nossa equipe entrará em contato em breve.",
          );
          setSubmitting(false);
          return;
        }
        throw clienteErr;
      }

      if (!clienteInsert) {
        throw new Error("Falha ao obter ID do cliente recém-criado");
      }
      const clienteId = clienteInsert.id;

      // 2) Insere caso PRIMEIRO. A funcao set_senha_meu_inss valida que o
      // parceiro eh dono de algum caso do cliente - entao precisamos do caso
      // criado antes da chamada RPC.
      const casoResp = await supabase
        .from("casos")
        .insert({
          cliente_id: clienteId,
          parceiro_id: parceiroId,
          tipo_beneficio: values.tipo_beneficio,
          natureza: values.natureza,
          // Fonte da verdade é "tem parceiro?", não "quem criou". Caso COM
          // parceiro só nasce com contato se o PRÓPRIO parceiro autorizou no
          // cadastro; interno criando p/ um parceiro nasce DESLIGADO (a equipe
          // pede a autorização depois, pedir_autorizacao_contato). Cliente
          // nosso (sem parceiro) nasce ligado.
          contato_cliente: parceiroId ? souParceiro && !!values.autoriza_contato_cliente : true,
          fase: "analise",
          status: "em_analise",
          observacoes: values.observacoes_caso ? values.observacoes_caso.trim() || null : null,
        })
        .select("id")
        .single();

      const casoErr = casoResp.error as PostgresError | null;
      const casoInsert = casoResp.data as CasoInsertRow | null;

      if (casoErr) throw casoErr;
      if (!casoInsert) {
        throw new Error("Falha ao obter ID do caso recém-criado");
      }
      const casoId = casoInsert.id;

      // 2a) Tarefa de novo cliente com responsável definido no form.
      // Com parceiro indicador, o trigger caso_novo_parceiro_cria_tarefa já
      // criou a tarefa (desde 2026-09-03 já com dono padrão, a Mara) — aqui
      // sobrescreve com quem a pessoa escolheu na tela. Cliente interno não
      // dispara o trigger, então a tarefa é criada aqui.
      if (isInterno) {
        const tarefaRespId = values.tarefa_responsavel_id || usuario.id;
        try {
          if (parceiroId) {
            // Sem o filtro de responsável nulo: o trigger agora já põe a Mara,
            // e a escolha da tela tem que valer por cima.
            const atribuirResp = await supabase
              .from("tarefas")
              .update({ responsavel_id: tarefaRespId })
              .eq("caso_id", casoId)
              .eq("metadata->>etapa", "analise_inicial_parceiro")
              .eq("status", "a_fazer")
              .select("id");
            if (atribuirResp.error) throw atribuirResp.error;
            // Trigger não rodou (banco desatualizado): cria a tarefa aqui pra
            // o caso não nascer sem próximo passo.
            if (!atribuirResp.data || atribuirResp.data.length === 0) {
              await criarTarefa({
                caso_id: casoId,
                responsavel_id: tarefaRespId,
                tipo: "interna",
                prioridade: 2,
                titulo: "Cliente novo - Analisar",
                descricao: `Caso ${values.nome.trim()} indicado por parceiro. Revisar dados, documentos e definir próximos passos.`,
                due_at: prazoEmDiasNesteHorario(1),
                metadata: { origem_caso_id: casoId, etapa: "analise_inicial_parceiro" },
              });
            }
          } else {
            await criarTarefa({
              caso_id: casoId,
              responsavel_id: tarefaRespId,
              tipo: "interna",
              prioridade: 2,
              titulo: "Cliente novo - Analisar",
              descricao: `Caso ${values.nome.trim()} cadastrado pela equipe. Revisar dados, documentos e definir próximos passos.`,
              due_at: prazoEmDiasNesteHorario(1),
              metadata: { origem_caso_id: casoId, etapa: "analise_inicial_interno" },
            });
          }
        } catch (errTarefa) {
          console.error("Falha ao atribuir a tarefa de novo cliente:", errTarefa);
          toast.warning(
            "Caso criado, mas a tarefa de novo cliente ficou sem responsável. Ajuste na tela de tarefas.",
          );
        }
      }

      // 2b) Grava a senha do MEU INSS criptografada via RPC.
      // Funcao backend cifra com pgcrypto e grava em senha_meu_inss (bytea).
      // Parceiro consegue chamar porque o caso ja existe vinculado a ele.
      const senhaInformada = values.senha_meu_inss ? values.senha_meu_inss.trim() : "";
      if (senhaInformada.length > 0) {
        const setSenhaResp = await supabase.rpc("set_senha_meu_inss", {
          p_cliente_id: clienteId,
          p_senha: senhaInformada,
        });
        if (setSenhaResp.error) {
          // Nao bloqueia o fluxo - registra aviso. Senha pode ser definida
          // depois pela tela de edicao do cliente.
          console.error("Falha ao gravar senha MEU INSS:", setSenhaResp.error);
          toast.warning(
            "Caso cadastrado, mas a senha do MEU INSS não foi salva: " +
              (setSenhaResp.error.message || "erro desconhecido"),
          );
        }
      }

      // 3) Upload de documentos (se houver)
      const docsToUpload = docs.filter((d) => d.file !== null);
      if (docsToUpload.length > 0) {
        setProgressoUpload({ feito: 0, total: docsToUpload.length });
        for (let i = 0; i < docsToUpload.length; i++) {
          const doc = docsToUpload[i];
          setProgressoUpload({ feito: i + 1, total: docsToUpload.length });
          if (!doc.file) continue;
          const fileName = Date.now() + "_" + sanitizeFileName(doc.file.name);
          const storagePath = casoId + "/" + fileName;

          const uploadResp = await supabase.storage
            .from("documentos")
            .upload(storagePath, doc.file, {
              cacheControl: "3600",
              upsert: false,
            });

          if (uploadResp.error) {
            console.error("Falha no upload de", doc.file.name, uploadResp.error);
            toast.error("Falha ao enviar " + doc.file.name + ": " + uploadResp.error.message);
            continue;
          }

          const docInsertResp = await supabase.from("documentos").insert({
            caso_id: casoId,
            // Sem escolha, entra como "outro": a coluna é NOT NULL e quem dá
            // o tipo de verdade é a leitura da IA, na conferência.
            tipo: doc.tipo || "outro",
            tipo_personalizado: doc.tipo === "outro" ? doc.tipoPersonalizado.trim() || null : null,
            nome_arquivo: doc.file.name,
            storage_path: storagePath,
            tamanho_bytes: doc.file.size,
            uploaded_by: usuario.id,
            // Documentos cadastrados durante criacao do caso sao visiveis ao
            // parceiro por default - sao a documentacao base que ele forneceu
            // ou conhece. Interno pode marcar individualmente como privado
            // depois pela aba Documentos se algum for sensivel.
            visivel_parceiro: true,
            // Se veio do Drive, guarda file_id pra dedupe em sync futuro
            gdrive_file_id: doc.gdriveFileId ?? null,
            pasta_relativa: doc.pastaRelativa || null,
          });

          if (docInsertResp.error) {
            console.error("Falha ao registrar documento", docInsertResp.error);
            toast.error("Falha ao registrar " + doc.file.name + ": " + docInsertResp.error.message);
          }
        }
      }

      // 3b) A pasta que veio por LINK (#434). Link torto não derruba o caso:
      // avisa e segue — dá para colar de novo na aba Documentos.
      const urlPasta = linkPasta.trim() ? normalizarLinkPasta(linkPasta) : null;
      if (linkPasta.trim() && !urlPasta) {
        toast.warning(
          "Caso criado, mas o link da pasta não parecia um endereço. Cole de novo na aba Documentos.",
        );
      } else if (urlPasta) {
        const { error: errPasta } = await supabase.from("caso_pastas_externas").insert({
          caso_id: casoId,
          url: urlPasta,
          criado_por: usuario.id,
        });
        if (errPasta) {
          console.error("Falha ao salvar o link da pasta:", errPasta);
          toast.warning(
            "Caso criado, mas o link da pasta não foi salvo. Cole de novo na aba Documentos.",
          );
        }
      }

      // Se quem cadastrou foi o PARCEIRO, avisa o sino da equipe (interno):
      // caso novo pronto para analise (com a contagem de documentos anexados).
      if (!isInterno) {
        const qtdDocs = docsToUpload.length;
        notificarEquipe({
          tipo: "caso",
          titulo: `Novo caso para análise: ${values.nome.trim()}`,
          descricao:
            `${values.tipo_beneficio}` +
            (qtdDocs > 0
              ? ` · ${qtdDocs} documento(s)`
              : urlPasta
                ? " · documentos em pasta por link"
                : " · sem documentos") +
            ` · por ${usuario.nome || "parceiro"}`,
          caso_id: casoId,
        });
      }

      // 4) Import automatico do Tramitacao Inteligente.
      // Se o cliente foi localizado no TI (via "Buscar no TI"), ja puxa
      // processos e andamentos junto com a criacao do caso — assim a usuaria
      // nao precisa rodar o sync manualmente depois.
      // 4.b) Import do Legalmail, quando o cliente veio de la. Reaproveita a
      // sync-legalmail-caso, que ja cria o processo judicial e importa as
      // movimentacoes — a mesma usada na tela do caso.
      if (processosLegalmail.length > 0) {
        const toastLM = toast.loading("Importando processos do Legalmail...");
        try {
          const lmResp = await supabase.functions.invoke("sync-legalmail-caso", {
            body: {
              caso_id: casoId,
              usuario_id: usuario.id,
              idprocessos: processosLegalmail,
            },
          });
          if (lmResp.error) throw lmResp.error;
          const s = (lmResp.data || {}) as {
            processos_criados?: number;
            movimentacoes_importadas?: number;
            erros?: Array<{ motivo: string }>;
          };
          toast.success(
            `Legalmail: ${s.processos_criados ?? 0} processo(s) e ` +
              `${s.movimentacoes_importadas ?? 0} movimentação(ões).`,
            { id: toastLM },
          );
          if (s.erros?.length) {
            toast.warning(`${s.erros.length} processo(s) não vieram: ${s.erros[0].motivo}`);
          }
        } catch (errLM) {
          console.error("Falha na importação do Legalmail:", errLM);
          toast.warning(
            "Caso criado, mas a importação do Legalmail falhou: " +
              (await mensagemDeErroEdge(errLM, "erro desconhecido")) +
              ". Dá pra sincronizar depois pela tela do caso.",
            { id: toastLM },
          );
        }
      }

      if (achadoNoTI) {
        const toastSync = toast.loading(
          "Importando processos e andamentos do Tramitação Inteligente...",
        );
        try {
          const syncResp = await supabase.functions.invoke("sync-ti-cliente", {
            body: { cpf: cpfDigits, caso_id: casoId, usuario_id: usuario.id },
          });
          if (syncResp.error) throw syncResp.error;
          const s = (syncResp.data || {}) as {
            achou_no_ti?: boolean;
            notas_importadas?: number;
            notas_ja_existentes?: number;
          };
          const n = s.notas_importadas ?? 0;
          if (s.achou_no_ti) {
            toast.success(
              n > 0
                ? `Importação concluída: ${n} andamento${n === 1 ? "" : "s"} do TI.`
                : "Cliente sincronizado com o TI (nenhum andamento novo).",
              { id: toastSync },
            );
          } else {
            toast.message("Cliente não encontrado no TI na importação.", {
              id: toastSync,
            });
          }
        } catch (errSync) {
          console.error("Falha na importação automática do TI:", errSync);
          const e = errSync as { message?: string };
          toast.warning(
            "Caso criado, mas a importação automática do TI falhou" +
              (e.message ? ": " + e.message : "") +
              ". Você pode sincronizar manualmente no caso.",
            { id: toastSync },
          );
        }
      }

      toast.success("Caso cadastrado com sucesso!");
      navigate({ to: "/casos/$id", params: { id: casoId } });
    } catch (err) {
      console.error(err);
      const errAsObj = err as PostgresError;
      const msg = (errAsObj && errAsObj.message) || "Erro ao cadastrar caso. Tente novamente.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
      setProgressoUpload(null);
    }
  }

  // O tipo NÃO é obrigatório aqui (Naira, 20/10). Quem indica o caso mandava
  // tudo como "Outro" porque classificar 20 arquivos é trabalho de quem recebe,
  // não de quem envia — e agora a IA lê a pasta e identifica. Quem souber o que
  // é, diz; o resto entra como "Outro" e a conferência resolve.
  // Esta decisão vale só para a criação do caso: o "Adicionar documento" do
  // caso já existente continua como está.

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Novo caso</h1>
          <p className="text-sm text-muted-foreground">
            Cadastre o cliente e abra o caso previdenciário.
          </p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/casos">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Voltar
          </Link>
        </Button>
      </div>

      <ClientOnly
        fallback={
          <div className="flex h-96 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        }
      >
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Leitura de documento: so interno. Documento de identidade nao
                passa por parceiro. */}
            {isInterno && <PreencherComDocumentos onPreenchido={preencherComDocumentos} />}

            {/* Secao 1: Dados do cliente */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dados do cliente</CardTitle>
                <CardDescription>Informações pessoais do segurado.</CardDescription>
                {/* Buscar por NOME nas fontes externas e preencher o formulario.
                    So interno: TI e Legalmail sao ferramentas do escritorio, o
                    parceiro nao tem acesso. */}
                {isInterno && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <span className="text-xs text-muted-foreground">
                      Já é cliente do TI ou tem processo no Legalmail? Busque pelo nome:
                    </span>
                    <BuscarNoTiDialog onEscolher={preencherComTi} />
                    <BuscarNoLegalmailDialog onEscolher={preencherComLegalmail} />
                  </div>
                )}
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="nome"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Nome completo *</FormLabel>
                      {/* caixa alta: quem grava é o banco (trg_clientes_nome_caixa_alta); aqui só mostra igual */}
                      <FormControl>
                        <Input placeholder="NOME DO CLIENTE" className="uppercase" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="cpf"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>CPF *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="000.000.000-00"
                          inputMode="numeric"
                          value={field.value}
                          onChange={(e) => field.onChange(maskCPF(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="data_nascimento"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Data de nascimento *</FormLabel>
                      <FormControl>
                        <Input type="date" {...field} />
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
                        <TelefoneComPais value={field.value} onChange={field.onChange} onBlur={field.onBlur} />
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
                      <FormLabel>E-mail</FormLabel>
                      <FormControl>
                        <Input type="email" placeholder="email@exemplo.com" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="endereco"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Endereço</FormLabel>
                      <FormControl>
                        <Input placeholder="Rua, número, bairro, cidade - UF" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="senha_meu_inss"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Senha MEU INSS</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPwd ? "text" : "password"}
                            placeholder="Senha do portal MEU INSS"
                            autoComplete="off"
                            {...field}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPwd((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            aria-label={showPwd ? "Ocultar senha" : "Mostrar senha"}
                          >
                            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </FormControl>
                      <p className="text-xs text-muted-foreground">
                        Aviso temporário: armazenada em texto puro durante a fase de testes. Será
                        criptografada antes do uso em produção.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="observacoes_cliente"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Observações sobre o cliente</FormLabel>
                      <FormControl>
                        <Textarea rows={3} placeholder="Notas opcionais..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Secao 2: Dados do caso */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dados do caso</CardTitle>
                <CardDescription>Tipo de benefício e responsáveis.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="tipo_beneficio"
                  render={({ field }) => (
                    <FormItem className={isInterno ? "" : "sm:col-span-2"}>
                      <FormLabel>Tipo de benefício *</FormLabel>
                      <FormControl>
                        <Selecao
    value={field.value}
    onChange={field.onChange}
    opcoes={[
      ...tiposBeneficio.map((t) => ({ value: t, label: t })),
    ]}
    placeholder="Selecione"
  />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="natureza"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Natureza (setor) *</FormLabel>
                      <FormControl>
                        <Selecao
                          value={field.value}
                          onChange={field.onChange}
                          opcoes={[
                            { value: "previdenciario", label: "Previdenciário" },
                            { value: "civel", label: "Cível" },
                          ]}
                          placeholder="Selecione"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {isInterno && (
                  <FormField
                    control={form.control}
                    name="cliente_interno"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2 flex flex-row items-center gap-2 space-y-0 rounded-md border p-3 bg-muted/30">
                        <FormControl>
                          <input
                            type="checkbox"
                            checked={field.value === true}
                            onChange={(e) => {
                              field.onChange(e.target.checked);
                              if (e.target.checked) {
                                form.setValue("parceiro_id", "");
                                form.clearErrors("parceiro_id");
                              }
                            }}
                            className="h-4 w-4"
                          />
                        </FormControl>
                        <div className="space-y-0.5 leading-none">
                          <FormLabel className="text-sm cursor-pointer">
                            Cliente interno do escritório (sem parceiro indicador)
                          </FormLabel>
                          <p className="text-xs text-muted-foreground">
                            Marque se o cliente veio direto ao escritório, sem indicação de parceiro
                            captador.
                          </p>
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                {!isInterno && (
                  <FormField
                    control={form.control}
                    name="autoriza_contato_cliente"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2 flex flex-row items-start gap-2 space-y-0 rounded-md border p-3 bg-muted/30">
                        <FormControl>
                          <input
                            type="checkbox"
                            checked={field.value === true}
                            onChange={(e) => field.onChange(e.target.checked)}
                            className="h-4 w-4 mt-0.5"
                          />
                        </FormControl>
                        <div className="space-y-0.5 leading-none">
                          <FormLabel className="text-sm cursor-pointer">
                            Autorizo {marcaEscritorio} a entrar em contato com meu cliente
                          </FormLabel>
                          <p className="text-xs text-muted-foreground">
                            Libera o acompanhamento pelo portal e os avisos ao cliente (perícias,
                            pedidos de documento). Sem isso, o escritório não entra em contato com ele.
                          </p>
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                {isInterno && !clienteInternoWatch && (
                  <FormField
                    control={form.control}
                    name="parceiro_id"
                    render={({ field }) => (
                      <FormItem>
                        <div className="flex items-center justify-between gap-2">
                          <FormLabel>Parceiro indicador *</FormLabel>
                          <NovoParceiroDialog
                            onCriado={(p) => {
                              setParceiros((prev) => {
                                const semDup = prev.filter((x) => x.id !== p.id);
                                return [...semDup, p].sort((a, b) =>
                                  (a.nome || "").localeCompare(b.nome || ""),
                                );
                              });
                              form.setValue("parceiro_id", p.id, {
                                shouldValidate: true,
                              });
                            }}
                          />
                        </div>
                        <FormControl>
                          <Selecao
    value={field.value}
    onChange={field.onChange}
    opcoes={parceiros.map((p) => ({ value: p.id, label: p.nome || p.email || p.id }))}
    placeholder="Selecione o parceiro"
    vazio="Nenhum parceiro cadastrado"
  />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {isInterno && (
                  <FormField
                    control={form.control}
                    name="tarefa_responsavel_id"
                    render={({ field }) => (
                      <FormItem className={clienteInternoWatch ? "sm:col-span-2" : ""}>
                        <FormLabel>Quem recebe a tarefa de novo cliente</FormLabel>
                        <FormControl>
                          <Selecao
    value={field.value}
    onChange={field.onChange}
    opcoes={[
      ...internos.map((u) => ({ value: u.id, label: u.nome || u.email || u.id })),
    ]}
    placeholder="Selecione o responsável"
  />
                        </FormControl>
                        <p className="text-xs text-muted-foreground">
                          A tarefa "Cliente novo - Analisar" já sai atribuída a essa pessoa.
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="observacoes_caso"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Observações iniciais sobre o caso</FormLabel>
                      <FormControl>
                        <Textarea
                          rows={4}
                          placeholder="Contexto, urgência, documentos já recebidos..."
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Secao 3: Documentos */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Documentos</CardTitle>
                <CardDescription>
                  Anexe documentos que já tem em mãos. Pode adicionar mais depois no caso. Tamanho
                  máximo: {MAX_FILE_SIZE_MB} MB por arquivo.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs">Adicionar arquivos</Label>
                  <Input
                    type="file"
                    multiple
                    accept="application/pdf,image/jpeg,image/png,image/jpg,.doc,.docx,.xls,.xlsx"
                    onChange={(e) => {
                      addDocsFromFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
                {/* #434: quem tem tudo numa pasta do OneDrive cola o link aqui
                    em vez de anexar. O link fica no topo da aba Documentos. */}
                <div>
                  <Label className="text-xs">
                    Ou o link da pasta (OneDrive, Google Drive, Dropbox…)
                  </Label>
                  <Input
                    value={linkPasta}
                    onChange={(e) => setLinkPasta(e.target.value)}
                    placeholder="https://1drv.ms/f/…"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    A equipe baixa de lá e organiza aqui. O link fica guardado no caso.
                  </p>
                </div>
                {/* Importar do Google Drive - so aparece pra interno e se
                    as env vars estiverem configuradas. Util pra migrar
                    documentos de clientes que ja tem pasta no Drive. */}
                {isInterno && isGoogleDriveConfigured() && (
                  <div>
                    <Button type="button" variant="outline" size="sm" onClick={handleClickDrive}>
                      <FileDown className="h-4 w-4 mr-2" />
                      Importar do Google Drive
                    </Button>
                  </div>
                )}
                {docs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum documento adicionado.</p>
                ) : (
                  <div className="space-y-3">
                    {docs.map((d) => (
                      <div key={d.id} className="border rounded-md p-3 bg-muted/30 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            {d.file ? (
                              <p className="text-sm font-medium truncate flex items-center gap-1">
                                <FileText className="h-3.5 w-3.5 shrink-0" />
                                {d.file.name}
                                <span className="text-xs text-muted-foreground ml-1">
                                  ({(d.file.size / 1024).toFixed(0)} KB)
                                </span>
                              </p>
                            ) : (
                              <Input
                                type="file"
                                accept="application/pdf,image/jpeg,image/png,image/jpg,.doc,.docx,.xls,.xlsx"
                                onChange={(e) => {
                                  const files = e.target.files;
                                  const file = files && files.length > 0 ? files[0] : null;
                                  updateDocFile(d.id, file);
                                }}
                              />
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeDoc(d.id)}
                            aria-label="Remover documento"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                        <div>
                          <Label className="text-xs">Tipo (opcional)</Label>
                          <Selecao
                            opcoes={TIPOS_DOCUMENTO_OPTIONS}
                            value={d.tipo}
                            onChange={(v) => updateDocTipo(d.id, v)}
                            placeholder="Se souber o que é; senão a equipe identifica"
                          />
                        </div>
                        {d.tipo === "outro" && (
                          <div>
                            <Label className="text-xs">Nome do documento (opcional)</Label>
                            <Input
                              placeholder="Ex.: Cartão do INSS, Decisão do MS..."
                              value={d.tipoPersonalizado}
                              onChange={(e) => updateDocPersonalizado(d.id, e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <Button type="button" variant="outline" size="sm" onClick={addDocVazio}>
                  <Plus className="h-4 w-4 mr-2" />
                  Adicionar linha em branco
                </Button>
              </CardContent>
            </Card>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/casos" })}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submitting}
              >
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {progressoUpload
                  ? `Enviando ${progressoUpload.feito} de ${progressoUpload.total}…`
                  : "Cadastrar caso"}
              </Button>
            </div>
          </form>
        </Form>

        {/* Pop-up: o parceiro confirma a autorização de contato ao salvar. */}
        <Dialog open={confirmarContatoAberto} onOpenChange={setConfirmarContatoAberto}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirmar contato com o cliente</DialogTitle>
              <DialogDescription>
                Você está autorizando {marcaEscritorio} a entrar em contato com o seu cliente
                — portal, avisos de perícia e pedidos de documento. Você está certo disso?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmarContatoAberto(false)} disabled={submitting}>
                Não
              </Button>
              <Button
                onClick={() => {
                  setConfirmarContatoAberto(false);
                  contatoConfirmadoRef.current = true;
                  void form.handleSubmit(onSubmit)();
                }}
                disabled={submitting}
              >
                Sim, autorizo
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dialog do Google Drive Picker */}
        {isInterno && (
          <DrivePickerDialog
            arquivosSelecionados={drivePicked?.files ?? null}
            accessToken={drivePicked?.accessToken ?? ""}
            onFechar={() => setDrivePicked(null)}
            tiposDocumento={TIPOS_DOCUMENTO_OPTIONS}
            onConfirmar={addDocsFromDrive}
          />
        )}
      </ClientOnly>
    </div>
  );
}
