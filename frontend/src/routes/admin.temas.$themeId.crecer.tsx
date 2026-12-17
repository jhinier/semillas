import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  Image as ImageIcon,
  Layers3,
  Loader2,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  AgeGroupSelector,
  CrecerContentEditor,
  CrecerMatrixStatus,
  CrecerReuseDialog,
  CrecerStepSelector,
  resolverFranjasDelTema,
  type AddMethodologyActivityParams,
} from "@/features/admin/componentes/temas";
import { getActivityTypeDefinition } from "@/features/admin/componentes/temas/activity-type-catalog";
import {
  renderizarEnCapaModalAdmin,
  useContenedorModalAdmin,
} from "@/features/admin/componentes/admin-modal-portal";
import { ContenidoMarkdown } from "@/componentes/ui/contenido-markdown";
import { obtenerTiposActividad } from "@/features/catalog/catalog.api";
import { FASES_CRECER } from "@/features/crecer/crecer-fases";
import { ResolvedMediaImage } from "@/features/media/resolved-media-image";
import { obtenerEstudioTemaAdmin } from "../features/admin/admin.api";
import { ThemeWorkflowStepper } from "../features/admin/componentes/temas/theme-workflow-stepper";
import { useThemeCrecerPage } from "../features/admin/hooks/use-theme-crecer-page";

export const Route = createFileRoute("/admin/temas/$themeId/crecer")({
  validateSearch: (search: Record<string, unknown>): { grupoEdadId?: string; paso?: string } => ({
    grupoEdadId: typeof search.grupoEdadId === "string" && search.grupoEdadId ? search.grupoEdadId : undefined,
    paso: typeof search.paso === "string" && search.paso ? search.paso : undefined,
  }),
  component: AdminThemeCrecerPage,
});

