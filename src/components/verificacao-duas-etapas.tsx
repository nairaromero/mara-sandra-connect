// Cadastro e confirmacao do segundo fator (TOTP).
//   modo="cadastrar": gera o fator (QR + segredo para digitar no app
//     autenticador) e confirma o primeiro codigo -> onPronto.
//   modo="confirmar": pede o codigo do fator ja cadastrado (login, QG,
//     desativar) -> sessao vira AAL2 -> onPronto.

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, PlayCircle, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { confirmarCodigo, limparFatoresPendentes } from "@/lib/mfa";
import { nomeDeFator } from "@/lib/mfa-nome";
import { APPS_AUTENTICADOR, PASSOS_2FA, VIDEO_2FA } from "@/lib/mfa/ajuda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Cadastro {
  fatorId: string;
  qr: string;
  segredo: string;
}

export function VerificacaoDuasEtapas(props: {
  modo: "cadastrar" | "confirmar";
  fatorId?: string | null;
  onPronto: () => void;
  onCancelar?: () => void;
  rotuloConfirmar?: string;
  /** Cadastro guiado: passo a passo, apps recomendados e o vídeo (quando houver). */
  guia?: boolean;
}) {
  const { modo, fatorId, onPronto, onCancelar, rotuloConfirmar, guia } = props;
  const [cadastro, setCadastro] = useState<Cadastro | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mostrarVideo, setMostrarVideo] = useState(false);
  // bump de "Tentar de novo" quando o enroll falha — re-roda o efeito abaixo
  const [tentativa, setTentativa] = useState(0);

  // Um enroll por tentativa, mesmo com o StrictMode rodando o efeito duas vezes:
  // o ref bloqueia o segundo disparo enquanto o primeiro não terminou. O nome do
  // fator é único (nomeDeFator) — antes era o ISO truncado no minuto, que colidia
  // em "friendly name já existe" quando dois enroll caíam no mesmo minuto e a tela
  // travava sem QR. O ref é liberado no finally para o botão "Tentar de novo"
  // poder recomeçar. (o StrictMode simula desmontar/montar mantendo o mesmo
  // componente — por isso o resultado é aplicado sem checar "vivo"; setState
  // depois de desmontar de verdade é inofensivo no React 18.)
  const enrolando = useRef(false);
  useEffect(() => {
    if (modo !== "cadastrar" || enrolando.current) return;
    enrolando.current = true;
    setErro(null);
    setCadastro(null);
    (async () => {
      try {
        await limparFatoresPendentes();
        const { data, error } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: nomeDeFator(),
        });
        if (error) throw error;
        setCadastro({ fatorId: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
      } catch (e) {
        setErro((e as Error).message);
      } finally {
        enrolando.current = false;
      }
    })();
  }, [modo, tentativa]);

  async function confirmar() {
    const c = codigo.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(c)) {
      setErro("Digite os 6 dígitos do aplicativo.");
      return;
    }
    setOcupado(true);
    setErro(null);
    try {
      if (modo === "cadastrar") {
        if (!cadastro) throw new Error("cadastro ainda não carregou");
        const ch = await supabase.auth.mfa.challenge({ factorId: cadastro.fatorId });
        if (ch.error) throw ch.error;
        const ok = await supabase.auth.mfa.verify({ factorId: cadastro.fatorId, challengeId: ch.data.id, code: c });
        if (ok.error) throw ok.error;
      } else {
        if (!fatorId) throw new Error("fator não encontrado");
        await confirmarCodigo(fatorId, c);
      }
      onPronto();
    } catch (e) {
      setErro(/invalid|inválid|expired/i.test((e as Error).message) ? "Código inválido ou expirado. Confira a hora do aparelho e tente de novo." : (e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-4" data-duas-etapas={modo}>
      {modo === "cadastrar" && (
        <div className="space-y-3">
          {guia ? (
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                {PASSOS_2FA.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
              <div className="space-y-1">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Apps recomendados
                </div>
                <ul className="space-y-1 text-sm">
                  {APPS_AUTENTICADOR.map((a) => (
                    <li key={a.nome} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium">{a.nome}</span>
                      {a.nota && <span className="text-xs text-muted-foreground">({a.nota})</span>}
                      {a.android && (
                        <a href={a.android} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-primary underline">
                          Android <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {a.ios && (
                        <a href={a.ios} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-primary underline">
                          iPhone <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {VIDEO_2FA.disponivel && VIDEO_2FA.url && (
                <div className="space-y-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setMostrarVideo((v) => !v)}>
                    <PlayCircle className="mr-2 h-4 w-4" />
                    {mostrarVideo
                      ? "Esconder o vídeo"
                      : `Assistir vídeo${VIDEO_2FA.duracaoLabel ? ` (${VIDEO_2FA.duracaoLabel})` : ""}`}
                  </Button>
                  {mostrarVideo && <video src={VIDEO_2FA.url} controls className="w-full max-w-md rounded border" />}
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Abra o aplicativo autenticador (Google Authenticator, Authy, 1Password, Microsoft Authenticator…), leia o
              QR ou digite a chave, e informe o código de 6 dígitos que ele mostrar.
            </p>
          )}
          {cadastro ? (
            <div className="flex flex-wrap items-start gap-4">
              <img src={cadastro.qr} alt="QR do autenticador" className="h-40 w-40 rounded border bg-white p-1" />
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Chave (se não der para ler o QR)</div>
                <code className="block break-all rounded bg-muted px-2 py-1 font-mono text-xs" data-mfa-secret>
                  {cadastro.segredo}
                </code>
              </div>
            </div>
          ) : erro ? (
            <Button type="button" variant="outline" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </Button>
          ) : (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Gerando o QR…
            </div>
          )}
          {guia && (
            <p className="text-xs text-muted-foreground">
              Perdeu o aparelho? Um administrador do escritório redefine sua verificação.
            </p>
          )}
        </div>
      )}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="mfa-codigo">Código de 6 dígitos</Label>
          <Input
            id="mfa-codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={7}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            className="max-w-[12rem] text-center font-mono text-lg tracking-[0.3em]"
            autoFocus
          />
        </div>
        {erro && (
          <p className="text-sm text-red-700" role="alert">
            {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ocupado || (modo === "cadastrar" && !cadastro)}>
            {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
            {rotuloConfirmar ?? (modo === "cadastrar" ? "Ativar verificação" : "Confirmar")}
          </Button>
          {onCancelar && (
            <Button type="button" variant="ghost" onClick={onCancelar} disabled={ocupado}>
              Cancelar
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
