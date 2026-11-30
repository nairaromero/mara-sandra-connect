// Caixa de justificativa — o mesmo gesto da exclusão de tarefa ("excluir com
// motivo"), para os outros lugares onde o sistema deixa fazer, mas exige que a
// pessoa diga por quê (Naira, 30/11/2026):
//  - registrar comparecimento ou resultado de uma perícia que ainda NÃO
//    aconteceu (pergunta primeiro "tem certeza?", depois pede a justificativa);
//  - excluir perícia ou audiência da agenda.
//
// `pergunta` liga a etapa de confirmação: Não fecha, Sim leva à justificativa.
// Sem `pergunta`, abre direto na justificativa. O texto é obrigatório.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  aberto: boolean;
  titulo: string;
  /** Etapa "tem certeza?". Se vier, a justificativa só aparece depois do Sim. */
  pergunta?: string;
  /** O que a pessoa está justificando (rótulo do campo). */
  rotulo: string;
  /** Onde a justificativa vai ficar registrada. */
  ajuda?: string;
  placeholder?: string;
  rotuloConfirmar: string;
  destrutivo?: boolean;
  confirmando?: boolean;
  onConfirmar: (justificativa: string) => void;
  onFechar: () => void;
}

export function JustificarDialog({
  aberto,
  titulo,
  pergunta,
  rotulo,
  ajuda,
  placeholder,
  rotuloConfirmar,
  destrutivo = false,
  confirmando = false,
  onConfirmar,
  onFechar,
}: Props) {
  const [etapa, setEtapa] = useState<"pergunta" | "justificar">(pergunta ? "pergunta" : "justificar");
  const [texto, setTexto] = useState("");
  const [faltou, setFaltou] = useState(false);

  // Cada abertura começa do zero.
  useEffect(() => {
    if (!aberto) return;
    setEtapa(pergunta ? "pergunta" : "justificar");
    setTexto("");
    setFaltou(false);
  }, [aberto, pergunta]);

  function confirmar() {
    const t = texto.trim();
    if (!t) {
      setFaltou(true);
      return;
    }
    onConfirmar(t);
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && !confirmando && onFechar()}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {etapa === "pergunta" && pergunta && <DialogDescription>{pergunta}</DialogDescription>}
        </DialogHeader>

        {etapa === "justificar" && (
          <div className="space-y-2">
            <Label htmlFor="justificativa" className="text-xs">
              {rotulo} (obrigatório)
            </Label>
            <Textarea
              id="justificativa"
              rows={3}
              autoFocus
              placeholder={placeholder}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                if (faltou && e.target.value.trim()) setFaltou(false);
              }}
            />
            {ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}
            {faltou && <p className="text-xs text-destructive">Escreva antes de continuar.</p>}
          </div>
        )}

        <DialogFooter>
          {etapa === "pergunta" ? (
            <>
              <Button variant="ghost" onClick={onFechar}>
                Não
              </Button>
              <Button onClick={() => setEtapa("justificar")}>Sim, registrar</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={onFechar} disabled={confirmando}>
                Cancelar
              </Button>
              <Button
                variant={destrutivo ? "destructive" : "default"}
                onClick={confirmar}
                disabled={confirmando}
              >
                {confirmando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {rotuloConfirmar}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