function AdminThemeCrecerPage() {
  const { themeId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [reuseDialogOpen, setReuseDialogOpen] = useState(false);
  const [quickActivityModalOpen, setQuickActivityModalOpen] = useState(false);
  const [quickPhaseCode, setQuickPhaseCode] = useState("conectar");
  const [quickTypeId, setQuickTypeId] = useState("");
  const contenedorModal = useContenedorModalAdmin();
  const editor = useThemeCrecerPage({
    themeId,
    initialAgeGroupId: search.grupoEdadId,
    initialStepCode: search.paso,
  });
  const estudioQuery = useQuery({
    queryKey: ["admin", "theme", themeId, "studio"],
    queryFn: () => obtenerEstudioTemaAdmin(themeId),
  });
  const typesQuery = useQuery({
    queryKey: ["catalog", "activity-types"],
    queryFn: obtenerTiposActividad,
    staleTime: 1000 * 60 * 60,
  });

  if (editor.themeQuery.isLoading) {
    return (
      <div className="admin-dashboard-state">
        <span><Loader2 className="animate-spin" /></span>
        <h2>Cargando Enseñanza CRECER</h2>
        <p>Preparando momentos, edades y recursos.</p>
      </div>
    );
  }

  if (!editor.theme) {
    return (
      <div className="admin-dashboard-state">
        <span><Layers3 /></span>
        <h2>Tema no encontrado</h2>
        <p>No fue posible abrir este paso.</p>
      </div>
    );
  }

  const availableAgeGroups = editor.ageGroupsQuery.data ?? [];
  const gruposDelTema = editor.theme.grupos_edad?.length
    ? editor.theme.grupos_edad
    : estudioQuery.data?.tema?.grupos_edad;
  const themeAgeGroups = resolverFranjasDelTema(availableAgeGroups, gruposDelTema);
  const hasMultipleAgeGroups = themeAgeGroups.length > 1;
  const singleAgeGroup = themeAgeGroups.length === 1 ? themeAgeGroups[0]! : null;

  const getAgeGroupMeta = (ageGroupId: string) => {
    const completosGrupo = editor.pasos.filter((step) =>
      editor.stepsQuery.data?.some(
        (record) =>
          record.tipo_paso?.codigo === step.codigo &&
          record.contenidos?.some(
            (c) =>
              c.grupo_edad_id === ageGroupId &&
              Boolean(c.titulo?.trim()) &&
              Boolean(c.cuerpo?.trim()) &&
              c.cuerpo !== "Contenido pendiente...",
          ),
      ),
    ).length;
    const total = editor.totalPasos;
    return {
      badge:
        completosGrupo >= total
          ? `${completosGrupo}/${total} listos`
          : `${completosGrupo}/${total} momentos`,
    };
  };

  const getMatrixCell = (ageGroupId: string, stepCode: string) => {
    if (editor.hasDraftForCell(ageGroupId, stepCode)) return "draft" as const;
    const record = editor.stepsQuery.data?.find((step) => step.tipo_paso?.codigo === stepCode);
    const content = record?.contenidos?.find((item) => item.grupo_edad_id === ageGroupId);
    if (content?.titulo?.trim() && content.cuerpo?.trim() && content.cuerpo !== "Contenido pendiente...") {
      return "complete" as const;
    }
    return "missing" as const;
  };

  const currentStepIndex = editor.pasos.findIndex((p) => p.codigo === editor.activeStepCode);
  const nextMoment =
    currentStepIndex >= 0 && currentStepIndex < editor.pasos.length - 1
      ? editor.pasos[currentStepIndex + 1]
      : null;

  const totalContenidosGuardados =
    estudioQuery.data?.completitud?.estadisticas?.contenidos_creados ??
    (editor.stepsQuery.data?.reduce((acc, s) => acc + (s.contenidos?.length ?? 0), 0) ?? 0);

  const handleSaveAndNextMoment = async () => {
    try {
      if (editor.isCurrentDirty) {
        await editor.saveCurrentDraftAsync();
      }
      if (nextMoment) {
        editor.setActiveStepCode(nextMoment.codigo);
      } else {
        navigate({
          to: "/admin/temas/$themeId/activities",
          params: { themeId },
        });
      }
    } catch {
      // El hook saveMutation ya muestra toast.error con la validación exacta
    }
  };

  const handleContinueToActivities = async () => {
    try {
      if (editor.isCurrentDirty) {
        await editor.saveCurrentDraftAsync();
      }
      const updatedCount =
        editor.isCurrentDirty || totalContenidosGuardados === 0
          ? (editor.stepsQuery.data?.reduce((acc, s) => acc + (s.contenidos?.length ?? 0), 0) ?? 0) +
            (editor.isCurrentDirty ? 1 : 0)
          : totalContenidosGuardados;
      if (updatedCount === 0) {
        toast.error("Guarda al menos un momento de enseñanza CRECER antes de pasar a Actividades.");
        return;
      }
      navigate({
        to: "/admin/temas/$themeId/activities",
        params: { themeId },
      });
    } catch {
      // toast mostrado por la mutación
    }
  };

  const handleAddActivityFromMethodology = async (params: AddMethodologyActivityParams) => {
    try {
      if (editor.isCurrentDirty) {
        await editor.saveCurrentDraftAsync();
      }
      navigate({
        to: "/admin/temas/$themeId/activities",
        params: { themeId },
        search: {
          form: "nueva",
          tab: params.tipoCodigo ? "contenido" : "contexto",
          pasoCodigo: params.pasoCodigo,
          tipoCodigo: params.tipoCodigo,
          grupoEdadId: editor.selectedAgeGroupId || undefined,
          origen: "crecer",
          retornoPaso: editor.activeStepCode || params.pasoCodigo,
        },
      });
    } catch {
      // El hook saveMutation ya informa errores de guardado si el borrador es inválido
    }
  };

  const handleEditActivityFromCrecer = async (actividadId: string) => {
    try {
      if (editor.isCurrentDirty) {
        await editor.saveCurrentDraftAsync();
      }
      navigate({
        to: "/admin/temas/$themeId/activities",
        params: { themeId },
        search: {
          form: "editar",
          actividadId,
          tab: "mecanica",
          grupoEdadId: editor.selectedAgeGroupId || undefined,
          origen: "crecer",
          retornoPaso: editor.activeStepCode || undefined,
        },
      });
    } catch {
      // El hook saveMutation ya informa errores de guardado si el borrador es inválido
    }
  };

  const ageActivities = (estudioQuery.data?.actividades ?? []).filter(
    (act) => !editor.selectedAgeGroupId || act.grupo_edad_id === editor.selectedAgeGroupId,
  );
  const activeStepRecord = editor.stepsQuery.data?.find(
    (step) => step.tipo_paso?.codigo === editor.activeStepCode,
  );
  const activeStepActivities = activeStepRecord
    ? ageActivities.filter((act) => act.paso_id === activeStepRecord.id)
    : [];

  return (
    <div className="admin-theme-studio admin-crecer-page">
      <header className="admin-crecer-hero">
        <div className="admin-crecer-hero__identity">
          <button
            type="button"
            className="admin-icon-button admin-crecer-hero__back"
            onClick={editor.handleBack}
            aria-label="Volver al resumen del tema"
          >
            <ArrowLeft size={19} />
          </button>

          <div className="admin-crecer-hero__copy">
            <span className="admin-eyebrow">Paso 3 de 5 · Enseñanza CRECER</span>
            <h2>Momentos de enseñanza CRECER</h2>
            <p>
              <strong>{editor.theme.titulo}</strong>
              <span aria-hidden="true"> · </span>
              {themeAgeGroups.length === 1
                ? `completa los momentos en orden para ${themeAgeGroups[0]?.nombre ?? "la franja seleccionada"}.`
                : "completa cada momento en orden para tus grupos de edad elegidos."}
            </p>
          </div>
        </div>

        <div
          className="admin-crecer-progress"
          aria-label={`Progreso de esta edad: ${editor.pasosCompletos} de ${editor.totalPasos} momentos, ${editor.progreso}%`}
        >
          <div className="admin-crecer-progress__copy">
            <span>Progreso en {editor.selectedAgeGroup?.nombre ?? "edad actual"}</span>
            <strong>{editor.pasosCompletos}/{editor.totalPasos} momentos</strong>
          </div>
          <strong className="admin-crecer-progress__value">{editor.progreso}%</strong>
          <div className="admin-crecer-progress__track" aria-hidden="true">
            <span style={{ width: `${editor.progreso}%` }} />
          </div>
        </div>
      </header>

      <ThemeWorkflowStepper
        currentStep={3}
        themeId={themeId}
        themeEstado={editor.theme.estado}
        completitud={estudioQuery.data?.completitud}
      />

      <section className="admin-crecer-workflow" aria-label={hasMultipleAgeGroups ? "Selección de edad y momento" : "Selección de momento CRECER"}>
        <div className="admin-crecer-workflow__intro">
          <div>
            <span>¿Cómo completar este paso?</span>
            <p>
              {hasMultipleAgeGroups
                ? "Paso 1: alterna entre las franjas elegidas en Datos base · Paso 2: elige un momento (del 1 al 6) · Paso 3: escribe el título y el texto abajo y pulsa «Guardar este momento»."
                : "Paso 1: elige un momento (del 1 al 6) · Paso 2: escribe el título y el texto abajo y pulsa «Guardar este momento»."}
            </p>
            {singleAgeGroup ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-extrabold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200">
                  Franja definida en Paso 1: {singleAgeGroup.nombre}
                  {singleAgeGroup.edad_minima != null && singleAgeGroup.edad_maxima != null
                    ? ` (${singleAgeGroup.edad_minima}–${singleAgeGroup.edad_maxima} años)`
                    : ""}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      to: "/admin/temas/$themeId/edit",
                      params: { themeId },
                      search: { tab: "general" },
                    })
                  }
                  className="font-bold text-violet-600 hover:underline dark:text-violet-300"
                >
                  Cambiar en Paso 1
                </button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="admin-secondary-button !min-h-[2.35rem] !px-3.5 !py-1.5 text-xs shrink-0"
            onClick={() => setReuseDialogOpen(true)}
          >
            <Copy size={15} /> Reutilizar de otra franja o tema
          </button>
        </div>

        <div className="admin-crecer-workflow__controls">
          {hasMultipleAgeGroups ? (
            <AgeGroupSelector
              ageGroups={themeAgeGroups}
              selectedAgeGroupId={editor.selectedAgeGroupId}
              onSelect={editor.setSelectedAgeGroupId}
              hasDraft={editor.hasDraftForAgeGroup}
              getAgeGroupMeta={getAgeGroupMeta}
              onEditAgeGroups={() =>
                navigate({
                  to: "/admin/temas/$themeId/edit",
                  params: { themeId },
                  search: { tab: "general" },
                })
              }
            />
          ) : null}

          <CrecerStepSelector
            pasos={editor.pasos}
            activeStepCode={editor.activeStepCode}
            selectedAgeGroupId={editor.selectedAgeGroupId}
            stepsData={editor.stepsQuery.data}
            onSelect={editor.setActiveStepCode}
            hasDraft={editor.hasDraftForStep}
            stepNumber={hasMultipleAgeGroups ? 2 : 1}
          />
        </div>
      </section>

      <div className="admin-editor-shell">
        <main className="admin-editor-main">
          <CrecerContentEditor
            stepNumber={hasMultipleAgeGroups ? 3 : 2}
            activeStep={editor.activeStep}
            selectedAgeGroup={editor.selectedAgeGroup}
            title={editor.title}
            body={editor.body}
            shortInstruction={editor.shortInstruction}
            resourceId={editor.resourceId}
            audioResourceId={editor.audioResourceId}
            resources={editor.media}
            questions={editor.questions}
            onTitleChange={editor.setTitle}
            onBodyChange={editor.setBody}
            onShortInstructionChange={editor.setShortInstruction}
            onResourceChange={editor.setResourceId}
            onAudioResourceChange={editor.setAudioResourceId}
            onQuestionsChange={editor.setQuestions}
            onUpload={(file, type, metadata) =>
              editor.uploadMutation.mutateAsync({ file, type, metadata })
            }
            onSave={editor.saveCurrentDraft}
            onOpenReuse={() => setReuseDialogOpen(true)}
            onAddActivity={() => {
              setQuickPhaseCode(editor.activeStepCode || "conectar");
              if (!quickTypeId && typesQuery.data?.[0]) {
                setQuickTypeId(typesQuery.data[0].id);
              }
              setQuickActivityModalOpen(true);
            }}
            activeStepActivityCount={activeStepActivities.length}
            activeStepActivities={activeStepActivities.map((act) => ({
              id: act.id,
              titulo: act.titulo,
              tipoNombre: act.tipo_actividad?.nombre ?? "Actividad",
              xp: act.xp_recompensa,
            }))}
            onEditActivity={(actividadId) => void handleEditActivityFromCrecer(actividadId)}
            nextStepLabel={nextMoment?.nombre ?? null}
            onNextStep={() => void (nextMoment ? handleSaveAndNextMoment() : handleContinueToActivities())}
            isPending={editor.saveMutation.isPending}
            isUploading={editor.uploadMutation.isPending}
            isSuccess={editor.isCurrentSaved}
            isDirty={editor.isCurrentDirty}
            unsavedDraftCount={editor.unsavedDraftCount}
          />

          <div className="admin-step-footer-bar">
            <button
              type="button"
              className="admin-secondary-button"
              onClick={() =>
                navigate({
                  to: "/admin/temas/$themeId/edit",
                  params: { themeId },
                  search: { tab: "portada" },
                })
              }
            >
              <ArrowLeft size={16} /> Paso anterior: Portada
            </button>

            <button
              type="button"
              className="admin-primary-button"
              disabled={editor.saveMutation.isPending}
              onClick={() => void handleContinueToActivities()}
            >
              Continuar al Paso 4: Actividades <ArrowRight size={17} />
            </button>
          </div>
        </main>

        <aside className="admin-editor-aside" aria-label="Vista previa del momento actual">
          <section className="admin-editor-section admin-crecer-preview">
            <div className="admin-editor-section__header">
              <div>
                <h2>Vista previa rápida</h2>
                <p>Así lo verá el estudiante en pantalla.</p>
              </div>
              <span className="admin-crecer-preview__icon" aria-hidden="true">
                <Eye size={18} />
              </span>
            </div>

            <div className="admin-crecer-preview__card">
              {editor.selectedResource?.tipo === "imagen" ? (
                <ResolvedMediaImage
                  resourceId={editor.selectedResource.id}
                  rawUrl={editor.selectedResource.url_publica}
                  fallbackHint={editor.selectedResource.titulo || editor.title}
                  useIlustracionFallback
                  alt={editor.selectedResource.texto_alternativo ?? "Vista previa del recurso"}
                  className="admin-crecer-preview__media"
                />
              ) : (
                <div className="admin-crecer-preview__placeholder" aria-hidden="true">
                  <ImageIcon />
                </div>
              )}

              <span className="admin-eyebrow">{editor.activeStep?.nombre ?? "Momento"}</span>
              <h3>{editor.title || "Título pendiente"}</h3>
              {editor.body.trim() ? (
                <div className="mt-2 max-h-56 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
                  <ContenidoMarkdown texto={editor.body} />
                </div>
              ) : (
                <p>Escribe el contenido para ver una previsualización.</p>
              )}

              {editor.selectedAudio ? (
                <div className="admin-crecer-preview__audio">
                  <Volume2 size={16} />
                  Incluye narración de audio
                </div>
              ) : null}
            </div>
          </section>
        </aside>
      </div>

      {quickActivityModalOpen
        ? renderizarEnCapaModalAdmin(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="quick-crecer-activity-title"
              className="fixed inset-0 z-[215] grid place-items-center overflow-y-auto p-4"
            >
              <button
                type="button"
                aria-label="Cerrar diálogo"
                onClick={() => setQuickActivityModalOpen(false)}
                className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
              />
              <section className="relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-700">
                  <div>
                    <span className="admin-eyebrow">Nueva actividad en CRECER</span>
                    <h3
                      id="quick-crecer-activity-title"
                      className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-100"
                    >
                      Elige la fase y el tipo de actividad
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Si tienes cambios en el momento actual, se guardarán antes de abrir el editor de la actividad.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickActivityModalOpen(false)}
                    aria-label="Cerrar"
                    className="admin-icon-button !h-9 !w-9"
                  >
                    <X size={17} />
                  </button>
                </header>

                <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      1. ¿De qué fase CRECER es la actividad?
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {FASES_CRECER.map((fase, idx) => {
                        const code = fase.codigo ?? "conectar";
                        const selected = code === quickPhaseCode;
                        return (
                          <button
                            key={code}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setQuickPhaseCode(code)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-extrabold transition ${
                              selected
                                ? "border-violet-600 bg-violet-600 text-white shadow-sm"
                                : "border-slate-200 bg-slate-50 text-slate-800 hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            }`}
                          >
                            <span>
                              {fase.numero ?? idx + 1}. {fase.nombre}
                            </span>
                            {selected ? <Check size={14} /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      2. ¿Qué actividad quieres agregar?
                    </span>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(typesQuery.data ?? []).map((type) => {
                        const def = getActivityTypeDefinition(type.codigo);
                        const Icon = def.icono;
                        const selected =
                          (quickTypeId || typesQuery.data?.[0]?.id) === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setQuickTypeId(type.id)}
                            className={`flex items-center gap-3 rounded-xl border p-3 text-left text-xs transition ${
                              selected
                                ? "border-violet-600 bg-violet-50/70 ring-2 ring-violet-500/20 dark:border-violet-400 dark:bg-violet-950/40"
                                : "border-slate-200 bg-white hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800/70"
                            }`}
                          >
                            <span
                              className={`admin-activity-type-icon admin-activity-type-icon--${def.tono} !h-9 !w-9 shrink-0`}
                            >
                              <Icon size={17} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <strong className="block truncate font-extrabold text-slate-900 dark:text-slate-100">
                                {type.nombre}
                              </strong>
                              <small className="line-clamp-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                {type.descripcion || def.descripcion}
                              </small>
                            </span>
                            {selected ? (
                              <Check size={16} className="shrink-0 text-violet-600 dark:text-violet-300" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-700 dark:bg-slate-950/60">
                  <button
                    type="button"
                    onClick={() => setQuickActivityModalOpen(false)}
                    className="admin-secondary-button !min-h-[2.45rem] !px-4 text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const chosenType =
                        (typesQuery.data ?? []).find((t) => t.id === quickTypeId) ??
                        typesQuery.data?.[0];
                      setQuickActivityModalOpen(false);
                      void handleAddActivityFromMethodology({
                        pasoCodigo: quickPhaseCode,
                        tipoCodigo: chosenType?.codigo,
                        tipoActividadId: chosenType?.id,
                      });
                    }}
                    className="admin-primary-button !min-h-[2.45rem] !px-4 text-xs"
                  >
                    Continuar a configurar actividad <ArrowRight size={15} />
                  </button>
                </footer>
              </section>
            </div>,
            contenedorModal,
          )
        : null}

      <CrecerMatrixStatus
        ageGroups={themeAgeGroups}
        steps={editor.pasos}
        activeAgeGroupId={editor.selectedAgeGroupId}
        activeStepCode={editor.activeStepCode}
        getCell={getMatrixCell}
        onSelect={(ageGroupId, stepCode) => {
          editor.setSelectedAgeGroupId(ageGroupId);
          editor.setActiveStepCode(stepCode);
        }}
      />

      <CrecerReuseDialog
        open={reuseDialogOpen}
        themeId={themeId}
        themeTitle={editor.theme.titulo}
        ageGroups={availableAgeGroups ?? []}
        targetAgeGroup={editor.selectedAgeGroup}
        targetStepCode={editor.activeStepCode}
        targetStepName={editor.activeStep?.nombre ?? "Momento"}
        currentStepsData={editor.stepsQuery.data}
        isCopyingAgeGroup={editor.copyAgeGroupMutation.isPending}
        hasExistingContentInTarget={Boolean(editor.title.trim() || editor.body.trim())}
        onClose={() => setReuseDialogOpen(false)}
        onLoadMoment={(draft, label) => editor.applyReusedMoment(draft, label)}
        onCopyFullAgeGroup={async (params) => {
          await editor.copyAgeGroupMutation.mutateAsync(params);
        }}
      />
    </div>
  );
}
