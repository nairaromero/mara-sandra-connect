// Temas do ESCRITÓRIO (fonte única). O escritório escolhe um dos presets na aba
// Escritório; o <TemaEscritorio> aplica no app logado. NÃO vale no login/QG/rodapé
// (lá é a marca do produto AMPAVIA). Escopo = "toques de marca": primary, realce
// (gold/ring) e sidebar; estrutura e neutros ficam estáveis. Cada preset tem
// variante clara e escura, com contraste AA (régua: e2e/unit/tema-escritorio-contraste.test.ts).
//
// "padrao" = nenhum override (herda a paleta do produto). Os 3 coloridos definem
// seus tokens. A "cor de destaque" livre (marca.cor) é um ajuste fino do realce,
// aplicado por cima do preset (ver estiloDaCor).

export type TemaEscritorioId = "padrao" | "ambar" | "marinho" | "bordo";

/** Variáveis CSS que um tema sobrepõe (subconjunto de src/styles.css). */
type Tokens = Record<string, string>;

export interface Preset {
  id: TemaEscritorioId;
  nome: string;
  /** Amostras pro seletor (primário e realce, tema claro). */
  swatch: { primary: string; accent: string };
  light?: Tokens;
  dark?: Tokens;
}

export const TEMAS: Preset[] = [
  {
    id: "padrao",
    nome: "Petróleo (padrão)",
    swatch: { primary: "#123B40", accent: "#C7AA72" },
  },
  {
    id: "ambar",
    nome: "Âmbar dourado",
    swatch: { primary: "#6E5518", accent: "#C9A24C" },
    light: {
      "--primary": "#6E5518",
      "--primary-foreground": "#FFFFFF",
      "--ring": "#C9A24C",
      "--gold": "#B8862E",
      "--gold-foreground": "#2E2206",
      "--gold-soft": "#F3E8CF",
      "--sidebar": "#F6F1E6",
      "--sidebar-primary": "#6E5518",
      "--sidebar-primary-foreground": "#FFFFFF",
      "--sidebar-accent": "#ECE1C9",
      "--sidebar-accent-foreground": "#4A3A12",
      "--sidebar-border": "#E3D6BC",
      "--sidebar-ring": "#C9A24C",
    },
    dark: {
      "--primary": "#D9B978",
      "--primary-foreground": "#2A2008",
      "--ring": "#D9B978",
      "--gold": "#D9B978",
      "--gold-foreground": "#2A2008",
      "--gold-soft": "#3A2E12",
      "--sidebar": "#211A0C",
      "--sidebar-primary": "#D9B978",
      "--sidebar-primary-foreground": "#2A2008",
      "--sidebar-accent": "#332812",
      "--sidebar-accent-foreground": "#E7D6AE",
      "--sidebar-border": "#3A2E12",
      "--sidebar-ring": "#D9B978",
    },
  },
  {
    id: "marinho",
    nome: "Azul-marinho",
    swatch: { primary: "#1B2A4A", accent: "#C9A24C" },
    light: {
      "--primary": "#1B2A4A",
      "--primary-foreground": "#FFFFFF",
      "--ring": "#C9A24C",
      "--gold": "#C9A24C",
      "--gold-foreground": "#2E2206",
      "--gold-soft": "#F1E8D3",
      "--sidebar": "#EDF0F5",
      "--sidebar-primary": "#1B2A4A",
      "--sidebar-primary-foreground": "#FFFFFF",
      "--sidebar-accent": "#DEE4EE",
      "--sidebar-accent-foreground": "#1B2A4A",
      "--sidebar-border": "#D4DBE8",
      "--sidebar-ring": "#C9A24C",
    },
    dark: {
      "--primary": "#6E8BC4",
      "--primary-foreground": "#0A1222",
      "--ring": "#C9A24C",
      "--gold": "#D4B987",
      "--gold-foreground": "#1A1406",
      "--gold-soft": "#2E2A1E",
      "--sidebar": "#0E1626",
      "--sidebar-primary": "#6E8BC4",
      "--sidebar-primary-foreground": "#0A1222",
      "--sidebar-accent": "#1C2B49",
      "--sidebar-accent-foreground": "#C7D3E8",
      "--sidebar-border": "#243654",
      "--sidebar-ring": "#C9A24C",
    },
  },
  {
    id: "bordo",
    nome: "Bordô vinho",
    swatch: { primary: "#5B1F2A", accent: "#C9A24C" },
    light: {
      "--primary": "#5B1F2A",
      "--primary-foreground": "#FFFFFF",
      "--ring": "#C9A24C",
      "--gold": "#C9A24C",
      "--gold-foreground": "#2E2206",
      "--gold-soft": "#F1E8D3",
      "--sidebar": "#F5EDEE",
      "--sidebar-primary": "#5B1F2A",
      "--sidebar-primary-foreground": "#FFFFFF",
      "--sidebar-accent": "#ECDADD",
      "--sidebar-accent-foreground": "#5B1F2A",
      "--sidebar-border": "#E6D2D5",
      "--sidebar-ring": "#C9A24C",
    },
    dark: {
      "--primary": "#C98591",
      "--primary-foreground": "#220A0E",
      "--ring": "#C9A24C",
      "--gold": "#D4B987",
      "--gold-foreground": "#1A1406",
      "--gold-soft": "#3A2A1E",
      "--sidebar": "#220A0E",
      "--sidebar-primary": "#C98591",
      "--sidebar-primary-foreground": "#220A0E",
      "--sidebar-accent": "#3A1A22",
      "--sidebar-accent-foreground": "#E6C3CA",
      "--sidebar-border": "#4A2630",
      "--sidebar-ring": "#C9A24C",
    },
  },
];

export const IDS_TEMA = TEMAS.map((t) => t.id);

export function ehTemaValido(id: string | null | undefined): id is TemaEscritorioId {
  return !!id && (IDS_TEMA as string[]).includes(id);
}

function regras(sel: string, tokens: Tokens): string {
  const corpo = Object.entries(tokens)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  return `${sel}{${corpo}}`;
}

/** CSS estático de todos os presets (claro + escuro). "padrao" não gera regra. */
export function cssDosTemas(): string {
  const out: string[] = [];
  for (const t of TEMAS) {
    if (t.light) out.push(regras(`[data-tema="${t.id}"]`, t.light));
    if (t.dark) out.push(regras(`.dark [data-tema="${t.id}"]`, t.dark));
  }
  return out.join("\n");
}

// --- Contraste / cor livre -------------------------------------------------

function canal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Luminância relativa (WCAG) de um hex #RRGGBB. */
export function luminancia(hex: string): number {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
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
 * dourado/foco do preset. Vazia/ inválida → nada. Objeto de CSS vars.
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
