import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { solicitarConfirmacion } from "@/componentes/ui/dialogo-confirmacion-global";

import { asegurarGrupoEdadEnTema, obtenerPasosAdmin, guardarParlante, obtenerTemaAdmin } from "../admin.api";
import { obtenerGruposEdad, obtenerPasosCrecer } from "../../catalog/catalog.api";
import {
  obtenerRecursosMultimedia,
  obtenerUrlFirmadaRecurso,
  subirArchivo,
  type RecursoMultimedia,
} from "../../media/media.api";
import { obtenerUrlPortadaTema } from "../../themes/themes.api";
import { obtenerEstadoTema, resolverFranjasDelTema } from "../componentes/temas/theme-view.utils";

interface UseThemeCrecerPageProps {
  themeId: string;
  initialAgeGroupId?: string;
  initialStepCode?: string;
}
export type ReflectionQuestion = { pregunta: string; orden: number };
export type CrecerDraft = {
  title: string;
  body: string;
  shortInstruction: string;
  resourceId: string | null;
  audioResourceId: string | null;
  questions: ReflectionQuestion[];
};

type SubirImagen = (archivo: File, tipo: "imagen") => Promise<Pick<RecursoMultimedia, "id">>;
type ObtenerUrlFirmada = (recursoId: string) => Promise<{ url: string }>;
type DraftState = { themeId: string; items: Record<string, CrecerDraft> };
export type StepRecord = {
  orden?: number;
  tipo_paso?: { id?: string; codigo: string; nombre?: string } | null;
  contenidos?: Array<{
    grupo_edad_id: string;
    titulo?: string | null;
    cuerpo?: string | null;
    instruccion_corta?: string | null;
    recurso_id?: string | null;
    recurso_audio_id?: string | null;
  }> | null;
  preguntas?: Array<{
    grupo_edad_id: string;
    pregunta: string;
    orden: number;
  }> | null;
};

export type MomentoCrecerReutilizable = {
  key: string;
  stepCode: string;
  stepName: string;
  stepOrder: number;
  ageGroupId: string;
  ageGroupName: string;
  draft: CrecerDraft;
};

type SaveDraftVariables = {
  key: string;
  ageGroupId: string;
  stepCode: string;
  stepName: string;
  draft: CrecerDraft;
};

const DRAFT_STORAGE_PREFIX = "semillas:admin-crecer:drafts";
const DRAFT_KEY_SEPARATOR = "::";

export function crearClaveBorradorCrecer(ageGroupId: string, stepCode: string) {
  return `${ageGroupId}${DRAFT_KEY_SEPARATOR}${stepCode}`;
}

export function sonBorradoresCrecerIguales(left: CrecerDraft, right: CrecerDraft) {
  return (
    left.title === right.title &&
    left.body === right.body &&
    left.shortInstruction === right.shortInstruction &&
    left.resourceId === right.resourceId &&
    left.audioResourceId === right.audioResourceId &&
    left.questions.length === right.questions.length &&
    left.questions.every(
      (question, index) =>
        question.pregunta === right.questions[index]?.pregunta &&
        question.orden === right.questions[index]?.orden,
    )
  );
}

export function actualizarBorradoresCrecer(
  drafts: Record<string, CrecerDraft>,
  key: string,
  nextDraft: CrecerDraft,
  serverDraft: CrecerDraft,
) {
  const nextDrafts = { ...drafts };

  if (sonBorradoresCrecerIguales(nextDraft, serverDraft)) {
    delete nextDrafts[key];
  } else {
    nextDrafts[key] = nextDraft;
  }

  return nextDrafts;
}

export function validarContenidoCrecer(titulo: string, cuerpo: string) {
  const tituloLimpio = titulo.trim();
  const cuerpoLimpio = cuerpo.trim();

  if (tituloLimpio.length < 2) return "El título debe tener al menos 2 caracteres";
  if (tituloLimpio.length > 120) return "El título no puede superar 120 caracteres";
  if (cuerpoLimpio.length < 5) return "El contenido debe tener al menos 5 caracteres";

  return null;
}

