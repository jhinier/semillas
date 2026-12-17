import { useMemo, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import type { RecursoMultimedia } from "../../../media/media.api";
import {
  extraerMediaId,
  useResolvedMediaUrl,
  obtenerIlustracionFallback,
} from "../../../media/use-resolved-media-url";
import { MediaGalleryDialog } from "../medios/media-gallery-dialog";
import type { ConfiguracionActividad } from "./activity-config-utils";

const UUID_MEDIA_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolverUrlGuardableMediaActividad(recurso: RecursoMultimedia): string {
  if (UUID_MEDIA_REGEX.test(recurso.id) && !recurso.id.startsWith("00000000-")) {
    return `/media/${recurso.id}/url`;
  }
  return recurso.url_publica;
}

export function SelectorMedioBiblioteca({
  configuracion,
  claveBase,
  valorUrl,
  tipo,
  titulo,
  descripcion,
  vacio,
  icono,
  recursos,
  uploading,
  onUpload,
  onChange,
}: {
  configuracion: ConfiguracionActividad;
  claveBase: string;
  valorUrl: string;
  tipo: "imagen" | "audio" | "video";
  titulo: string;
  descripcion: string;
  vacio: string;
  icono: React.ReactNode;
  recursos: RecursoMultimedia[];
  uploading: boolean;
  onUpload: (file: File, key: string, tipo: "imagen" | "audio" | "video") => void;
  onChange: (configuracion: ConfiguracionActividad) => void;
}) {
  const [abierto, setAbierto] = useState(false);

  const recursoIdConfig = useMemo(() => {
    const directo = configuracion[`${claveBase}_recurso_id`];
    if (typeof directo === "string" && directo.trim()) return directo.trim();
    return extraerMediaId(null, valorUrl);
  }, [configuracion, claveBase, valorUrl]);

  const recursoSeleccionado = useMemo(() => {
    const valorLimpio = valorUrl.trim();
    return (
      recursos.find((recurso) => {
        if (recursoIdConfig && recurso.id === recursoIdConfig) return true;
        if (valorLimpio && (recurso.url_publica === valorLimpio || recurso.id === valorLimpio)) {
          return true;
        }
        if (valorLimpio && recurso.clave_almacenamiento) {
          const clave = recurso.clave_almacenamiento.replace(/^\/+/, "");
          if (valorLimpio.includes(clave) || valorLimpio.includes(encodeURIComponent(clave))) {
            return true;
          }
        }
        return false;
      }) ?? null
    );
  }, [recursos, recursoIdConfig, valorUrl]);

  const resolved = useResolvedMediaUrl({
    resourceId: recursoSeleccionado?.id ?? recursoIdConfig ?? null,
    rawUrl: recursoSeleccionado?.url_publica ?? (valorUrl || null),
    fallbackHint: recursoSeleccionado?.titulo || titulo,
    useFallbackOnError: tipo === "imagen" && Boolean(recursoSeleccionado || valorUrl || recursoIdConfig),
  });

  const actualizar = (recurso: RecursoMultimedia | null) => {
    onChange({
      ...configuracion,
      [claveBase]: recurso ? resolverUrlGuardableMediaActividad(recurso) : "",
      [`${claveBase}_recurso_id`]: recurso?.id ?? null,
    });
  };

  const tieneValorAsignado = Boolean(recursoSeleccionado || valorUrl.trim() || recursoIdConfig);
  const previewImgSrc =
    tipo === "imagen" && tieneValorAsignado
      ? resolved.src || obtenerIlustracionFallback(recursoSeleccionado?.titulo || titulo)
      : null;

  return (
    <div className="admin-media-picker admin-field--wide">
      <button
        type="button"
        className="admin-media-slot text-left"
        onClick={() => setAbierto(true)}
      >
        <div className="admin-media-slot__preview">
          {previewImgSrc ? (
            <img
              src={previewImgSrc}
              alt={recursoSeleccionado?.titulo ?? undefined}
              onError={() => void resolved.handleImageError()}
            />
          ) : (
            icono
          )}
        </div>
        <div className="admin-media-slot__content">
          <strong>{recursoSeleccionado?.titulo ?? (tieneValorAsignado ? "Recurso asignado" : vacio)}</strong>
          <small>{descripcion}</small>
          <span className="mt-2 inline-flex items-center gap-2 text-xs font-bold text-violet-600">
            <Upload size={14} /> Abrir biblioteca
          </span>
        </div>
      </button>

      {tieneValorAsignado ? (
        <button
          type="button"
          className="admin-secondary-button w-fit"
          onClick={() => actualizar(null)}
        >
          <Trash2 size={14} /> Quitar {tipo}
        </button>
      ) : null}

      <MediaGalleryDialog
        open={abierto}
        title={titulo}
        acceptedTypes={tipo === "imagen" ? ["imagen", "icono"] : [tipo]}
        resources={recursos}
        selectedResourceId={recursoSeleccionado?.id ?? recursoIdConfig ?? null}
        isUploading={uploading}
        onClose={() => setAbierto(false)}
        onRemove={() => {
          actualizar(null);
          setAbierto(false);
        }}
        onSelect={(resourceId) => {
          const recurso = recursos.find((item) => item.id === resourceId);
          actualizar(recurso ?? null);
          setAbierto(false);
        }}
        onUpload={(file, _metadata) => onUpload(file, claveBase, tipo)}
      />
    </div>
  );
}
