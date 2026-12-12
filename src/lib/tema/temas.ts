// Temas do ESCRITÓRIO (fonte única). O escritório escolhe um preset na aba
// Escritório; o <TemaEscritorio> aplica no app logado. NÃO vale no login/QG/rodapé
// (lá é a marca do produto AMPAVIA).
//
// Escopo (decisão da Naira, ampliado): o tema recolore quase toda a interface do
// app logado — primary/realce, sidebar, cabeçalho, abas, superfícies de apoio,
// bordas e o FUNDO (levemente tingido). Os CARDS continuam brancos (contraste) e
// as cores de status perigo/sucesso ficam reconhecíveis (o "aviso" acompanha o
// dourado do tema). "padrao" = nenhum override (herda a paleta do produto).
//
// Cada tema define só a cor primária (clara/escura) e o dourado; o resto é
// DERIVADO por mistura: tons de fundo = primária misturada com o fundo; tons de
// texto = primária misturada com a tinta (preto no claro, branco no escuro) — o
// que garante contraste. A régua e2e/unit/tema-escritorio-contraste.test.ts
// confere AA (>= 4.5) em todos os pares.

export type TemaEscritorioId = "padrao" | "ambar" | "marinho" | "bordo";
type Modo = "light" | "dark";
type Tokens = Record<string, string>;

// --- cor: parsing, mistura, contraste --------------------------------------

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Mistura sRGB: `pA` de `a` + o resto de `b`. */
function mistura(a: string, b: string, pA: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const q = 1 - pA;
  return toHex(ar * pA + br * q, ag * pA + bg * q, ab * pA + bb * q);
}

function canal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Luminância relativa (WCAG) de um hex #RRGGBB. */
export function luminancia(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Razão de contraste WCAG entre dois hex (1 a 21). */
export function contraste(a: string, b: string): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Texto legível (claro ou escuro) sobre um fundo hex. Preto/branco puros
 * garantem contraste >= 4.58 para qualquer cor (o pior caso cai em L≈0.18). */
export function corDoTextoSobre(hex: string): string {
  return contraste(hex, "#FFFFFF") >= contraste(hex, "#000000") ? "#FFFFFF" : "#000000";
}

/**
 * Ajuste fino do realce: a "cor de destaque" livre do escritório sobrepõe o
 * dourado/foco do preset. Vazia/inválida → nada.
 */
export function estiloDaCor(cor: string | null | undefined): Record<string, string> {
  if (!cor || !HEX_RE.test(cor)) return {};
  const c = cor.toLowerCase();
  return {
    "--gold": c,
    "--gold-foreground": corDoTextoSobre(c),
    "--ring": c,
    "--sidebar-ring": c,
  };
}

// --- geração dos tokens -----------------------------------------------------

const FUNDO: Record<Modo, string> = { light: "#FFFFFF", dark: "#0E1215" };
const TINTA: Record<Modo, string> = { light: "#0B0E10", dark: "#F2F5F6" };
const CINZA: Record<Modo, string> = { light: "#6F7781", dark: "#9AA6AE" }; // base do texto "muted"
const DOURADO: Record<Modo, string> = { light: "#C9A24C", dark: "#D4B987" };

/** Deriva todos os tokens do tema a partir da cor primária e do dourado. */
function gerarTokens(primary: string, primaryFg: string, modo: Modo): Tokens {
  const base = FUNDO[modo];
  const ink = TINTA[modo];
  const accent = DOURADO[modo];
  const claro = (p: number) => mistura(primary, base, p); // tom de superfície (mistura com o fundo)
  const texto = (p: number) => mistura(primary, ink, p); // tom de texto (mistura com a tinta)
  return {
    "--primary": primary,
    "--primary-foreground": primaryFg,
    "--ring": accent,
    "--gold": accent,
    "--gold-foreground": corDoTextoSobre(accent),
    "--gold-soft": mistura(accent, base, modo === "light" ? 0.22 : 0.3),
    // "aviso" acompanha o dourado do tema; perigo/sucesso ficam reconhecíveis (não tocados).
    "--warning": accent,
    "--warning-foreground": corDoTextoSobre(accent),
    "--background": claro(0.05),
    "--foreground": texto(0.18),
    "--secondary": claro(0.12),
    "--secondary-foreground": texto(0.26),
    "--muted": claro(0.1),
    "--muted-foreground": mistura(primary, CINZA[modo], modo === "light" ? 0.68 : 0.5),
    "--accent": claro(0.15),
    "--accent-foreground": texto(0.26),
    "--border": claro(0.17),
    "--input": claro(0.17),
    "--sidebar": claro(0.08),
    "--sidebar-primary": primary,
    "--sidebar-primary-foreground": primaryFg,
    "--sidebar-accent": claro(0.16),
    "--sidebar-accent-foreground": texto(0.26),
    "--sidebar-border": claro(0.19),
    "--sidebar-ring": accent,
  };
}

// --- presets ----------------------------------------------------------------

interface Spec {
  id: TemaEscritorioId;
  nome: string;
  swatch: { primary: string; accent: string };
  luz?: { primary: string; fg: string };
  esc?: { primary: string; fg: string };
}

export const TEMAS: Spec[] = [
  { id: "padrao", nome: "Petróleo (padrão)", swatch: { primary: "#123B40", accent: "#C7AA72" } },
  {
    id: "ambar",
    nome: "Âmbar dourado",
    swatch: { primary: "#6E5518", accent: "#C9A24C" },
    luz: { primary: "#6E5518", fg: "#FFFFFF" },
    esc: { primary: "#D9B978", fg: "#2A2008" },
  },
  {
    id: "marinho",
    nome: "Azul-marinho",
    swatch: { primary: "#1B2A4A", accent: "#C9A24C" },
    luz: { primary: "#1B2A4A", fg: "#FFFFFF" },
    esc: { primary: "#6E8BC4", fg: "#0A1222" },
  },
  {
    id: "bordo",
    nome: "Bordô vinho",
    swatch: { primary: "#5B1F2A", accent: "#C9A24C" },
    luz: { primary: "#5B1F2A", fg: "#FFFFFF" },
    esc: { primary: "#C98591", fg: "#220A0E" },
  },
];

export const IDS_TEMA = TEMAS.map((t) => t.id);

export function ehTemaValido(id: string | null | undefined): id is TemaEscritorioId {
  return !!id && (IDS_TEMA as string[]).includes(id);
}

/** Tokens de um tema num modo (null = "padrao" / id inválido → herda a base). */
export function tokensDoTema(id: string, modo: Modo): Tokens | null {
  const t = TEMAS.find((x) => x.id === id);
  if (!t) return null;
  const spec = modo === "light" ? t.luz : t.esc;
  if (!spec) return null;
  return gerarTokens(spec.primary, spec.fg, modo);
}

function regras(sel: string, tokens: Tokens): string {
  return `${sel}{${Object.entries(tokens).map(([k, v]) => `${k}:${v}`).join(";")}}`;
}

/** CSS estático de todos os presets (claro + escuro). "padrao" não gera regra. */
export function cssDosTemas(): string {
  const out: string[] = [];
  for (const t of TEMAS) {
    const luz = tokensDoTema(t.id, "light");
    const esc = tokensDoTema(t.id, "dark");
    if (luz) out.push(regras(`[data-tema="${t.id}"]`, luz));
    if (esc) out.push(regras(`.dark [data-tema="${t.id}"]`, esc));
  }
  return out.join("\n");
}
