import { Badge } from "@/componentes/ui/badge";

export type TipoMedia = "imagen" | "icono" | "audio" | "video" | "documento";

type MediaTypeBadgeProps = {
  tipo: TipoMedia;
};

export function MediaTypeBadge({ tipo }: MediaTypeBadgeProps) {
  return <Badge color={getColorTipo(tipo)}>{getEtiquetaTipo(tipo)}</Badge>;
}

function getColorTipo(tipo: TipoMedia): "verde" | "amarillo" | "morado" | "naranja" | "azul" {
  if (tipo === "imagen") return "verde";
  if (tipo === "icono") return "amarillo";
  if (tipo === "audio") return "morado";
  if (tipo === "video") return "naranja";
  return "azul";
}

function getEtiquetaTipo(tipo: TipoMedia): string {
  if (tipo === "imagen") return "Imagen";
  if (tipo === "icono") return "Insignia";
  if (tipo === "audio") return "Audio";
  if (tipo === "video") return "Video";
  return "Documento";
}