export async function subirImagenMarkdown(
  archivo: File,
  subir: SubirImagen = subirArchivo,
  obtenerUrlFirmada: ObtenerUrlFirmada = obtenerUrlFirmadaRecurso,
) {
  const recurso = await subir(archivo, "imagen");
  const { url } = await obtenerUrlFirmada(recurso.id);
  return url;
}

function crearBorradorVacio(): CrecerDraft {
  return {
    title: "",
    body: "",
    shortInstruction: "",
    resourceId: null,
    audioResourceId: null,
    questions: [],
  };
}

export function esContenidoCrecerValido(
  content?: { titulo?: string | null; cuerpo?: string | null } | null,
): boolean {
  return Boolean(
    content?.titulo?.trim() &&
      content?.cuerpo?.trim() &&
      content.cuerpo !== "Contenido pendiente...",
  );
}

export function construirBorradorDesdeStepRecord(
  stepRecord: StepRecord | undefined,
  ageGroupId: string,
): CrecerDraft {
  if (!stepRecord || !ageGroupId) return crearBorradorVacio();
  const content = stepRecord.contenidos?.find((item) => item.grupo_edad_id === ageGroupId);
  const questions = (stepRecord.preguntas ?? [])
    .filter((question) => question.grupo_edad_id === ageGroupId)
    .sort((left, right) => left.orden - right.orden)
    .map((question, index) => ({ pregunta: question.pregunta, orden: index + 1 }));

  return {
    title: content?.cuerpo?.trim() ? (content?.titulo ?? "") : "",
    body: content?.cuerpo?.trim() ? content.cuerpo : "",
    shortInstruction: content?.instruccion_corta ?? "",
    resourceId: content?.recurso_id ?? null,
    audioResourceId: content?.recurso_audio_id ?? null,
    questions,
  };
}

export function extraerMomentosReutilizables(
  stepsData: StepRecord[] | undefined,
  ageGroups: Array<{ id: string; nombre: string }>,
): MomentoCrecerReutilizable[] {
  if (!stepsData?.length) return [];
  const ageGroupNames = new Map(ageGroups.map((g) => [g.id, g.nombre]));
  const items: MomentoCrecerReutilizable[] = [];

  for (const step of stepsData) {
    const stepCode = step.tipo_paso?.codigo ?? "";
    if (!stepCode) continue;
    const stepName = step.tipo_paso?.nombre ?? stepCode;
    const stepOrder = step.orden ?? 0;

    for (const content of step.contenidos ?? []) {
      if (!esContenidoCrecerValido(content)) continue;
      items.push({
        key: `${content.grupo_edad_id}${DRAFT_KEY_SEPARATOR}${stepCode}`,
        stepCode,
        stepName,
        stepOrder,
        ageGroupId: content.grupo_edad_id,
        ageGroupName: ageGroupNames.get(content.grupo_edad_id) ?? "Franja",
        draft: construirBorradorDesdeStepRecord(step, content.grupo_edad_id),
      });
    }
  }

  return items.sort((a, b) => a.stepOrder - b.stepOrder || a.ageGroupName.localeCompare(b.ageGroupName, "es"));
}

export function planificarCopiaFranjaCrecer(params: {
  sourceSteps: StepRecord[] | undefined;
  targetSteps: StepRecord[] | undefined;
  sourceAgeGroupId: string;
  targetAgeGroupId: string;
  pasosCatalog: Array<{ id: string; codigo: string; nombre: string }>;
  overwriteExisting: boolean;
}) {
  const { sourceSteps, targetSteps, sourceAgeGroupId, targetAgeGroupId, pasosCatalog, overwriteExisting } = params;
  if (!sourceSteps?.length || !sourceAgeGroupId || !targetAgeGroupId) return [];

  const plan: Array<{
    key: string;
    stepCode: string;
    stepName: string;
    stepTypeId: string;
    draft: CrecerDraft;
  }> = [];

  for (const pasoCatalogo of pasosCatalog) {
    const sourceStep = sourceSteps.find((s) => s.tipo_paso?.codigo === pasoCatalogo.codigo);
    const sourceContent = sourceStep?.contenidos?.find((c) => c.grupo_edad_id === sourceAgeGroupId);
    if (!esContenidoCrecerValido(sourceContent)) continue;

    if (!overwriteExisting) {
      const targetStep = targetSteps?.find((s) => s.tipo_paso?.codigo === pasoCatalogo.codigo);
      const targetContent = targetStep?.contenidos?.find((c) => c.grupo_edad_id === targetAgeGroupId);
      if (esContenidoCrecerValido(targetContent)) continue;
    }

    plan.push({
      key: crearClaveBorradorCrecer(targetAgeGroupId, pasoCatalogo.codigo),
      stepCode: pasoCatalogo.codigo,
      stepName: pasoCatalogo.nombre,
      stepTypeId: pasoCatalogo.id,
      draft: construirBorradorDesdeStepRecord(sourceStep, sourceAgeGroupId),
    });
  }

  return plan;
}

