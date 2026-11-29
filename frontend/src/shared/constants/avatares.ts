import avatar1Img from "@/assets/images/avatars/Avatar 1.webp";
import avatar2Img from "@/assets/images/avatars/Avatar 2.webp";
import avatar3Img from "@/assets/images/avatars/Avatar 3.webp";
import avatar4Img from "@/assets/images/avatars/Avatar 4.webp";
import avatar5Img from "@/assets/images/avatars/Avatar 5.webp";
import avatar6Img from "@/assets/images/avatars/Avatar 6.webp";
import avatar7Img from "@/assets/images/avatars/Avatar 7.webp";
import avatar8Img from "@/assets/images/avatars/Avatar 8.webp";
import avatar9Img from "@/assets/images/avatars/Avatar 9.webp";
import avatar10Img from "@/assets/images/avatars/Avatar 10.webp";

export const MAPA_AVATARES: Record<string, string> = {
  "1": avatar1Img,
  "2": avatar2Img,
  "3": avatar3Img,
  "4": avatar4Img,
  "5": avatar5Img,
  "6": avatar6Img,
  "7": avatar7Img,
  "8": avatar8Img,
  "9": avatar9Img,
  "10": avatar10Img,
};

const LISTA_AVATARES = [
  avatar1Img,
  avatar2Img,
  avatar3Img,
  avatar4Img,
  avatar5Img,
  avatar6Img,
  avatar7Img,
  avatar8Img,
  avatar9Img,
  avatar10Img,
];

const VALORES_AVATARES_IMPORTADOS = new Set<string>(LISTA_AVATARES);
const ES_URL_EXTERNA_O_EMBEBIDA = /^(https?:\/\/|data:image\/|blob:)/i;
const EXTRAER_INDICE_AVATAR_REGEX = /(?:^|avatar[\s_-]*|\/avatar[\s_-]*)([1-9]|10)(?:\.[a-z0-9]+)?$/i;

export function obtenerAvatarRespaldo(semilla?: string | null): string {
  if (!semilla) return avatar1Img;
  let hash = 0;
  for (let i = 0; i < semilla.length; i++) {
    hash = (hash * 31 + semilla.charCodeAt(i)) >>> 0;
  }
  return LISTA_AVATARES[hash % LISTA_AVATARES.length] ?? avatar1Img;
}

export function extraerClaveAvatar(valor?: string | null): string | null {
  if (!valor) return null;
  const limpio = valor.trim();
  if (!limpio) return null;
  if (MAPA_AVATARES[limpio]) return limpio;
  const coincidencia = decodeURIComponent(limpio).match(EXTRAER_INDICE_AVATAR_REGEX);
  if (coincidencia?.[1] && MAPA_AVATARES[coincidencia[1]]) {
    return coincidencia[1];
  }
  return null;
}

export const resolverAvatar = (valor?: string | null, semillaRespaldo?: string | null): string => {
  if (!valor) return obtenerAvatarRespaldo(semillaRespaldo);
  const limpio = valor.trim();
  if (!limpio) return obtenerAvatarRespaldo(semillaRespaldo);

  if (VALORES_AVATARES_IMPORTADOS.has(limpio)) return limpio;

  const clave = extraerClaveAvatar(limpio);
  if (clave && MAPA_AVATARES[clave]) {
    return MAPA_AVATARES[clave]!;
  }

  if (limpio.startsWith("/src/assets/")) {
    return obtenerAvatarRespaldo(semillaRespaldo ?? limpio);
  }

  if (ES_URL_EXTERNA_O_EMBEBIDA.test(limpio)) {
    return limpio;
  }

  if (limpio.startsWith("/@fs/") || limpio.startsWith("/assets/")) {
    return limpio;
  }

  return obtenerAvatarRespaldo(semillaRespaldo);
};
