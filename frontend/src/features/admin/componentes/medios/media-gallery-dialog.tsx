import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { QueryClientContext } from "@tanstack/react-query";
import {
  Check,
  Expand,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Info,
  Loader2,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { solicitarConfirmacion } from "@/componentes/ui/dialogo-confirmacion-global";
import { obtenerMensajeErrorApi } from "@/shared/api/api";
import { ErrorApi } from "@/shared/api/error-api";
import {
  eliminarRecursoMultimedia,
  obtenerRecursoMultimedia,
  type DetalleRecursoMultimedia,
  type RecursoMultimedia,
} from "../../../media/media.api";
import {
  useResolvedMediaUrl,
  obtenerIlustracionFallback,
} from "../../../media/use-resolved-media-url";

type TipoSeleccionable = "imagen" | "icono" | "audio" | "video";
type TipoFiltro = TipoSeleccionable | "todos";
type InspectorMode = "details" | "upload";

type MediaGalleryDialogProps = {
  open: boolean;
  title: string;
  acceptedTypes: TipoSeleccionable[];
  resources: RecursoMultimedia[];
  selectedResourceId: string | null;
  isUploading?: boolean;
  onClose: () => void;
  onRemove: () => void;
  onSelect: (resourceId: string) => void;
  onUpload: (
    file: File,
    metadata: { titulo: string; textoAlternativo: string },
  ) => void | Promise<void>;
  onResourceDeleted?: (resourceId: string) => void;
};

const etiquetasTipo: Record<TipoSeleccionable, string> = {
  imagen: "Imágenes de temas",
  icono: "Insignias",
  video: "Videos",
  audio: "Audios",
};

const acceptByType: Record<TipoSeleccionable, string> = {
  imagen: "image/jpeg,image/png,image/webp",
  icono: "image/jpeg,image/png,image/webp",
  audio: "audio/mpeg,audio/aac,audio/ogg,audio/webm",
  video: "video/mp4,video/webm",
};

const maxFileSizeByType: Record<TipoSeleccionable, number> = {
  imagen: 5 * 1024 * 1024,
  icono: 5 * 1024 * 1024,
  audio: 20 * 1024 * 1024,
  video: 50 * 1024 * 1024,
};

export function MediaGalleryDialog({
  open,
  title,
  acceptedTypes,
  resources,
  selectedResourceId,
  isUploading = false,
  onClose,
  onRemove,
  onSelect,
  onUpload,
  onResourceDeleted,
}: MediaGalleryDialogProps) {
  const queryClient = useContext(QueryClientContext);
  const dialogRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const expandedImageRef = useRef<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState<TipoFiltro>(
    acceptedTypes.length > 1 ? "todos" : (acceptedTypes[0] ?? "imagen"),
  );
  const [pendingResourceId, setPendingResourceId] = useState<string | null>(
    selectedResourceId,
  );
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>("details");
  const [file, setFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [textoAlternativo, setTextoAlternativo] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [expandedImageUrl, setExpandedImageUrl] = useState<string | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);

  closeRef.current = onClose;
  expandedImageRef.current = expandedImageUrl;

  const acceptedTypesKey = acceptedTypes.join("|");

  useEffect(() => {
    if (!file) {
      setLocalPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) return;

    const selectedResource = resources.find(
      (resource) => resource.id === selectedResourceId,
    );
    const selectedResourceType = selectedResource?.tipo as
      | TipoSeleccionable
      | undefined;

    setSearch("");
    setPendingResourceId(selectedResourceId);
    setSelectedType(
      selectedResourceType && acceptedTypes.includes(selectedResourceType)
        ? selectedResourceType
        : acceptedTypes.length > 1
          ? "todos"
          : (acceptedTypes[0] ?? "imagen"),
    );
    setInspectorMode(selectedResourceId ? "details" : "upload");
    setFile(null);
    setUploadTitle("");
    setTextoAlternativo("");
    setUploadError(null);
    setIsDragging(false);
  }, [acceptedTypesKey, open, selectedResourceId]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => dialogRef.current?.focus(), 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (expandedImageRef.current) setExpandedImageUrl(null);
        else if (!isUploading) closeRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables?.length) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isUploading, open]);

  const availableResources = useMemo(
    () =>
      resources
        .filter(
          (resource) =>
            !deletedIds.has(resource.id) &&
            acceptedTypes.includes(resource.tipo as TipoSeleccionable),
        )
        .sort(
          (a, b) =>
            new Date(b.creado_en).getTime() - new Date(a.creado_en).getTime(),
        ),
    [acceptedTypesKey, deletedIds, resources],
  );

  const countsByType = useMemo(
    () =>
      acceptedTypes.reduce<Record<TipoSeleccionable, number>>(
        (counts, type) => {
          counts[type] = availableResources.filter(
            (resource) => resource.tipo === type,
          ).length;
          return counts;
        },
        { imagen: 0, icono: 0, audio: 0, video: 0 },
      ),
    [acceptedTypesKey, availableResources],
  );

  const visibleResources = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();

    return availableResources.filter((resource) => {
      const matchesType =
        selectedType === "todos" || resource.tipo === selectedType;
      const matchesSearch =
        !normalizedSearch ||
        (resource.titulo ?? "").toLocaleLowerCase().includes(normalizedSearch) ||
        resource.texto_alternativo
          ?.toLocaleLowerCase()
          .includes(normalizedSearch) ||
        (resource.tipo_mime ?? "").toLocaleLowerCase().includes(normalizedSearch);

      return matchesType && matchesSearch;
    });
  }, [availableResources, search, selectedType]);

  const pendingResource = useMemo(
    () =>
      availableResources.find(
        (resource) => resource.id === pendingResourceId,
      ) ?? null,
    [availableResources, pendingResourceId],
  );

  if (!open) return null;

  const accept = acceptedTypes.map((type) => acceptByType[type]).join(",");
  const selectedFileType = file ? getSelectableFileType(file, acceptedTypes) : null;
  const requiresAltText = selectedFileType === "imagen" || selectedFileType === "icono";
  const canUpload = Boolean(
    file &&
      !uploadError &&
      uploadTitle.trim().length >= 2 &&
      true,
  );

  const resetUpload = () => {
    setFile(null);
    setUploadTitle("");
    setTextoAlternativo("");
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = (selectedFile: File | undefined) => {
    if (!selectedFile) return;

    const fileType = getSelectableFileType(selectedFile, acceptedTypes);
    if (!fileType || !acceptedTypes.includes(fileType)) {
      setUploadError(
        `El formato del archivo «${selectedFile.name}» no es compatible con este campo. Usa ${getAcceptedTypesHelp(acceptedTypes)}.`,
      );
      resetSelectedFileOnly();
      return;
    }

    if (selectedFile.size > maxFileSizeByType[fileType]) {
      setUploadError(
        `El archivo «${selectedFile.name}» (${formatBytes(selectedFile.size)}) supera el límite máximo permitido de ${formatBytes(maxFileSizeByType[fileType])}.`,
      );
      resetSelectedFileOnly();
      return;
    }

    const cleanTitle = selectedFile.name.replace(/\.[^.]+$/, "");
    setUploadError(null);
    setFile(selectedFile);
    setUploadTitle(cleanTitle);
    setTextoAlternativo(cleanTitle);
    setInspectorMode("upload");

    function resetSelectedFileOnly() {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFileChange(event.dataTransfer.files?.[0]);
  };

  const handleUpload = async () => {
    if (!file || !canUpload) return;

    try {
      setUploadError(null);
      await onUpload(file, {
        titulo: uploadTitle.trim(),
        textoAlternativo: textoAlternativo.trim() || uploadTitle.trim(),
      });
      resetUpload();
      closeRef.current();
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "No se pudo subir el recurso. Verifica el tamaño y formato del archivo.",
      );
    }
  };

  const handleUseResource = () => {
    if (!pendingResourceId) return;
    onSelect(pendingResourceId);
  };

  const handleClose = () => {
    if (!isUploading && !deletingId) closeRef.current();
  };

  const handleDeleteResource = async (resource: RecursoMultimedia) => {
    if (deletingId || isUploading) return;
    setDeletingId(resource.id);

    const construirMensajeEnUso = (detalle: DetalleRecursoMultimedia | null) => {
      if (detalle && detalle.uso_total > 0) {
        const lineas = (detalle.usos ?? [])
          .slice(0, 5)
          .map((uso) => `• ${uso.contexto}: ${uso.titulo}`);
        return [
          `Este recurso se usa en ${detalle.uso_total} ${detalle.uso_total === 1 ? "lugar" : "lugares"}:`,
          ...lineas,
          "Se quitará de esos lugares y se eliminará definitivamente.",
        ].join("\n");
      }
      return "Este recurso se usa en uno o más contenidos. Se quitará de esos lugares y se eliminará definitivamente.";
    };

    try {
      const detalle = await obtenerRecursoMultimedia(resource.id).catch(() => null);
      const enUso = Boolean(detalle && detalle.uso_total > 0);

      if (enUso) {
        const confirmado = await solicitarConfirmacion({
          titulo: "Eliminar recurso en uso",
          mensaje: construirMensajeEnUso(detalle),
          textoConfirmar: "Desvincular y eliminar",
          variante: "peligro",
        });
        if (!confirmado) return;
        await eliminarRecursoMultimedia(resource.id, { forzar: true });
      } else {
        const confirmado = await solicitarConfirmacion({
          titulo: "Eliminar recurso",
          mensaje: `¿Eliminar «${resource.titulo || "este recurso"}» de la biblioteca? Esta acción no se puede deshacer.`,
          textoConfirmar: "Eliminar",
          variante: "peligro",
        });
        if (!confirmado) return;

        try {
          await eliminarRecursoMultimedia(resource.id);
        } catch (error) {
          if (error instanceof ErrorApi && error.status === 409) {
            const detalleFresco = await obtenerRecursoMultimedia(resource.id).catch(() => null);
            const confirmarForzar = await solicitarConfirmacion({
              titulo: "Eliminar recurso en uso",
              mensaje: construirMensajeEnUso(detalleFresco),
              textoConfirmar: "Desvincular y eliminar",
              variante: "peligro",
            });
            if (!confirmarForzar) return;
            await eliminarRecursoMultimedia(resource.id, { forzar: true });
          } else {
            throw error;
          }
        }
      }

      setDeletedIds((prev) => {
        const next = new Set(prev);
        next.add(resource.id);
        return next;
      });
      toast.success("Recurso eliminado");
      if (pendingResourceId === resource.id) {
        setPendingResourceId(null);
      }
      onResourceDeleted?.(resource.id);
      if (resource.id === selectedResourceId) {
        onRemove();
      }
      if (queryClient) {
        void queryClient.invalidateQueries({ queryKey: ["admin"] });
        void queryClient.invalidateQueries({ queryKey: ["media"] });
        void queryClient.invalidateQueries({ queryKey: ["logros"] });
      }
    } catch (error) {
      toast.error(obtenerMensajeErrorApi(error));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="media-library-overlay" role="presentation">
      <button
        type="button"
        aria-label="Cerrar diálogo"
        className="media-library-overlay__backdrop"
        onClick={handleClose}
        disabled={isUploading}
      />

      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-gallery-title"
        aria-describedby="media-gallery-description"
        tabIndex={-1}
        className="media-library-dialog"
      >
        <header className="media-library-header">
          <div className="media-library-header__copy">
            <span className="admin-eyebrow">Biblioteca multimedia</span>
            <h2 id="media-gallery-title">{title}</h2>
            <p id="media-gallery-description">
              Selecciona un recurso de la biblioteca o carga un archivo nuevo.
            </p>
          </div>

          <div className="media-library-header__actions">
            <span>{availableResources.length} recursos disponibles</span>
            <button
              type="button"
              className="admin-icon-button"
              aria-label="Cerrar diálogo"
              onClick={handleClose}
              disabled={isUploading}
            >
              <X size={19} />
            </button>
          </div>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          className="admin-sr-only"
          onChange={(event) => handleFileChange(event.target.files?.[0])}
        />

        <div className="media-library-body">
          <main className="media-library-main">
            <div className="media-library-toolbar">
              <label
                className="media-library-search"
                htmlFor="media-gallery-search"
              >
                <Search size={18} aria-hidden="true" />
                <span className="admin-sr-only">Buscar en Medios</span>
                <input
                  id="media-gallery-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre, descripción o formato"
                  autoComplete="off"
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setSearch("")}
                  >
                    <X size={15} />
                  </button>
                ) : null}
              </label>

              <p className="media-library-results-count" aria-live="polite">
                {visibleResources.length === 1
                  ? "1 resultado"
                  : `${visibleResources.length} resultados`}
              </p>

              {acceptedTypes.length > 1 ? (
                <div
                  className="media-library-type-tabs"
                  aria-label="Filtrar por tipo de recurso"
                >
                  <FilterButton
                    active={selectedType === "todos"}
                    label="Todos"
                    count={availableResources.length}
                    onClick={() => setSelectedType("todos")}
                  />

                  {acceptedTypes.map((type) => (
                    <FilterButton
                      key={type}
                      active={selectedType === type}
                      label={etiquetasTipo[type]}
                      count={countsByType[type]}
                      onClick={() => setSelectedType(type)}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            {visibleResources.length ? (
              <div className="media-library-grid">
                {visibleResources.map((resource) => {
                  const isSelected = pendingResourceId === resource.id;

                  return (
                    <button
                      key={resource.id}
                      type="button"
                      className={`media-library-card ${isSelected ? "media-library-card--selected" : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setPendingResourceId(resource.id);
                        setInspectorMode("details");
                      }}
                    >
                      <MediaThumbnail resource={resource} />

                      {isSelected ? (
                        <span
                          className="media-library-card__check"
                          aria-label="Recurso seleccionado"
                        >
                          <Check size={15} strokeWidth={3} />
                        </span>
                      ) : null}

                      <span className="media-library-card__body">
                        <strong title={resource.titulo ?? undefined}>
                          {resource.titulo || "Recurso sin título"}
                        </strong>
                        <span>
                          {getTypeLabel(resource.tipo)} ·{" "}
                          {formatBytes(resource.tamano_bytes)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="media-library-empty">
                <Search size={28} aria-hidden="true" />
                <h3>No encontramos recursos</h3>
                <p>
                  Ajusta la búsqueda, cambia el tipo o sube un archivo nuevo.
                </p>
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={() => setInspectorMode("upload")}
                >
                  <Upload size={16} /> Subir recurso
                </button>
              </div>
            )}
          </main>

          <aside className="media-library-inspector" aria-label="Panel del recurso">
            <div className="media-library-inspector__tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={inspectorMode === "details"}
                className={inspectorMode === "details" ? "is-active" : ""}
                onClick={() => setInspectorMode("details")}
              >
                Detalles
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorMode === "upload"}
                className={inspectorMode === "upload" ? "is-active" : ""}
                onClick={() => setInspectorMode("upload")}
              >
                Subir nuevo
              </button>
            </div>

            {inspectorMode === "details" ? (
              <ResourceDetails
                resource={pendingResource}
                isDeleting={Boolean(pendingResource && deletingId === pendingResource.id)}
                disabled={isUploading || Boolean(deletingId)}
                onExpand={setExpandedImageUrl}
                onDelete={(item) => void handleDeleteResource(item)}
              />
            ) : (
              <UploadPanel
                accept={accept}
                acceptedTypes={acceptedTypes}
                canUpload={canUpload}
                file={file}
                fileInputRef={fileInputRef}
                isDragging={isDragging}
                isUploading={isUploading}
                localPreviewUrl={localPreviewUrl}
                requiresAltText={requiresAltText}
                textoAlternativo={textoAlternativo}
                uploadError={uploadError}
                uploadTitle={uploadTitle}
                onAltTextChange={setTextoAlternativo}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(event) => {
                  event.preventDefault();
                  if (event.currentTarget === event.target) setIsDragging(false);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                onExpand={setExpandedImageUrl}
                onFileChange={handleFileChange}
                onRemoveFile={resetUpload}
                onTitleChange={setUploadTitle}
                onUpload={() => void handleUpload()}
              />
            )}
          </aside>
        </div>

        <footer className="media-library-footer">
          <div className="media-library-footer__selection" aria-live="polite">
            {pendingResource ? (
              <>
                <span className="media-library-footer__selection-icon">
                  <Check size={15} />
                </span>
                <span>
                  <small>Recurso seleccionado</small>
                  <strong title={pendingResource.titulo ?? undefined}>
                    {pendingResource.titulo || "Recurso sin título"}
                  </strong>
                </span>
              </>
            ) : (
              <>
                <span className="media-library-footer__selection-icon is-empty">
                  <Info size={15} />
                </span>
                <span>
                  <small>Selección</small>
                  <strong>Ningún recurso seleccionado</strong>
                </span>
              </>
            )}
          </div>

          <div className="media-library-footer__actions">
            {selectedResourceId ? (
              <button
                type="button"
                className="media-library-remove-button"
                onClick={onRemove}
                disabled={isUploading}
              >
                <Trash2 size={15} /> Quitar recurso actual
              </button>
            ) : null}
            <button
              type="button"
              className="admin-secondary-button"
              onClick={handleClose}
              disabled={isUploading}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="admin-primary-button"
              onClick={handleUseResource}
              disabled={!pendingResourceId || isUploading}
            >
              <Check size={16} /> Usar recurso
            </button>
          </div>
        </footer>
      </section>

      {expandedImageUrl ? (
        <ImageViewer
          url={expandedImageUrl}
          onClose={() => setExpandedImageUrl(null)}
        />
      ) : null}
    </div>
  );
}

function FilterButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={active ? "is-active" : ""}
      onClick={onClick}
    >
      <span>{label}</span>
      <small>{count}</small>
    </button>
  );
}

function ResourceDetails({
  resource,
  isDeleting,
  disabled,
  onExpand,
  onDelete,
}: {
  resource: RecursoMultimedia | null;
  isDeleting: boolean;
  disabled: boolean;
  onExpand: (url: string) => void;
  onDelete: (resource: RecursoMultimedia) => void;
}) {
  if (!resource) {
    return (
      <div className="media-library-inspector-empty">
        <ImageIcon size={30} aria-hidden="true" />
        <h3>Selecciona un recurso</h3>
        <p>
          Verás aquí una vista previa y sus datos antes de incorporarlo al
          contenido.
        </p>
      </div>
    );
  }

  return (
    <section className="media-library-details">
      <div className="media-library-details__preview">
        <MediaPreview
          resourceId={resource.id}
          tipo={resource.tipo}
          url={resource.url_publica}
          fallbackHint={resource.titulo}
          alt={resource.texto_alternativo || resource.titulo || "Recurso multimedia"}
          onExpand={onExpand}
        />
      </div>

      <div className="media-library-details__heading">
        <span>{getTypeLabel(resource.tipo)}</span>
        <h3 title={resource.titulo ?? undefined}>{resource.titulo || "Recurso sin título"}</h3>
        <p>
          {formatBytes(resource.tamano_bytes)} · {resource.tipo_mime || "Formato no disponible"}
        </p>
      </div>

      <dl className="media-library-details__metadata">
        <div>
          <dt>Descripción accesible</dt>
          <dd>
            {resource.texto_alternativo?.trim() ||
              "Este recurso todavía no tiene texto alternativo."}
          </dd>
        </div>
        <div>
          <dt>Fecha de carga</dt>
          <dd>{formatDate(resource.creado_en)}</dd>
        </div>
      </dl>

      {!resource.id.startsWith("preset:") &&
      !resource.id.startsWith("logro-icono:") &&
      !resource.id.startsWith("00000000-") ? (
        <div className="media-library-details__danger">
          <button
            type="button"
            className="media-library-delete-button"
            disabled={disabled || isDeleting}
            onClick={() => onDelete(resource)}
          >
            {isDeleting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Trash2 size={15} />
            )}
            {isDeleting ? "Eliminando..." : "Eliminar de la biblioteca"}
          </button>
          <p className="media-library-details__danger-hint">
            Quitar recurso actual solo lo desasigna; eliminar lo borra de la biblioteca.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function UploadPanel({
  accept,
  acceptedTypes,
  canUpload,
  file,
  fileInputRef,
  isDragging,
  isUploading,
  localPreviewUrl,
  requiresAltText,
  textoAlternativo,
  uploadError,
  uploadTitle,
  onAltTextChange,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
  onExpand,
  onFileChange,
  onRemoveFile,
  onTitleChange,
  onUpload,
}: {
  accept: string;
  acceptedTypes: TipoSeleccionable[];
  canUpload: boolean;
  file: File | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  isDragging: boolean;
  isUploading: boolean;
  localPreviewUrl: string | null;
  requiresAltText: boolean;
  textoAlternativo: string;
  uploadError: string | null;
  uploadTitle: string;
  onAltTextChange: (value: string) => void;
  onDragEnter: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onExpand: (url: string) => void;
  onFileChange: (file: File | undefined) => void;
  onRemoveFile: () => void;
  onTitleChange: (value: string) => void;
  onUpload: () => void;
}) {
  return (
    <section className="media-library-upload-panel">
      <div className="media-library-upload-panel__intro">
        <button
          type="button"
          className="media-library-upload-panel__icon-button"
          onClick={() => fileInputRef.current?.click()}
          title="Seleccionar archivo desde tu equipo"
          aria-label="Seleccionar archivo desde tu equipo"
        >
          <Upload size={18} />
        </button>
        <div>
          <h3>Subir nuevo recurso</h3>
          <p>Arrastra un archivo o selecciónalo desde tu equipo.</p>
        </div>
      </div>

      {!file ? (
        <div
          className={`media-library-dropzone cursor-pointer ${isDragging ? "is-dragging" : ""}`}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
        >
          <span className="media-library-dropzone__icon">
            <Upload size={24} />
          </span>
          <strong>Suelta el archivo aquí</strong>
          <p>o</p>
          <button
            type="button"
            className="admin-secondary-button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            Elegir archivo
          </button>
          <small>{getAcceptedTypesHelp(acceptedTypes)}</small>
        </div>
      ) : (
        <>
          <div className="media-library-local-file">
            {localPreviewUrl ? (
              <LocalFilePreview
                file={file}
                url={localPreviewUrl}
                onExpand={onExpand}
              />
            ) : null}
            <div className="media-library-local-file__info">
              <strong title={file.name}>{file.name}</strong>
              <span>{formatBytes(file.size)}</span>
            </div>
            <button
              type="button"
              className="admin-icon-button"
              aria-label="Quitar archivo"
              onClick={onRemoveFile}
              disabled={isUploading}
            >
              <X size={16} />
            </button>
          </div>

          <label className="admin-field" htmlFor="media-gallery-upload-title">
            <span>Título del recurso</span>
            <input
              id="media-gallery-upload-title"
              value={uploadTitle}
              maxLength={120}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="Nombre claro y fácil de encontrar"
              aria-invalid={uploadTitle.trim().length < 2}
            />
            <small>Mínimo 2 caracteres.</small>
          </label>

          <label className="admin-field" htmlFor="media-gallery-upload-alt">
            <span>
              {requiresAltText
                ? "Texto alternativo"
                : "Descripción del recurso"}
            </span>
            <textarea
              id="media-gallery-upload-alt"
              value={textoAlternativo}
              maxLength={300}
              rows={3}
              onChange={(event) => onAltTextChange(event.target.value)}
              placeholder={
                requiresAltText
                  ? "Describe brevemente lo que aparece en la imagen"
                  : "Describe el contenido para facilitar su identificación"
              }
              aria-invalid={
                requiresAltText && textoAlternativo.trim().length < 3
              }
            />
            <small>
              {requiresAltText
                ? "Obligatorio para mantener el contenido accesible."
                : "Opcional, pero recomendado."}
            </small>
          </label>

          <button
            type="button"
            disabled={!canUpload || isUploading}
            onClick={onUpload}
            className="admin-primary-button media-library-upload-submit"
          >
            {isUploading ? (
              <Loader2 className="animate-spin" size={17} />
            ) : (
              <Upload size={17} />
            )}
            {isUploading ? "Subiendo recurso..." : "Subir y seleccionar"}
          </button>
        </>
      )}

      {uploadError ? (
        <p className="media-library-upload-error" role="alert">
          {uploadError}
        </p>
      ) : null}
    </section>
  );
}

function LocalFilePreview({
  file,
  url,
  onExpand,
}: {
  file: File;
  url: string;
  onExpand: (url: string) => void;
}) {
  const tipo = getSelectableFileType(file) ?? "imagen";

  return (
    <div className="media-library-local-file__preview">
      <MediaPreview tipo={tipo} url={url} alt={file.name} onExpand={onExpand} />
    </div>
  );
}

function MediaPreview({
  resourceId,
  tipo,
  url,
  fallbackHint,
  alt,
  onExpand,
}: {
  resourceId?: string | null;
  tipo: RecursoMultimedia["tipo"];
  url: string;
  fallbackHint?: string | null;
  alt: string;
  onExpand: (url: string) => void;
}) {
  const esImagen = tipo === "imagen" || tipo === "icono";
  const resolved = useResolvedMediaUrl({
    resourceId: resourceId ?? null,
    rawUrl: url,
    fallbackHint: fallbackHint || alt,
    useFallbackOnError: esImagen,
  });

  const finalUrl = resolved.src || (esImagen ? obtenerIlustracionFallback(fallbackHint || alt) : url);

  if (esImagen) {
    return (
      <div
        className={`media-library-preview media-library-preview--image ${tipo === "icono" ? "media-library-preview--icono" : ""}`}
      >
        <img
          src={finalUrl}
          alt={alt}
          onError={() => void resolved.handleImageError()}
        />
        <button
          type="button"
          onClick={() => onExpand(finalUrl)}
          aria-label="Ampliar imagen"
        >
          <Expand size={15} /> Ampliar
        </button>
      </div>
    );
  }

  if (tipo === "video") {
    return (
      <video
        src={finalUrl}
        controls
        preload="metadata"
        className="media-library-preview media-library-preview--video"
      />
    );
  }

  return (
    <div className="media-library-preview media-library-preview--audio">
      <span>
        <FileAudio size={28} />
      </span>
      <audio src={finalUrl} controls preload="metadata" />
    </div>
  );
}

function ImageViewer({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Imagen ampliada"
      className="media-library-image-viewer"
    >
      <button
        type="button"
        aria-label="Cerrar imagen ampliada"
        className="media-library-image-viewer__backdrop"
        onClick={onClose}
      />
      <div className="media-library-image-viewer__content">
        <img src={url} alt="Imagen ampliada" />
        <button
          type="button"
          autoFocus
          aria-label="Cerrar imagen ampliada"
          onClick={onClose}
          className="admin-icon-button"
        >
          <X size={18} />
        </button>
      </div>
    </section>
  );
}

function MediaThumbnail({ resource }: { resource: RecursoMultimedia }) {
  const esImagen = resource.tipo === "imagen" || resource.tipo === "icono";
  const resolved = useResolvedMediaUrl({
    resourceId: resource.id,
    rawUrl: resource.url_publica,
    fallbackHint: resource.titulo || resource.texto_alternativo,
    useFallbackOnError: esImagen,
  });

  if (esImagen) {
    const thumbSrc =
      resolved.src ||
      obtenerIlustracionFallback(resource.titulo || resource.texto_alternativo);
    return (
      <span
        className={`media-library-card__thumbnail ${resource.tipo === "icono" ? "media-library-card__thumbnail--icono" : ""}`}
      >
        <img
          src={thumbSrc}
          alt=""
          loading="lazy"
          onError={() => void resolved.handleImageError()}
        />
      </span>
    );
  }

  const icon: ReactNode =
    resource.tipo === "audio" ? (
      <FileAudio size={28} />
    ) : (
      <FileVideo size={28} />
    );

  return (
    <span
      className={`media-library-card__thumbnail media-library-card__thumbnail--${resource.tipo}`}
    >
      {icon}
    </span>
  );
}

function getSelectableFileType(
  file: File,
  acceptedTypes: TipoSeleccionable[] = [],
): TipoSeleccionable | null {
  if (file.type.startsWith("image/")) {
    if (acceptedTypes.includes("icono") && !acceptedTypes.includes("imagen")) {
      return "icono";
    }
    return "imagen";
  }
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  return null;
}

function getTypeLabel(type: RecursoMultimedia["tipo"]) {
  if (type === "imagen") return "Imagen de tema";
  if (type === "icono") return "Insignia";
  if (type === "audio") return "Audio";
  if (type === "video") return "Video";
  return "Documento";
}

function getAcceptedTypesHelp(types: TipoSeleccionable[]) {
  const formats = types.flatMap((type) => {
    if (type === "imagen" || type === "icono") return ["JPG", "PNG", "WebP"];
    if (type === "audio") return ["MP3", "AAC", "OGG"];
    return ["MP4", "WebM"];
  });

  const maxSize = Math.max(...types.map((type) => maxFileSizeByType[type]));
  return `${formats.join(", ")} · máximo ${formatBytes(maxSize)}`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha no disponible";

  return date.toLocaleDateString("es-EC", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatBytes(bytes: number | null) {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}
