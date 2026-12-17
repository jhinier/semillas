import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  FileAudio,
  Image,
  Lightbulb,
  Loader,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import type { RecursoMultimedia } from "../../../media/media.api";
import {
  useResolvedMediaUrl,
  obtenerIlustracionFallback,
} from "../../../media/use-resolved-media-url";
import type { ReflectionQuestion } from "../../hooks/use-theme-crecer-page";
import { EditorMarkdown } from "./editor-markdown";
import { MediaGalleryDialog } from "../medios/media-gallery-dialog";

interface CrecerStepInfo { id: string; codigo: string; nombre: string; }
interface AgeGroupInfo { id: string; nombre?: string | null; }

interface CrecerContentEditorProps {
  activeStep: CrecerStepInfo | undefined;
  selectedAgeGroup: AgeGroupInfo | null;
  title: string;
  body: string;
  shortInstruction: string;
  resourceId: string | null;
  audioResourceId: string | null;
  resources: RecursoMultimedia[];
  questions: ReflectionQuestion[];
  onTitleChange: (value: string) => void;
  onBodyChange: (value: string) => void;
  onShortInstructionChange: (value: string) => void;
  onResourceChange: (value: string | null) => void;
  onAudioResourceChange: (value: string | null) => void;
  onQuestionsChange: (questions: ReflectionQuestion[]) => void;
  onUpload: (file: File, type: "imagen" | "audio" | "video", metadata: { titulo: string; textoAlternativo: string }) => void;
  onSave: () => void;
  onOpenReuse?: () => void;
  onAddActivity?: () => void;
  activeStepActivityCount?: number;
  activeStepActivities?: Array<{ id: string; titulo: string; tipoNombre: string; xp?: number }>;
  onEditActivity?: (actividadId: string) => void;
  nextStepLabel?: string | null;
  onNextStep?: () => void;
  stepNumber?: number;
  isPending: boolean;
  isUploading: boolean;
  isSuccess: boolean;
  isDirty: boolean;
  unsavedDraftCount: number;
}

const CONSEJO_MOMENTO: Record<string, string> = {
  conectar: "Empieza con una pregunta sencilla o un juego corto para captar la atención de los niños.",
  relatar: "Cuenta la historia bíblica de hoy con frases cortas y claras, fáciles de imaginar.",
  ensenar: "Explica cuál es la enseñanza principal de Dios en este pasaje y por qué es importante.",
  comprobar: "Haz preguntas o pequeños retos para asegurarte de que comprendieron la historia.",
  experimentar: "Propón una acción práctica para vivir lo aprendido en casa o con la familia esta semana.",
  recompensar: "Felicita a los niños por completar el tema y cierra con una oración breve.",
};

