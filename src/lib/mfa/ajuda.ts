// Conteúdo ÚNICO da ajuda de cadastro do 2FA (#261): os apps autenticadores, os
// passos e a referência do vídeo. A tela de cadastro forçado (portão) e a aba
// Segurança importam DAQUI — uma fonte só, para a orientação não divergir entre
// os dois lugares (regra da função túnel do CLAUDE.md).

export interface AppAutenticador {
  nome: string;
  /** Observação curta (ex.: "o escritório já usa"). */
  nota?: string;
  android?: string;
  ios?: string;
}

/** Apps recomendados, do mais comum para o menos. Qualquer um serve (é TOTP padrão). */
export const APPS_AUTENTICADOR: AppAutenticador[] = [
  {
    nome: "Google Authenticator",
    android: "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2",
    ios: "https://apps.apple.com/app/google-authenticator/id388497605",
  },
  {
    nome: "Microsoft Authenticator",
    android: "https://play.google.com/store/apps/details?id=com.azure.authenticator",
    ios: "https://apps.apple.com/app/microsoft-authenticator/id983156458",
  },
  {
    nome: "Authy",
    android: "https://play.google.com/store/apps/details?id=com.authy.authy",
    ios: "https://apps.apple.com/app/twilio-authy/id494168017",
  },
  {
    nome: "1Password",
    nota: "se você já usa um gerenciador de senhas, ele provavelmente já faz isso",
    android: "https://play.google.com/store/apps/details?id=com.onepassword.android",
    ios: "https://apps.apple.com/app/1password/id1511601750",
  },
];

/** Passo a passo, na ordem em que a tela os apresenta. */
export const PASSOS_2FA: string[] = [
  "Instale um aplicativo autenticador no celular (qualquer um da lista).",
  "No app, toque em adicionar conta e escolha ler um QR code.",
  "Aponte a câmera para o QR aqui ao lado (ou digite a chave, se preferir).",
  "Digite abaixo o código de 6 dígitos que o app mostrar.",
];

export interface Video2fa {
  /** Só quando há clipe: aí o botão "Assistir vídeo" aparece. */
  disponivel: boolean;
  /** URL do vídeo servido por nós (Storage/asset do app) — nunca embed externo. */
  url?: string;
  /** Rótulo curto de duração, ex.: "~1 min". */
  duracaoLabel?: string;
}

// Sem clipe por enquanto: o passo a passo escrito e os apps já entram; o botão
// "Assistir vídeo" acende quando `disponivel` virar true e `url` apontar para o
// vídeo. Trocar aqui, num lugar só.
export const VIDEO_2FA: Video2fa = {
  disponivel: false,
};
