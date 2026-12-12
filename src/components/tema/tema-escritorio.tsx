// Aplica o tema do ESCRITÓRIO ativo no app logado: injeta o CSS dos presets
// (estático) e marca o container com data-tema + a cor de destaque (ajuste fino).
// Só envolve o conteúdo de _authenticated — login, QG e rodapé seguem AMPAVIA.
// display:contents: as CSS vars herdam sem o wrapper criar uma caixa (não mexe
// no layout). Fonte dos tokens: src/lib/tema/temas.ts.

import { type CSSProperties, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { cssDosTemas, estiloDaCor, ehTemaValido } from "@/lib/tema/temas";

const CSS = cssDosTemas();

export function TemaEscritorio({ children }: { children: ReactNode }) {
  const { escritorio } = useAuth();
  const marca = escritorio?.marca;
  const tema = ehTemaValido(marca?.tema) ? marca!.tema : "padrao";
  const estilo = { display: "contents", ...estiloDaCor(marca?.cor) } as CSSProperties;
  return (
    <>
      <style>{CSS}</style>
      <div data-tema={tema} style={estilo}>
        {children}
      </div>
    </>
  );
}