export function CrecerContentEditor(props: CrecerContentEditorProps) {
  const [galleryMode, setGalleryMode] = useState<"visual" | "audio" | null>(null);
  const selectedVisual = props.resources.find((resource) => resource.id === props.resourceId) ?? null;
  const selectedAudio = props.resources.find((resource) => resource.id === props.audioResourceId) ?? null;
  const tituloValido = props.title.trim().length >= 2;
  const cuerpoValido = props.body.trim().length >= 5;
  const tieneContenidoValido = tituloValido && cuerpoValido;
  const tipMomento = props.activeStep?.codigo ? CONSEJO_MOMENTO[props.activeStep.codigo] : undefined;

  return (
    <section className="admin-editor-section">
      <div className="admin-editor-section__header">
        <div><h2>{props.stepNumber ?? 3}. Escribe el contenido: {props.activeStep?.nombre ?? "Momento CRECER"}</h2><p>Editando para la franja <strong>{props.selectedAgeGroup?.nombre ?? "seleccionada"}</strong>. El texto, la imagen y el audio se guardan juntos.</p></div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {props.onOpenReuse ? (
            <button
              type="button"
              onClick={props.onOpenReuse}
              className="admin-secondary-button !min-h-[2.3rem] !px-3 !py-1.5 text-xs"
            >
              <Copy size={14} /> Reutilizar contenido
            </button>
          ) : null}
          {props.isDirty ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" role="status">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Cambios sin guardar
            </span>
          ) : tieneContenidoValido && props.isSuccess ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" role="status">
              <Check size={15} /> Listo y guardado
            </span>
          ) : !tieneContenidoValido ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300" role="status">
              Falta completar
            </span>
          ) : null}
        </div>
      </div>

      {tipMomento ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-violet-900 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-200">
          <Lightbulb size={15} className="mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <p>
            <strong>Guía para este momento:</strong> {tipMomento}
          </p>
        </div>
      ) : null}

      <div className="admin-form-grid">
        <Field label="Título del bloque" help="Idea central del paso."><input value={props.title} maxLength={120} onChange={(event) => props.onTitleChange(event.target.value)} placeholder={props.activeStep?.nombre ?? "Título"} /></Field>
        <Field label="Instrucción corta" help="Una frase para comenzar."><input value={props.shortInstruction} maxLength={240} onChange={(event) => props.onShortInstructionChange(event.target.value)} placeholder="Ejemplo: Escucha y piensa..." /></Field>

        <Field label="Contenido principal" wide help="Admite texto con formato simple. Mantén párrafos cortos para lectura en web y móvil.">
          <EditorMarkdown markdown={props.body} onChange={props.onBodyChange} />
        </Field>

        <Field label="Recurso visual" help="Imagen o video que acompaña este paso.">
          <MediaSlot icon={<Image size={20} />} resource={selectedVisual} emptyText="Sin imagen o video" onChoose={() => setGalleryMode("visual")} onRemove={() => props.onResourceChange(null)} />
        </Field>

        <Field label="Narración o audio" help="Audio opcional para accesibilidad y niños que todavía no leen.">
          <MediaSlot icon={<FileAudio size={20} />} resource={selectedAudio} emptyText="Sin audio" onChoose={() => setGalleryMode("audio")} onRemove={() => props.onAudioResourceChange(null)} />
        </Field>

        {props.activeStep?.codigo === "experimentar" ? (
          <Field label="Preguntas de reflexión" wide help="Se muestran al finalizar el bloque y se adaptan a la franja actual.">
            <div className="admin-question-list">
              {props.questions.map((question, index) => (
                <div key={`${question.orden}-${index}`} className="admin-question-row">
                  <span>{index + 1}</span>
                  <input value={question.pregunta} onChange={(event) => props.onQuestionsChange(props.questions.map((item, itemIndex) => itemIndex === index ? { ...item, pregunta: event.target.value } : item))} placeholder="Escribe una pregunta abierta..." />
                  <button type="button" aria-label="Eliminar pregunta" onClick={() => props.onQuestionsChange(props.questions.filter((_, itemIndex) => itemIndex !== index).map((item, itemIndex) => ({ ...item, orden: itemIndex + 1 })))}><Trash2 size={15} /></button>
                </div>
              ))}
              <button type="button" className="admin-secondary-button w-fit" onClick={() => props.onQuestionsChange([...props.questions, { pregunta: "", orden: props.questions.length + 1 }])}><Plus size={15} /> Agregar pregunta</button>
            </div>
          </Field>
        ) : null}
      </div>

      {props.activeStepActivities && props.activeStepActivities.length > 0 ? (
        <div
          className="mt-4 rounded-2xl border border-violet-200/80 bg-violet-50/55 p-3.5 dark:border-violet-800/50 dark:bg-violet-950/30"
          aria-label="Actividades asignadas a este momento"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
              Actividades en {props.activeStep?.nombre ?? "este momento"} ({props.activeStepActivities.length})
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Al editar o agregar volverás automáticamente a este momento.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {props.activeStepActivities.map((act) => (
              <button
                key={act.id}
                type="button"
                disabled={props.isPending || props.isUploading}
                onClick={() => props.onEditActivity?.(act.id)}
                className="inline-flex max-w-full items-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-left text-xs font-bold text-slate-800 shadow-2xs transition hover:border-violet-400 hover:bg-violet-50 dark:border-violet-700/60 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-violet-500"
              >
                <span className="truncate max-w-[14rem]">{act.titulo}</span>
                <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-700 dark:bg-violet-900/60 dark:text-violet-200">
                  {act.tipoNombre}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {props.onNextStep || props.onAddActivity ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {props.onAddActivity ? (
            <button
              type="button"
              disabled={props.isPending || props.isUploading}
              onClick={props.onAddActivity}
              className="admin-secondary-button"
            >
              <Plus size={16} />
              {props.activeStep?.nombre
                ? `Agregar actividad en ${props.activeStep.nombre}`
                : "Agregar actividad"}
              {typeof props.activeStepActivityCount === "number" && props.activeStepActivityCount > 0 ? (
                <span>{props.activeStepActivityCount}</span>
              ) : null}
            </button>
          ) : null}
          {props.onNextStep ? (
            <button
              type="button"
              disabled={props.isPending || props.isUploading}
              onClick={props.onNextStep}
              className="admin-secondary-button"
            >
              {props.nextStepLabel
                ? props.isDirty
                  ? `Guardar e ir a ${props.nextStepLabel}`
                  : `Siguiente momento: ${props.nextStepLabel}`
                : props.isDirty
                  ? "Guardar y diseñar Actividades"
                  : "Continuar al Paso 4: Actividades"}
              <ArrowRight size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="admin-save-bar mt-4">
        <p aria-live="polite">
          {props.isUploading
            ? "Subiendo imagen o audio..."
            : !tieneContenidoValido
              ? `Falta completar: ${!tituloValido ? "escribe un Título (mín. 2 letras)" : ""}${!tituloValido && !cuerpoValido ? " y " : ""}${!cuerpoValido ? "escribe el Contenido principal (mín. 5 letras)" : ""} arriba.`
              : props.isDirty
                ? props.unsavedDraftCount <= 1
                  ? "Ya puedes guardar este momento haciendo clic en el botón morado."
                  : `Tienes este momento y otros ${props.unsavedDraftCount - 1} con cambios sin guardar.`
                : "Este momento ya está guardado."}
        </p>
        <button
          type="button"
          onClick={props.onSave}
          disabled={props.isPending || props.isUploading || (!props.isDirty && tieneContenidoValido) || !props.isDirty}
          className="admin-primary-button"
        >
          {props.isPending ? <Loader className="animate-spin" size={17} /> : <Save size={17} />}
          {props.isPending
            ? "Guardando..."
            : props.isDirty
              ? "Guardar este momento"
              : tieneContenidoValido
                ? "Momento guardado"
                : "Completa título y texto"}
        </button>
      </div>

      <MediaGalleryDialog
        open={galleryMode !== null}
        title={galleryMode === "audio" ? "Narración o audio" : "Recurso visual"}
        acceptedTypes={galleryMode === "audio" ? ["audio"] : ["imagen", "video"]}
        resources={props.resources}
        selectedResourceId={galleryMode === "audio" ? props.audioResourceId : props.resourceId}
        isUploading={props.isUploading}
        onClose={() => setGalleryMode(null)}
        onRemove={() => {
          if (galleryMode === "audio") props.onAudioResourceChange(null);
          else props.onResourceChange(null);
          setGalleryMode(null);
        }}
        onSelect={(resourceId) => {
          if (galleryMode === "audio") props.onAudioResourceChange(resourceId);
          else props.onResourceChange(resourceId);
          setGalleryMode(null);
        }}
        onUpload={(file, metadata) => props.onUpload(file, galleryMode === "audio" ? "audio" : file.type.startsWith("video/") ? "video" : "imagen", metadata)}
      />
    </section>
  );
}

function Field({ label, help, wide, children }: { label: string; help: string; wide?: boolean; children: ReactNode }) { return <div className={`admin-field ${wide ? "admin-field--wide" : ""}`}><span>{label}</span>{children}<small>{help}</small></div>; }

function MediaSlot({ icon, resource, emptyText, onChoose, onRemove }: { icon: ReactNode; resource: RecursoMultimedia | null; emptyText: string; onChoose: () => void; onRemove: () => void }) {
  const resolved = useResolvedMediaUrl({
    resourceId: resource?.id ?? null,
    rawUrl: resource?.url_publica ?? null,
    fallbackHint: resource?.titulo,
    useFallbackOnError: resource?.tipo === "imagen",
  });

  const imgSrc =
    resource?.tipo === "imagen"
      ? resolved.src || obtenerIlustracionFallback(resource.titulo)
      : null;

  return (
    <div
      className="admin-media-slot"
      role="button"
      tabIndex={0}
      onClick={onChoose}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChoose(); } }}
    >
      <div className="admin-media-slot__preview">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt=""
            onError={() => void resolved.handleImageError()}
          />
        ) : (
          icon
        )}
      </div>
      <div className="admin-media-slot__content">
        <strong title={resource?.titulo ?? undefined}>{resource?.titulo ?? emptyText}</strong>
        <small>{resource ? `${resource.tipo} · ${formatBytes(resource.tamano_bytes)}` : "Selecciona un recurso de la biblioteca o sube uno nuevo."}</small>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={(e) => { e.stopPropagation(); onChoose(); }}>{resource ? "Cambiar recurso" : "Elegir recurso"}</button>
          {resource ? <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} className="!text-red-600">Quitar</button> : null}
        </div>
      </div>
    </div>
  );
}

function formatBytes(bytes: number | null) { if (!bytes) return "0 KB"; const units = ["B", "KB", "MB", "GB"]; const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1); return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`; }
