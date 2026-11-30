// O campo de anexar o comprovante do agendamento — o MESMO nos formulários de
// tarefa e de agenda.
//
// Antes era um <input type="file"> solto nos dois: depois de escolher um
// arquivo não havia como tirar (Naira, 30/11/2026 — subiu o arquivo errado e
// ele ia para os Documentos do caso ao salvar), e arquivo recusado continuava
// com o nome aparecendo no campo, como se estivesse anexado.
//
// Com arquivo aceito, mostra o nome e o botão de remover. Sem arquivo, mostra
// o seletor; `versao` muda a cada arquivo que NÃO ficou (recusado, ilegível,
// removido), o que zera o seletor nativo.

import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Props {
  id: string;
  /** O comprovante aceito, que sobe para os Documentos do caso ao salvar. */
  arquivo: File | null;
  lendo: boolean;
  versao: number;
  onEscolher: (arquivo: File) => void;
  onRemover: () => void;
}

export function CampoComprovante({ id, arquivo, lendo, versao, onEscolher, onRemover }: Props) {
  if (arquivo) {
    return (
      <div
        className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm"
        data-comprovante-anexado
      >
        <span className="min-w-0 flex-1 truncate">{arquivo.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {(arquivo.size / 1024).toFixed(0)} KB
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 gap-1 px-2"
          disabled={lendo}
          onClick={onRemover}
          aria-label={`Remover ${arquivo.name}`}
        >
          <X className="h-3.5 w-3.5" />
          Remover
        </Button>
      </div>
    );
  }
  return (
    <Input
      key={versao}
      id={id}
      type="file"
      accept="application/pdf,image/*"
      disabled={lendo}
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onEscolher(f);
      }}
    />
  );
}