function crearBorradorServidor(
  stepsData: StepRecord[] | undefined,
  ageGroupId: string,
  stepCode: string,
): CrecerDraft {
  if (!ageGroupId || !stepCode) return crearBorradorVacio();
  const stepRecord = stepsData?.find((step) => step.tipo_paso?.codigo === stepCode);
  return construirBorradorDesdeStepRecord(stepRecord, ageGroupId);
}

function storageKey(themeId: string) {
  return `${DRAFT_STORAGE_PREFIX}:${themeId}`;
}

function isReflectionQuestion(value: unknown): value is ReflectionQuestion {
  if (!value || typeof value !== "object") return false;
  const question = value as Partial<ReflectionQuestion>;
  return typeof question.pregunta === "string" && typeof question.orden === "number";
}

function isCrecerDraft(value: unknown): value is CrecerDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<CrecerDraft>;

  return (
    typeof draft.title === "string" &&
    typeof draft.body === "string" &&
    typeof draft.shortInstruction === "string" &&
    (typeof draft.resourceId === "string" || draft.resourceId === null) &&
    (typeof draft.audioResourceId === "string" || draft.audioResourceId === null) &&
    Array.isArray(draft.questions) &&
    draft.questions.every(isReflectionQuestion)
  );
}

function leerBorradoresCrecer(themeId: string) {
  if (typeof window === "undefined") return {};

  try {
    const raw = window.sessionStorage.getItem(storageKey(themeId));
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).filter(([, draft]) => isCrecerDraft(draft)),
    ) as Record<string, CrecerDraft>;
  } catch {
    window.sessionStorage.removeItem(storageKey(themeId));
    return {};
  }
}

