import {
  Award,
  BookOpenCheck,
  Compass,
  Crown,
  Flame,
  Footprints,
  Puzzle,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Trophy,
} from "lucide-react";
import { ResolvedMediaImage } from "@/features/media/resolved-media-image";

interface EmblemaInsigniaProps {
  codigo: string;
  codigoCriterio?: string | null;
  valorCriterio?: number | null;
  urlIcono?: string | null;
  nombre?: string;
}

interface EstiloEmblema {
  Icono: typeof Award;
  gradiente: string;
  borde: string;
  etiqueta: string;
}

function resolverEstiloEmblema(
  codigo: string,
  codigoCriterio?: string | null,
  valorCriterio?: number | null,
): EstiloEmblema {
  const c = codigo.toLowerCase();
  const criterio = (codigoCriterio ?? "").toLowerCase();
  const valor = Number(valorCriterio ?? 1);

  if (criterio === "dias_racha" || c.includes("racha")) {
    if (valor >= 7) {
      return {
        Icono: Sun,
        gradiente: "linear-gradient(145deg, #f97316 0%, #dc2626 100%)",
        borde: "rgba(251, 146, 60, 0.45)",
        etiqueta: `${valor}d`,
      };
    }
    return {
      Icono: Flame,
      gradiente: "linear-gradient(145deg, #fb923c 0%, #ea580c 100%)",
      borde: "rgba(253, 186, 116, 0.5)",
      etiqueta: `${valor}d`,
    };
  }

  if (criterio === "temas_completados" || c.includes("leccion") || c.includes("tema")) {
    if (valor >= 3) {
      return {
        Icono: BookOpenCheck,
        gradiente: "linear-gradient(145deg, #4f46e5 0%, #3730a3 100%)",
        borde: "rgba(129, 140, 248, 0.45)",
        etiqueta: `${valor}`,
      };
    }
    if (valor === 2) {
      return {
        Icono: Compass,
        gradiente: "linear-gradient(145deg, #0ea5e9 0%, #0369a1 100%)",
        borde: "rgba(56, 189, 248, 0.45)",
        etiqueta: `${valor}`,
      };
    }
    return {
      Icono: c.includes("primera") ? Footprints : Sprout,
      gradiente: "linear-gradient(145deg, #22c55e 0%, #15803d 100%)",
      borde: "rgba(74, 222, 128, 0.45)",
      etiqueta: `${valor}`,
    };
  }

  if (criterio === "actividades_completadas" || c.includes("explorador")) {
    if (valor >= 25) {
      return {
        Icono: Crown,
        gradiente: "linear-gradient(145deg, #eab308 0%, #b45309 100%)",
        borde: "rgba(250, 204, 21, 0.5)",
        etiqueta: `${valor}`,
      };
    }
    if (valor >= 10) {
      return {
        Icono: Star,
        gradiente: "linear-gradient(145deg, #8b5cf6 0%, #6d28d9 100%)",
        borde: "rgba(167, 139, 250, 0.45)",
        etiqueta: `${valor}`,
      };
    }
    if (valor >= 5) {
      return {
        Icono: Puzzle,
        gradiente: "linear-gradient(145deg, #06b6d4 0%, #0f766e 100%)",
        borde: "rgba(45, 212, 191, 0.45)",
        etiqueta: `${valor}`,
      };
    }
    return {
      Icono: Sparkles,
      gradiente: "linear-gradient(145deg, #f59e0b 0%, #d97706 100%)",
      borde: "rgba(251, 191, 36, 0.45)",
      etiqueta: `${valor}`,
    };
  }

  return {
    Icono: Trophy,
    gradiente: "linear-gradient(145deg, #6366f1 0%, #4338ca 100%)",
    borde: "rgba(129, 140, 248, 0.45)",
    etiqueta: "",
  };
}

export function resolverIconoInsigniaCatalogo(logro: {
  codigo: string;
  codigo_criterio?: string | null;
  valor_criterio?: number | null;
  url_icono?: string | null;
}): string {
  const urlExistente = logro.url_icono?.trim();
  if (urlExistente) return urlExistente;

  const codigo = (logro.codigo ?? "").toLowerCase();
  const criterio = (logro.codigo_criterio ?? "").toLowerCase();

  if (codigo.includes("padre") || codigo.includes("amor")) return "preset:padre";
  if (codigo.includes("hijo") || codigo.includes("discipulo")) return "preset:hijo";
  if (codigo.includes("espiritu")) return "preset:espiritu";
  if (codigo.includes("palabra") || codigo.includes("versiculo")) return "preset:versiculo";
  if (criterio === "actividades_completadas" || codigo.includes("2") || codigo.includes("curiosa")) {
    return "preset:estrella";
  }
  return "preset:dorada";
}

export function EmblemaInsignia({
  codigo,
  codigoCriterio,
  valorCriterio,
  urlIcono,
  nombre,
}: EmblemaInsigniaProps) {
  const { Icono, gradiente, borde, etiqueta } = resolverEstiloEmblema(
    codigo,
    codigoCriterio,
    valorCriterio,
  );

  const fallbackVectorial = () => (
    <div
      className="logro-emblema"
      style={{
        background: gradiente,
        boxShadow: `0 8px 18px rgba(15, 23, 42, 0.14), inset 0 0 0 2px ${borde}`,
      }}
      aria-hidden="true"
    >
      <Icono size={28} strokeWidth={2.2} className="text-white drop-shadow-xs" />
      {etiqueta ? <span className="logro-emblema__tag">{etiqueta}</span> : null}
    </div>
  );

  const srcLimpia = urlIcono?.trim() || "";
  if (!srcLimpia) {
    return fallbackVectorial();
  }

  return (
    <div className="logro-emblema logro-emblema--imagen">
      <ResolvedMediaImage
        rawUrl={srcLimpia}
        useIlustracionFallback={false}
        alt={nombre ? `Insignia ${nombre}` : ""}
        loading="lazy"
        decoding="async"
        renderFallback={fallbackVectorial}
      />
    </div>
  );
}