export function useThemeCrecerPage({
  themeId,
  initialAgeGroupId,
  initialStepCode,
}: UseThemeCrecerPageProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedAgeGroupId, setSelectedAgeGroupId] = useState(initialAgeGroupId ?? "");
  const [activeStepCode, setActiveStepCode] = useState(initialStepCode || "conectar");
  const [draftState, setDraftState] = useState<DraftState>(() => ({
    themeId,
    items: leerBorradoresCrecer(themeId),
  }));
  const [lastSavedKey, setLastSavedKey] = useState<string | null>(null);

  const themeQuery = useQuery({ queryKey: ["admin", "theme", themeId], queryFn: () => obtenerTemaAdmin(themeId) });
  const portadaQuery = useQuery({ queryKey: ["theme-portada", themeId], queryFn: () => obtenerUrlPortadaTema(themeId), enabled: Boolean(themeQuery.data?.portada_recurso_id), staleTime: 10 * 60 * 1000 });
  const stepsQuery = useQuery({ queryKey: ["admin", "theme", themeId, "steps"], queryFn: () => obtenerPasosAdmin(themeId) });
  const ageGroupsQuery = useQuery({ queryKey: ["catalog", "age-groups"], queryFn: obtenerGruposEdad, staleTime: 1000 * 60 * 60 });
  const crecerStepsQuery = useQuery({ queryKey: ["catalog", "crecer-steps"], queryFn: obtenerPasosCrecer, staleTime: 1000 * 60 * 60 });
  const mediaQuery = useQuery({ queryKey: ["admin", "media"], queryFn: obtenerRecursosMultimedia });

  const theme = themeQuery.data;
  const portadaUrl = portadaQuery.data?.url ?? theme?.portada_recurso?.url_publica ?? null;
  const estado = obtenerEstadoTema(theme?.estado ?? "borrador");
  const drafts = draftState.themeId === themeId ? draftState.items : {};

  useEffect(() => {
    if (draftState.themeId === themeId) return;
    setDraftState({ themeId, items: leerBorradoresCrecer(themeId) });
    setSelectedAgeGroupId("");
    setActiveStepCode("conectar");
    setLastSavedKey(null);
  }, [draftState.themeId, themeId]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const key = storageKey(draftState.themeId);
    if (Object.keys(draftState.items).length) {
      window.sessionStorage.setItem(key, JSON.stringify(draftState.items));
    } else {
      window.sessionStorage.removeItem(key);
    }
  }, [draftState]);

  const themeAgeGroups = useMemo(
    () => resolverFranjasDelTema(ageGroupsQuery.data, theme?.grupos_edad),
    [ageGroupsQuery.data, theme?.grupos_edad],
  );

  useEffect(() => {
    if (initialStepCode) {
      setActiveStepCode(initialStepCode);
    }
  }, [initialStepCode]);

  useEffect(() => {
    if (initialAgeGroupId && themeAgeGroups.some((g) => g.id === initialAgeGroupId)) {
      setSelectedAgeGroupId(initialAgeGroupId);
      return;
    }
    if (!themeAgeGroups.length || themeQuery.isLoading) return;
    if (!selectedAgeGroupId || !themeAgeGroups.some((g) => g.id === selectedAgeGroupId)) {
      setSelectedAgeGroupId(themeAgeGroups[0]!.id);
    }
  }, [initialAgeGroupId, selectedAgeGroupId, themeAgeGroups, themeQuery.isLoading]);

  useEffect(() => {
    if (!stepsQuery.data || draftState.themeId !== themeId) return;

    setDraftState((current) => {
      if (current.themeId !== themeId) return current;

      const reconciled = Object.fromEntries(
        Object.entries(current.items).filter(([key, draft]) => {
          const [ageGroupId, stepCode] = key.split(DRAFT_KEY_SEPARATOR);
          if (!ageGroupId || !stepCode) return false;
          const serverDraft = crearBorradorServidor(stepsQuery.data, ageGroupId, stepCode);
          return !sonBorradoresCrecerIguales(draft, serverDraft);
        }),
      );

      return Object.keys(reconciled).length === Object.keys(current.items).length
        ? current
        : { ...current, items: reconciled };
    });
  }, [draftState.themeId, stepsQuery.data, themeId]);

  const selectedAgeGroup = useMemo(
    () => themeAgeGroups.find((ageGroup) => ageGroup.id === selectedAgeGroupId) ?? themeAgeGroups[0] ?? null,
    [themeAgeGroups, selectedAgeGroupId],
  );
  const activeStep = crecerStepsQuery.data?.find((step) => step.codigo === activeStepCode);
  const activeStepRecord = useMemo(
    () => stepsQuery.data?.find((step) => step.tipo_paso?.codigo === activeStepCode) ?? null,
    [stepsQuery.data, activeStepCode],
  );
  const activeStepContent = useMemo(() => {
    if (!selectedAgeGroupId || !activeStepRecord) return null;
    return activeStepRecord.contenidos?.find((content) => content.grupo_edad_id === selectedAgeGroupId) ?? null;
  }, [activeStepRecord, selectedAgeGroupId]);

  const currentDraftKey = selectedAgeGroupId
    ? crearClaveBorradorCrecer(selectedAgeGroupId, activeStepCode)
    : "";
  const serverDraft = useMemo(
    () => crearBorradorServidor(stepsQuery.data, selectedAgeGroupId, activeStepCode),
    [activeStepCode, selectedAgeGroupId, stepsQuery.data],
  );
  const currentDraft = currentDraftKey && drafts[currentDraftKey]
    ? drafts[currentDraftKey]
    : serverDraft;

  const updateCurrentDraft = useCallback(
    (update: (draft: CrecerDraft) => CrecerDraft) => {
      if (!currentDraftKey) return;
      setLastSavedKey(null);

      setDraftState((current) => {
        const currentItems = current.themeId === themeId
          ? current.items
          : leerBorradoresCrecer(themeId);
        const baseDraft = currentItems[currentDraftKey] ?? serverDraft;
        const nextDraft = update(baseDraft);

        return {
          themeId,
          items: actualizarBorradoresCrecer(
            currentItems,
            currentDraftKey,
            nextDraft,
            serverDraft,
          ),
        };
      });
    },
    [currentDraftKey, serverDraft, themeId],
  );

  const setTitle = useCallback(
    (value: string) => updateCurrentDraft((draft) => ({ ...draft, title: value })),
    [updateCurrentDraft],
  );
  const setBody = useCallback(
    (value: string) => updateCurrentDraft((draft) => ({ ...draft, body: value })),
    [updateCurrentDraft],
  );
  const setShortInstruction = useCallback(
    (value: string) => updateCurrentDraft((draft) => ({ ...draft, shortInstruction: value })),
    [updateCurrentDraft],
  );
  const setResourceId = useCallback(
    (value: string | null) => updateCurrentDraft((draft) => ({ ...draft, resourceId: value })),
    [updateCurrentDraft],
  );
  const setAudioResourceId = useCallback(
    (value: string | null) => updateCurrentDraft((draft) => ({ ...draft, audioResourceId: value })),
    [updateCurrentDraft],
  );
  const setQuestions = useCallback(
    (value: ReflectionQuestion[]) =>
      updateCurrentDraft((draft) => ({
        ...draft,
        questions: value.map((question, index) => ({
          pregunta: question.pregunta,
          orden: index + 1,
        })),
      })),
    [updateCurrentDraft],
  );

  const unsavedDraftCount = Object.keys(drafts).length;
  const hasUnsavedChanges = unsavedDraftCount > 0;
  const isCurrentDirty = Boolean(currentDraftKey && drafts[currentDraftKey]);

  useBlocker({
    shouldBlockFn: async () => {
      if (!hasUnsavedChanges) return false;
      const label = unsavedDraftCount === 1
        ? "un borrador sin guardar"
        : `${unsavedDraftCount} borradores sin guardar`;
      const salir = await solicitarConfirmacion({
        titulo: "Cambios sin guardar en CRECER",
        mensaje: `Tienes ${label} en el Editor CRECER. ¿Deseas salir de todos modos? Los borradores se conservarán temporalmente en esta pestaña.`,
        textoConfirmar: "Salir del editor",
        textoCancelar: "Seguir editando",
        variante: "advertencia",
      });
      return !salir;
    },
    enableBeforeUnload: hasUnsavedChanges,
  });

  const persistirMomento = useCallback(
    async (stepTypeId: string, ageGroupId: string, draft: CrecerDraft) => {
      const validationError = validarContenidoCrecer(draft.title, draft.body);
      if (validationError) throw new Error(validationError);

      return guardarParlante(themeId, {
        tipo_paso_id: stepTypeId,
        grupo_edad_id: ageGroupId,
        titulo: draft.title.trim(),
        cuerpo: draft.body.trim(),
        instruccion_corta: draft.shortInstruction.trim() || undefined,
        recurso_id: draft.resourceId,
        recurso_audio_id: draft.audioResourceId,
        datos_extra: { formato: "markdown", actualizado_desde: "admin" },
        preguntas: draft.questions
          .filter((question) => question.pregunta.trim())
          .map((question, index) => ({ pregunta: question.pregunta.trim(), orden: index + 1 })),
      });
    },
    [themeId],
  );

  const saveMutation = useMutation({
    mutationFn: async ({ ageGroupId, stepCode, draft }: SaveDraftVariables) => {
      const stepType = crecerStepsQuery.data?.find((step) => step.codigo === stepCode);
      if (!stepType || !ageGroupId) throw new Error("Selecciona una franja y un paso");
      const resultado = await persistirMomento(stepType.id, ageGroupId, draft);
      if (!theme?.grupos_edad?.length) {
        await asegurarGrupoEdadEnTema(themeId, ageGroupId, theme?.grupos_edad);
      }
      return resultado;
    },
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "steps"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "studio"] }),
      ]);

      setDraftState((current) => {
        if (current.themeId !== themeId) return current;
        const latestDraft = current.items[variables.key];
        if (!latestDraft || !sonBorradoresCrecerIguales(latestDraft, variables.draft)) {
          return current;
        }

        const nextItems = { ...current.items };
        delete nextItems[variables.key];
        return { ...current, items: nextItems };
      });
      setLastSavedKey(variables.key);
      toast.success(`${variables.stepName} guardado`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo guardar el paso"),
  });

  const saveCurrentDraft = useCallback(() => {
    if (!currentDraftKey || !selectedAgeGroupId || !activeStep) {
      toast.error("Selecciona una edad y un momento");
      return;
    }
    if (!isCurrentDirty) {
      toast.info("No hay cambios nuevos para guardar");
      return;
    }

    saveMutation.mutate({
      key: currentDraftKey,
      ageGroupId: selectedAgeGroupId,
      stepCode: activeStepCode,
      stepName: activeStep.nombre,
      draft: currentDraft,
    });
  }, [activeStep, activeStepCode, currentDraft, currentDraftKey, isCurrentDirty, saveMutation, selectedAgeGroupId]);

  const saveCurrentDraftAsync = useCallback(async () => {
    if (!currentDraftKey || !selectedAgeGroupId || !activeStep) {
      throw new Error("Selecciona una edad y un momento");
    }
    if (!isCurrentDirty) return;

    await saveMutation.mutateAsync({
      key: currentDraftKey,
      ageGroupId: selectedAgeGroupId,
      stepCode: activeStepCode,
      stepName: activeStep.nombre,
      draft: currentDraft,
    });
  }, [activeStep, activeStepCode, currentDraft, currentDraftKey, isCurrentDirty, saveMutation, selectedAgeGroupId]);

  const uploadMutation = useMutation({
    mutationFn: async ({ file, type, metadata }: { file: File; type: "imagen" | "audio" | "video"; metadata: { titulo: string; textoAlternativo: string } }) => subirArchivo(file, type, metadata.textoAlternativo || undefined, metadata.titulo || undefined),
    onSuccess: async (resource, variables) => {
      if (variables.type === "audio") setAudioResourceId(resource.id); else setResourceId(resource.id);
      await queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
      toast.success("Recurso subido; guarda el paso para vincularlo");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo subir el recurso"),
  });

  const applyReusedMoment = useCallback(
    (sourceDraft: CrecerDraft, sourceLabel?: string) => {
      if (!currentDraftKey) {
        toast.error("Selecciona primero una franja de edad y un momento");
        return;
      }
      updateCurrentDraft((actual) => ({
        title: sourceDraft.title,
        body: sourceDraft.body,
        shortInstruction: sourceDraft.shortInstruction,
        resourceId: sourceDraft.resourceId,
        audioResourceId: sourceDraft.audioResourceId,
        questions:
          activeStepCode === "experimentar"
            ? sourceDraft.questions.map((q, idx) => ({ pregunta: q.pregunta, orden: idx + 1 }))
            : actual.questions,
      }));
      toast.success(
        sourceLabel
          ? `Contenido cargado desde ${sourceLabel}. Puedes adaptarlo y pulsar «Guardar este momento».`
          : "Contenido cargado en el editor. Adáptalo si deseas y guarda este momento.",
      );
    },
    [activeStepCode, currentDraftKey, updateCurrentDraft],
  );

  const copyAgeGroupMutation = useMutation({
    mutationFn: async ({
      sourceSteps,
      sourceAgeGroupId,
      overwriteExisting,
      sourceLabel,
    }: {
      sourceSteps: StepRecord[] | undefined;
      sourceAgeGroupId: string;
      overwriteExisting: boolean;
      sourceLabel: string;
    }) => {
      if (!selectedAgeGroupId) throw new Error("Selecciona la franja destino");
      const plan = planificarCopiaFranjaCrecer({
        sourceSteps,
        targetSteps: stepsQuery.data,
        sourceAgeGroupId,
        targetAgeGroupId: selectedAgeGroupId,
        pasosCatalog: crecerStepsQuery.data ?? [],
        overwriteExisting,
      });
      if (plan.length === 0) {
        return { copiedCount: 0, keys: [] as string[], sourceLabel };
      }

      for (const item of plan) {
        await persistirMomento(item.stepTypeId, selectedAgeGroupId, item.draft);
      }
      await asegurarGrupoEdadEnTema(themeId, selectedAgeGroupId, theme?.grupos_edad);
      return { copiedCount: plan.length, keys: plan.map((item) => item.key), sourceLabel };
    },
    onSuccess: async (resultado) => {
      if (resultado.copiedCount === 0) {
        toast.info("Los momentos de esta franja ya estaban completos; activa «Sobrescribir todos» si deseas reemplazarlos.");
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "steps"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "studio"] }),
      ]);
      setDraftState((current) => {
        if (current.themeId !== themeId) return current;
        const nextItems = { ...current.items };
        for (const key of resultado.keys) {
          delete nextItems[key];
        }
        return { ...current, items: nextItems };
      });
      toast.success(
        `Se ${resultado.copiedCount === 1 ? "copió 1 momento" : `copiaron ${resultado.copiedCount} momentos`} desde ${resultado.sourceLabel} hacia ${selectedAgeGroup?.nombre ?? "esta franja"}.`,
      );
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudieron copiar los momentos de la franja"),
  });

  const handleSubirImagenMarkdown = async (archivo: File) => {
    const url = await subirImagenMarkdown(archivo);
    await queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
    toast.success("Imagen subida e insertada en el contenido");
    return url;
  };

  const pasos = crecerStepsQuery.data ?? [];
  const totalPasos = pasos.length || 6;
  const pasosCompletos = pasos.filter((step) => selectedAgeGroupId && stepsQuery.data?.some((contentStep) => contentStep.tipo_paso?.codigo === step.codigo && contentStep.contenidos?.some((content) => content.grupo_edad_id === selectedAgeGroupId && esContenidoCrecerValido(content)))).length;
  const progreso = selectedAgeGroupId ? Math.round((pasosCompletos / totalPasos) * 100) : 0;
  const media = mediaQuery.data ?? [];
  const selectedResource = media.find((resource) => resource.id === currentDraft.resourceId) ?? null;
  const selectedAudio = media.find((resource) => resource.id === currentDraft.audioResourceId) ?? null;
  const isCurrentSaved = Boolean(
    currentDraftKey &&
    lastSavedKey === currentDraftKey &&
    !isCurrentDirty,
  );

  const hasDraftForStep = useCallback(
    (stepCode: string) => Boolean(
      selectedAgeGroupId && drafts[crearClaveBorradorCrecer(selectedAgeGroupId, stepCode)],
    ),
    [drafts, selectedAgeGroupId],
  );
  const hasDraftForAgeGroup = useCallback(
    (ageGroupId: string) =>
      Object.keys(drafts).some((key) => key.startsWith(`${ageGroupId}${DRAFT_KEY_SEPARATOR}`)),
    [drafts],
  );
  const hasDraftForCell = useCallback(
    (ageGroupId: string, stepCode: string) => Boolean(drafts[crearClaveBorradorCrecer(ageGroupId, stepCode)]),
    [drafts],
  );

  return {
    theme, themeAgeGroups, portadaUrl, estado, selectedAgeGroup, activeStep, activeStepContent, pasos, totalPasos, pasosCompletos, progreso,
    selectedAgeGroupId, setSelectedAgeGroupId, activeStepCode, setActiveStepCode,
    title: currentDraft.title, setTitle,
    body: currentDraft.body, setBody,
    shortInstruction: currentDraft.shortInstruction, setShortInstruction,
    resourceId: currentDraft.resourceId, setResourceId,
    audioResourceId: currentDraft.audioResourceId, setAudioResourceId,
    questions: currentDraft.questions, setQuestions,
    selectedResource, selectedAudio, media,
    themeQuery, portadaQuery, stepsQuery, ageGroupsQuery, crecerStepsQuery, mediaQuery, saveMutation, uploadMutation, copyAgeGroupMutation,
    handleSubirImagenMarkdown, saveCurrentDraft, saveCurrentDraftAsync, applyReusedMoment,
    isCurrentDirty, isCurrentSaved, hasUnsavedChanges, unsavedDraftCount,
    hasDraftForStep, hasDraftForAgeGroup, hasDraftForCell,
    handleBack: () => navigate({ to: "/admin/temas/$themeId/detalle", params: { themeId } }),
  };
}

export function isVisualMedia(resource: RecursoMultimedia) { return resource.tipo === "imagen" || resource.tipo === "video"; }
