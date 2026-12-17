import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { solicitarConfirmacion } from "../componentes/ui/dialogo-confirmacion-global";

import {
  asegurarGrupoEdadEnTema,
  crearActividad,
  duplicarActividad,
  eliminarActividad,
  obtenerActividadAdmin,
  obtenerActividadesAdmin,
  obtenerEstudioTemaAdmin,
  obtenerPasosAdmin,
  obtenerTemaAdmin,
  reordenarActividades,
  type ActividadAdmin,
} from "../features/admin/admin.api";
import { ThemeWorkflowStepper } from "../features/admin/componentes/temas/theme-workflow-stepper";
import { AdminSelect } from "../features/admin/componentes/admin-select";
import {
  actualizarGrupoEdadDelBorrador,
  defaultOptions,
  emptyDraft,
  esObjetoPlano,
  tieneContenidoEnBorrador,
  type ActivityDraft,
} from "../features/admin/types";
import {
  resolverPasoTemaParaActividad,
  useThemeActivitiesMutation,
} from "../features/admin/hooks/use-theme-activities";
import {
  obtenerGruposEdad,
  obtenerPasosCrecer,
  obtenerTiposActividad,
} from "../features/catalog/catalog.api";
import { obtenerRecursosMultimedia, subirArchivo } from "../features/media/media.api";
import {
  esCodigoCuestionario,
  normalizarConfiguracionActividad,
  prepararOpcionesYConfiguracionActividad,
  sincronizarOpcionesCuestionario,
} from "@/features/admin/componentes/temas/activity-configuration";
import {
  MethodologyActivitiesPanel,
  resolverFranjasDelTema,
  type AddMethodologyActivityParams,
} from "@/features/admin/componentes/temas";
import {
  ActivityEditorWorkspace,
  type ActivityEditorTab,
} from "@/features/admin/componentes/temas/activity-editor-workspace";
import "./admin-activities-studio.css";

type ActivityRouteSearch = {
  form?: "nueva" | "editar";
  actividadId?: string;
  tab?: ActivityEditorTab;
  pasoCodigo?: string;
  tipoCodigo?: string;
  grupoEdadId?: string;
  origen?: "crecer";
  retornoPaso?: string;
};

export const Route = createFileRoute("/admin/temas/$themeId/activities")({
  component: AdminThemeActivitiesPage,
  validateSearch: (search: Record<string, unknown>): ActivityRouteSearch => ({
    form: search.form === "nueva" || search.form === "editar" ? search.form : undefined,
    actividadId: typeof search.actividadId === "string" ? search.actividadId : undefined,
    tab: isEditorTab(search.tab) ? search.tab : undefined,
    pasoCodigo: typeof search.pasoCodigo === "string" && search.pasoCodigo ? search.pasoCodigo : undefined,
    tipoCodigo: typeof search.tipoCodigo === "string" && search.tipoCodigo ? search.tipoCodigo : undefined,
    grupoEdadId: typeof search.grupoEdadId === "string" && search.grupoEdadId ? search.grupoEdadId : undefined,
    origen: search.origen === "crecer" ? "crecer" : undefined,
    retornoPaso: typeof search.retornoPaso === "string" && search.retornoPaso ? search.retornoPaso : undefined,
  }),
});

function AdminThemeActivitiesPage() {
  const { themeId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const [selectedAge, setSelectedAge] = useState("");
  const [draft, setDraft] = useState<ActivityDraft>(emptyDraft);
  const [configText, setConfigText] = useState("{}");
  const [isDirty, setIsDirty] = useState(false);
  const [showReuseDialog, setShowReuseDialog] = useState(false);
  const [reuseSearch, setReuseSearch] = useState("");
  const [reuseTypeCode, setReuseTypeCode] = useState("");
  const [reuseTargetStepId, setReuseTargetStepId] = useState("");
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const newFormInitKeyRef = useRef<string | null>(null);
  const pendingTemplateRef = useRef<ActivityDraft | null>(null);
  const editFormInitializedId = useRef<string | null>(null);
  const ageSelectedByUser = useRef(false);

  const themeQuery = useQuery({
    queryKey: ["admin", "theme", themeId],
    queryFn: () => obtenerTemaAdmin(themeId),
  });
  const estudioQuery = useQuery({
    queryKey: ["admin", "theme", themeId, "studio"],
    queryFn: () => obtenerEstudioTemaAdmin(themeId),
  });
  const groupsQuery = useQuery({
    queryKey: ["catalog", "age-groups"],
    queryFn: obtenerGruposEdad,
    staleTime: 1000 * 60 * 60,
  });
  const typesQuery = useQuery({
    queryKey: ["catalog", "activity-types"],
    queryFn: obtenerTiposActividad,
    staleTime: 1000 * 60 * 60,
  });
  const mediaQuery = useQuery({
    queryKey: ["admin", "media"],
    queryFn: obtenerRecursosMultimedia,
  });
  const stepsQuery = useQuery({
    queryKey: ["admin", "theme", themeId, "steps"],
    queryFn: () => obtenerPasosAdmin(themeId),
  });
  const crecerStepsQuery = useQuery({
    queryKey: ["catalog", "crecer-steps"],
    queryFn: obtenerPasosCrecer,
    staleTime: 1000 * 60 * 60,
  });
  const reusableActivitiesQuery = useQuery({
    queryKey: ["admin", "activities", "reusable"],
    queryFn: () => obtenerActividadesAdmin({ limit: 500 }),
    enabled: showReuseDialog,
  });
  const activitiesQuery = useQuery({
    queryKey: ["admin", "theme", themeId, "activities", selectedAge],
    queryFn: () =>
      obtenerActividadesAdmin({
        tema_id: themeId,
        grupo_edad_id: selectedAge || undefined,
        limit: 500,
      }),
  });
  const editQuery = useQuery({
    queryKey: ["admin", "activity", search.actividadId],
    queryFn: () => obtenerActividadAdmin(search.actividadId!),
    enabled: search.form === "editar" && Boolean(search.actividadId),
  });

  const allowedGroups = useMemo(() => {
    const gruposTema = themeQuery.data?.grupos_edad?.length
      ? themeQuery.data.grupos_edad
      : estudioQuery.data?.tema?.grupos_edad;
    return resolverFranjasDelTema(groupsQuery.data, gruposTema);
  }, [estudioQuery.data?.tema?.grupos_edad, groupsQuery.data, themeQuery.data?.grupos_edad]);

  const combinedSteps = useMemo(() => {
    const existing = stepsQuery.data ?? [];
    const catalog = [...(crecerStepsQuery.data ?? [])].sort((a, b) => a.orden - b.orden);
    if (!catalog.length) return existing;
    return catalog.map((tipo) => {
      const match = existing.find(
        (step) => step.tipo_paso?.id === tipo.id || step.tipo_paso?.codigo === tipo.codigo,
      );
      if (match) return match;
      return {
        id: `crecer:${tipo.id}`,
        tema_id: themeId,
        tipo_paso_id: tipo.id,
        orden: tipo.orden,
        obligatorio: true,
        tipo_paso: {
          id: tipo.id,
          codigo: tipo.codigo,
          nombre: tipo.nombre,
          descripcion: tipo.descripcion ?? null,
          orden: tipo.orden,
          color_hex: tipo.color_hex ?? null,
        },
        contenidos: [],
        preguntas: [],
      };
    });
  }, [crecerStepsQuery.data, stepsQuery.data, themeId]);

  useEffect(() => {
    if (!reuseTargetStepId && combinedSteps.length > 0) {
      setReuseTargetStepId(combinedSteps[0]!.id);
    }
  }, [combinedSteps, reuseTargetStepId]);

  const activityCountsByAge = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const act of estudioQuery.data?.actividades ?? []) {
      if (act.grupo_edad_id) {
        counts[act.grupo_edad_id] = (counts[act.grupo_edad_id] ?? 0) + 1;
      }
    }
    return counts;
  }, [estudioQuery.data?.actividades]);

  useEffect(() => {
    if (!allowedGroups.length || themeQuery.isLoading) return;
    if (search.grupoEdadId && allowedGroups.some((g) => g.id === search.grupoEdadId)) {
      if (selectedAge !== search.grupoEdadId) {
        ageSelectedByUser.current = true;
        setSelectedAge(search.grupoEdadId);
      }
      return;
    }
    if (selectedAge && !allowedGroups.some((g) => g.id === selectedAge)) {
      ageSelectedByUser.current = false;
      setSelectedAge(allowedGroups[0]!.id);
      return;
    }
    if (ageSelectedByUser.current || search.form === "editar") return;
    const includedIds = new Set(themeQuery.data?.grupos_edad?.map((g) => g.id) ?? []);
    const groupWithActivities = allowedGroups.find((group) => (activityCountsByAge[group.id] ?? 0) > 0);
    const defaultIncluded = allowedGroups.find((group) => includedIds.has(group.id));
    if (!selectedAge) {
      setSelectedAge((groupWithActivities ?? defaultIncluded ?? allowedGroups[0])?.id ?? "");
      return;
    }
    if ((activityCountsByAge[selectedAge] ?? 0) === 0 && groupWithActivities) {
      setSelectedAge(groupWithActivities.id);
    }
  }, [activityCountsByAge, allowedGroups, search.form, search.grupoEdadId, selectedAge, themeQuery.data?.grupos_edad, themeQuery.isLoading]);

  useEffect(() => {
    if (search.form !== "nueva") {
      newFormInitKeyRef.current = null;
      return;
    }
    const effectiveAge =
      search.grupoEdadId ||
      selectedAge ||
      allowedGroups[0]?.id ||
      groupsQuery.data?.[0]?.id ||
      "";
    if (!effectiveAge || !combinedSteps.length || !typesQuery.data?.length) return;

    const initKey = `${search.pasoCodigo ?? ""}|${search.tipoCodigo ?? ""}|${search.grupoEdadId ?? ""}`;
    if (newFormInitKeyRef.current === initKey && !pendingTemplateRef.current) return;

    if (pendingTemplateRef.current) {
      const template = pendingTemplateRef.current;
      pendingTemplateRef.current = null;
      setDraft(template);
      setConfigText(JSON.stringify(template.configuracion, null, 2));
      setIsDirty(true);
      newFormInitKeyRef.current = initKey;
      return;
    }

    const matchedType =
      (search.tipoCodigo
        ? typesQuery.data.find((t) => t.codigo.toLowerCase() === search.tipoCodigo?.toLowerCase())
        : undefined) ?? typesQuery.data[0];
    const matchedStep =
      (search.pasoCodigo
        ? combinedSteps.find(
            (s) => s.tipo_paso?.codigo?.toLowerCase() === search.pasoCodigo?.toLowerCase(),
          )
        : undefined) ?? combinedSteps[0];
    const targetAge =
      search.grupoEdadId && allowedGroups.some((g) => g.id === search.grupoEdadId)
        ? search.grupoEdadId
        : effectiveAge;

    const baseOptions = defaultOptions.map((option) => ({ ...option }));
    const initialConfig = normalizarConfiguracionActividad(matchedType?.codigo ?? "", {}, baseOptions);
    setDraft({
      ...emptyDraft,
      grupo_edad_id: targetAge,
      paso_id: matchedStep?.id ?? "",
      tipo_actividad_id: matchedType?.id ?? "",
      configuracion: initialConfig,
      opciones: baseOptions,
    });
    setConfigText(JSON.stringify(initialConfig, null, 2));
    setIsDirty(false);
    newFormInitKeyRef.current = initKey;
  }, [allowedGroups, combinedSteps, groupsQuery.data, search.form, search.grupoEdadId, search.pasoCodigo, search.tipoCodigo, selectedAge, typesQuery.data]);

  useEffect(() => {
    if (search.form !== "editar") {
      editFormInitializedId.current = null;
      return;
    }
    const activity = editQuery.data;
    if (!activity) return;
    if (editFormInitializedId.current === activity.id) return;

    const opcionesServidor = [...(activity.opciones ?? [])].sort(
      (a, b) => Number(a.orden ?? 0) - Number(b.orden ?? 0),
    );
    const opcionesRaw = opcionesServidor.length
      ? opcionesServidor.map((option, index) => ({
          etiqueta: option.etiqueta ?? String.fromCharCode(65 + index),
          texto: option.texto,
          correcta: option.correcta,
          orden: option.orden || index + 1,
        }))
      : defaultOptions.map((option) => ({ ...option }));

    const codigoActividad =
      activity.tipo_actividad?.codigo ??
      typesQuery.data?.find((item) => item.id === activity.tipo_actividad_id)?.codigo ??
      "";

    const sincronizado = esCodigoCuestionario(codigoActividad)
      ? sincronizarOpcionesCuestionario(activity.configuracion ?? {}, opcionesRaw, {
          preferirOpcionesBorrador: opcionesServidor.some((o) => o.texto.trim().length > 0),
        })
      : {
          configuracion: normalizarConfiguracionActividad(
            codigoActividad,
            activity.configuracion ?? {},
            opcionesRaw,
          ),
          opciones: opcionesRaw,
        };

    const nextDraft: ActivityDraft = {
      paso_id: activity.paso_id ?? "",
      grupo_edad_id: activity.grupo_edad_id,
      tipo_actividad_id: activity.tipo_actividad_id,
      titulo: activity.titulo,
      consigna: activity.consigna,
      retroalimentacion: activity.retroalimentacion ?? "",
      xp_recompensa: activity.xp_recompensa,
      limite_tiempo_seg: activity.limite_tiempo_seg,
      dificultad: (activity.dificultad as ActivityDraft["dificultad"]) ?? "facil",
      obligatorio: activity.obligatorio,
      configuracion: sincronizado.configuracion,
      opciones: sincronizado.opciones,
    };

    editFormInitializedId.current = activity.id;
    ageSelectedByUser.current = true;
    setSelectedAge(activity.grupo_edad_id);
    setDraft(nextDraft);
    setConfigText(JSON.stringify(nextDraft.configuracion, null, 2));
    setIsDirty(false);
  }, [editQuery.data, search.form, typesQuery.data]);

  useEffect(() => {
    if (!isDirty) return;
    const preventClose = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventClose);
    return () => window.removeEventListener("beforeunload", preventClose);
  }, [isDirty]);

  const isFormOpen = search.form === "nueva" || search.form === "editar";
  const selectedType = typesQuery.data?.find((type) => type.id === draft.tipo_actividad_id);
  const activities = useMemo(
    () => [...(activitiesQuery.data?.actividades ?? [])].sort((a, b) => a.orden - b.orden),
    [activitiesQuery.data],
  );

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "activities"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "steps"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "theme", themeId, "studio"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "themes"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "activities"] }),
      ...(search.actividadId
        ? [queryClient.invalidateQueries({ queryKey: ["admin", "activity", search.actividadId] })]
        : []),
    ]);
  };

  const navegarRetornoCrecer = () => {
    const pasoDestino =
      search.retornoPaso ||
      combinedSteps.find((s) => s.id === draft.paso_id)?.tipo_paso?.codigo ||
      search.pasoCodigo ||
      undefined;
    navigate({
      to: "/admin/temas/$themeId/crecer",
      params: { themeId },
      search: {
        grupoEdadId: draft.grupo_edad_id || search.grupoEdadId || selectedAge || undefined,
        paso: pasoDestino,
      },
    });
  };

  const closeForm = async (force = false) => {
    if (
      !force &&
      isDirty &&
      !(await solicitarConfirmacion({
        titulo: "Cambios sin guardar",
        mensaje: "Hay cambios sin guardar. ¿Descartarlos y cerrar el editor?",
        textoConfirmar: "Descartar",
        textoCancelar: "Seguir editando",
        variante: "advertencia",
      }))
    ) {
      return;
    }
    setIsDirty(false);
    if (search.origen === "crecer") {
      navegarRetornoCrecer();
      return;
    }
    navigate({
      to: "/admin/temas/$themeId/activities",
      params: { themeId },
      search: {},
    });
  };

  const goBack = async () => {
    if (
      isFormOpen &&
      isDirty &&
      !(await solicitarConfirmacion({
        titulo: "Cambios sin guardar",
        mensaje: "Hay cambios sin guardar. ¿Descartarlos y volver al tema?",
        textoConfirmar: "Descartar y volver",
        textoCancelar: "Seguir editando",
        variante: "advertencia",
      }))
    ) {
      return;
    }
    setIsDirty(false);
    if (search.origen === "crecer") {
      navegarRetornoCrecer();
      return;
    }
    navigate({ to: "/admin/temas/$themeId/detalle", params: { themeId } });
  };

  const openNew = (params?: AddMethodologyActivityParams) => {
    newFormInitKeyRef.current = null;
    const tieneFaseYTipo = Boolean(params?.pasoCodigo && params?.tipoCodigo);
    const grupoDestino = selectedAge || allowedGroups[0]?.id || undefined;
    navigate({
      to: "/admin/temas/$themeId/activities",
      params: { themeId },
      search: {
        form: "nueva",
        tab: tieneFaseYTipo ? "contenido" : "contexto",
        pasoCodigo: params?.pasoCodigo,
        tipoCodigo: params?.tipoCodigo,
        grupoEdadId: grupoDestino,
      },
    });
  };

  const openEdit = (activityId: string, tab: ActivityEditorTab = "contexto") => {
    navigate({
      to: "/admin/temas/$themeId/activities",
      params: { themeId },
      search: { form: "editar", actividadId: activityId, tab },
    });
  };

  const changeAgeContext = async (groupId: string) => {
    if (
      search.form === "nueva" &&
      groupId !== selectedAge &&
      (tieneContenidoEnBorrador(draft) || configText.trim() !== "{}") &&
      !(await solicitarConfirmacion({
        titulo: "Cambiar franja de edad",
        mensaje: "El borrador conservará su contenido y cambiará de franja. ¿Continuar?",
        textoConfirmar: "Cambiar franja",
        variante: "advertencia",
      }))
    ) {
      return;
    }

    ageSelectedByUser.current = true;
    setSelectedAge(groupId);
    if (search.form === "nueva") {
      setDraft((current) => actualizarGrupoEdadDelBorrador(current, groupId));
      setIsDirty(true);
    }
  };

  const updateDraft = (nextDraft: ActivityDraft) => {
    setDraft(nextDraft);
    if (nextDraft.grupo_edad_id) setSelectedAge(nextDraft.grupo_edad_id);
    setIsDirty(true);
  };

  const updateConfigText = (value: string) => {
    setConfigText(value);
    try {
      const parsed = JSON.parse(value) as unknown;
      if (esObjetoPlano(parsed)) {
        setDraft((current) => ({ ...current, configuracion: parsed }));
      }
    } catch {
      // El editor conserva el último JSON válido mientras el usuario termina de escribir.
    }
    setIsDirty(true);
  };

  const changeType = async (typeId: string) => {
    if (typeId === draft.tipo_actividad_id) return;
    const hasTypeData = Object.keys(draft.configuracion).length > 0 || draft.opciones.some((option) => option.texto.trim());
    if (
      hasTypeData &&
      !(await solicitarConfirmacion({
        titulo: "Cambiar tipo de actividad",
        mensaje: "Cambiar el tipo reiniciará la mecánica y sus opciones. ¿Continuar?",
        textoConfirmar: "Cambiar tipo",
        variante: "advertencia",
      }))
    ) {
      return;
    }

    const type = typesQuery.data?.find((item) => item.id === typeId);
    const baseOptions = defaultOptions.map((option) => ({ ...option }));
    const nextConfig = normalizarConfiguracionActividad(type?.codigo ?? "", {}, baseOptions);
    updateDraft({
      ...draft,
      tipo_actividad_id: typeId,
      configuracion: nextConfig,
      opciones: baseOptions,
    });
    setConfigText(JSON.stringify(nextConfig, null, 2));
  };

  const pasoSeleccionado = combinedSteps.find((step) => step.id === draft.paso_id);

  const saveMutation = useThemeActivitiesMutation({
    themeId,
    draft,
    configText,
    codigoTipoActividad: selectedType?.codigo ?? "",
    pasoNombreSeleccionado: pasoSeleccionado?.tipo_paso?.nombre,
    ordenActual: search.form === "editar"
      ? activities.find((activity) => activity.id === search.actividadId)?.orden ?? activities.length
      : activities.length,
    esModoEditar: search.form === "editar",
    actividadId: search.actividadId,
    gruposTemaActuales: themeQuery.data?.grupos_edad,
  });

  const reusableActivities = useMemo(() => {
    const lista = reusableActivitiesQuery.data?.actividades ?? [];
    const q = reuseSearch.trim().toLocaleLowerCase("es");
    return lista.filter((act) => {
      if (reuseTypeCode && act.tipo_actividad?.codigo !== reuseTypeCode) return false;
      if (!q) return true;
      return (
        act.titulo.toLocaleLowerCase("es").includes(q) ||
        act.consigna.toLocaleLowerCase("es").includes(q) ||
        (act.tema?.titulo ?? "").toLocaleLowerCase("es").includes(q)
      );
    });
  }, [reusableActivitiesQuery.data?.actividades, reuseSearch, reuseTypeCode]);

  const usarComoPlantilla = (source: ActividadAdmin) => {
    const codigo =
      source.tipo_actividad?.codigo ??
      typesQuery.data?.find((t) => t.id === source.tipo_actividad_id)?.codigo ??
      "";
    const { configuracion, opciones } = prepararOpcionesYConfiguracionActividad(
      codigo,
      source.configuracion ?? {},
      source.opciones ?? [],
    );

    pendingTemplateRef.current = {
      paso_id: reuseTargetStepId || combinedSteps[0]?.id || "",
      grupo_edad_id: selectedAge || allowedGroups[0]?.id || "",
      tipo_actividad_id: source.tipo_actividad_id,
      titulo: source.titulo,
      consigna: source.consigna,
      retroalimentacion: source.retroalimentacion ?? "",
      xp_recompensa: source.xp_recompensa,
      limite_tiempo_seg: source.limite_tiempo_seg,
      dificultad: (source.dificultad as ActivityDraft["dificultad"]) ?? "facil",
      obligatorio: source.obligatorio,
      configuracion,
      opciones: opciones.length ? opciones : defaultOptions.map((o) => ({ ...o })),
    };
    setShowReuseDialog(false);
    navigate({
      to: "/admin/temas/$themeId/activities",
      params: { themeId },
      search: { form: "nueva", tab: "contenido" },
    });
  };

  const copiarDirectoDesdeBiblioteca = async (source: ActividadAdmin) => {
    const grupoDestino = selectedAge || allowedGroups[0]?.id;
    const pasoDestino = reuseTargetStepId || combinedSteps[0]?.id;
    if (!grupoDestino || !pasoDestino) {
      toast.error("Selecciona primero una franja de edad y un momento CRECER.");
      return;
    }

    try {
      setCopyingId(source.id);
      const pasoObjetivo = combinedSteps.find((s) => s.id === pasoDestino);
      const pasoIdResuelto = await resolverPasoTemaParaActividad({
        themeId,
        pasoIdSeleccionado: pasoDestino,
        grupoEdadId: grupoDestino,
        pasoNombre: pasoObjetivo?.tipo_paso?.nombre,
      });

      const codigo =
        source.tipo_actividad?.codigo ??
        typesQuery.data?.find((t) => t.id === source.tipo_actividad_id)?.codigo ??
        "";
      const { configuracion, opciones } = prepararOpcionesYConfiguracionActividad(
        codigo,
        source.configuracion ?? {},
        source.opciones ?? [],
      );

      await crearActividad({
        tema_id: themeId,
        paso_id: pasoIdResuelto,
        grupo_edad_id: grupoDestino,
        tipo_actividad_id: source.tipo_actividad_id,
        titulo: source.titulo,
        consigna: source.consigna,
        retroalimentacion: source.retroalimentacion ?? undefined,
        orden: activities.length + 1,
        xp_recompensa: source.xp_recompensa,
        limite_tiempo_seg: source.limite_tiempo_seg,
        dificultad: (source.dificultad as ActivityDraft["dificultad"]) ?? "facil",
        obligatorio: source.obligatorio,
        configuracion,
        opciones,
      });

      if (!themeQuery.data?.grupos_edad?.length) {
        await asegurarGrupoEdadEnTema(themeId, grupoDestino, themeQuery.data?.grupos_edad);
      }
      await invalidate();
      setShowReuseDialog(false);
      toast.success(`“${source.titulo}” se copió a esta franja`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo copiar la actividad");
    } finally {
      setCopyingId(null);
    }
  };

  const handleSave = async () => {
    await saveMutation.mutateAsync();
    await invalidate();
    if (search.origen === "crecer") {
      setIsDirty(false);
      toast.success("Actividad guardada. Continúa editando tu momento CRECER.");
      navegarRetornoCrecer();
      return;
    }
    await closeForm(true);
  };

  const deleteMutation = useMutation({
    mutationFn: eliminarActividad,
    onSuccess: async () => {
      await invalidate();
      toast.success("Actividad eliminada");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo eliminar"),
  });
  const duplicateMutation = useMutation({
    mutationFn: duplicarActividad,
    onSuccess: async () => {
      await invalidate();
      toast.success("Actividad duplicada");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo duplicar"),
  });
  const reorderMutation = useMutation({
    mutationFn: (ids: string[]) => reordenarActividades(themeId, ids),
    onSuccess: invalidate,
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo reordenar"),
  });
  const uploadMutation = useMutation({
    mutationFn: async ({ file, key, type }: { file: File; key: string; type: "imagen" | "audio" | "video" }) => ({
      key,
      resource: await subirArchivo(file, type, `${draft.titulo || "Actividad"} - ${key}`),
    }),
    onSuccess: ({ key, resource }: { key: string; resource: Awaited<ReturnType<typeof subirArchivo>> }) => {
      queryClient.setQueryData<Awaited<ReturnType<typeof obtenerRecursosMultimedia>>>(
        ["admin", "media"],
        (prev) => (prev ? [resource, ...prev.filter((item) => item.id !== resource.id)] : [resource]),
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "media"] });
      const urlGuardable =
        resource.id && !resource.id.startsWith("00000000-")
          ? `/media/${resource.id}/url`
          : resource.url_publica;
      setDraft((current) => {
        const merged = {
          ...current.configuracion,
          [key]: urlGuardable,
          [`${key}_recurso_id`]: resource.id,
        };
        const nextConfig = normalizarConfiguracionActividad(
          selectedType?.codigo ?? "",
          merged,
          current.opciones,
        );
        setConfigText(JSON.stringify(nextConfig, null, 2));
        return { ...current, configuracion: nextConfig };
      });
      setIsDirty(true);
      toast.success("Recurso agregado");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo subir el recurso"),
  });

  const moveActivity = (activityId: string, direction: -1 | 1) => {
    const index = activities.findIndex((activity) => activity.id === activityId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= activities.length) return;
    const ids = activities.map((activity) => activity.id);
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorderMutation.mutate(ids);
  };

  if (themeQuery.isLoading || groupsQuery.isLoading || typesQuery.isLoading || stepsQuery.isLoading) {
    return <div className="admin-activity-loading"><Loader2 className="animate-spin" /><span>Preparando el estudio de actividades…</span></div>;
  }

  if (themeQuery.isError || !themeQuery.data) {
    return <div className="admin-activity-error"><strong>No se pudo abrir el tema</strong><button type="button" onClick={goBack}>Volver</button></div>;
  }

  return (
    <div className="admin-activity-studio-page">
      <header className="admin-activity-studio-hero">
        <div className="admin-activity-studio-hero__title">
          <button type="button" className="admin-icon-button" onClick={() => void goBack()} aria-label="Volver al resumen del tema"><ArrowLeft size={18} /></button>
          <div>
            <span className="admin-eyebrow">Paso 4 de 5 · Actividades interactivas</span>
            <h1>Actividades del tema</h1>
            <p><strong>{themeQuery.data.titulo}</strong> · administra el listado por fase CRECER, edita o agrega actividades.</p>
          </div>
        </div>
      </header>

      <ThemeWorkflowStepper
        currentStep={4}
        themeId={themeId}
        themeEstado={themeQuery.data.estado}
        completitud={estudioQuery.data?.completitud}
      />

      {isFormOpen ? (
        editQuery.isLoading ? (
          <div className="admin-activity-loading"><Loader2 className="animate-spin" /><span>Cargando actividad…</span></div>
        ) : (
          <ActivityEditorWorkspace
            draft={draft}
            onChange={updateDraft}
            configText={configText}
            onConfigTextChange={updateConfigText}
            steps={combinedSteps}
            groups={allowedGroups}
            types={typesQuery.data ?? []}
            resources={mediaQuery.data ?? []}
            selectedTypeCode={selectedType?.codigo ?? ""}
            tab={search.tab ?? "contexto"}
            onTabChange={(tab) =>
              navigate({
                to: "/admin/temas/$themeId/activities",
                params: { themeId },
                search: { ...search, tab },
              })
            }
            onTypeChange={(id) => void changeType(id)}
            onUpload={(file, key, type) => uploadMutation.mutate({ file, key, type })}
            uploading={uploadMutation.isPending}
            saving={saveMutation.isPending}
            dirty={isDirty}
            isEditMode={search.form === "editar"}
            closeLabel={search.origen === "crecer" ? "Volver al momento CRECER" : "Cerrar editor"}
            onSave={handleSave}
            onClose={() => void closeForm()}
          />
        )
      ) : (
        <>
          {allowedGroups.length === 1 ? (
            <section className="admin-age-switcher" aria-label="Franja de edad del tema">
              <div>
                <span className="admin-eyebrow">Franja definida en Paso 1</span>
                <strong>
                  {allowedGroups[0]!.nombre} · {activityCountsByAge[allowedGroups[0]!.id] ?? activities.length}{" "}
                  {(activityCountsByAge[allowedGroups[0]!.id] ?? activities.length) === 1 ? "actividad" : "actividades"}
                </strong>
              </div>
              <button
                type="button"
                className="text-xs font-bold text-violet-600 hover:underline dark:text-violet-300"
                onClick={() =>
                  navigate({
                    to: "/admin/temas/$themeId/edit",
                    params: { themeId },
                    search: { tab: "general" },
                  })
                }
              >
                Cambiar franja en Paso 1
              </button>
            </section>
          ) : (
            <section className="admin-age-switcher" aria-label="Franja de edad">
              <div>
                <span className="admin-eyebrow">Franjas elegidas en Paso 1</span>
                <strong>Contenido independiente por audiencia</strong>
              </div>
              <div className="admin-age-switcher__options">
                {allowedGroups.map((group) => {
                  const count = activityCountsByAge[group.id] ?? 0;
                  return (
                    <button key={group.id} type="button" onClick={() => void changeAgeContext(group.id)} className={selectedAge === group.id ? "admin-age-switcher__option--active" : ""}>
                      <span>{group.nombre}</span>
                      <small>{count} {count === 1 ? "actividad" : "actividades"} · {selectedAge === group.id ? "Editando" : "Ver secuencia"}</small>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {activitiesQuery.isLoading ? (
            <div className="admin-activity-loading"><Loader2 className="animate-spin" /><span>Cargando actividades por fase…</span></div>
          ) : (
            <MethodologyActivitiesPanel
              steps={combinedSteps}
              activities={activities}
              activityTypes={typesQuery.data ?? []}
              ageGroupName={allowedGroups.find((g) => g.id === selectedAge)?.nombre ?? null}
              onAddActivity={(params) => openNew(params)}
              onEditActivity={(id) => openEdit(id)}
              onPreviewActivity={(id) => openEdit(id, "preview")}
              onDuplicateActivity={(id) => duplicateMutation.mutate(id)}
              onDeleteActivity={async (activity) => {
                if (
                  await solicitarConfirmacion({
                    titulo: "Eliminar actividad",
                    mensaje: `¿Eliminar “${activity.titulo}”? Esta acción no se puede deshacer.`,
                    textoConfirmar: "Eliminar",
                    variante: "peligro",
                  })
                ) {
                  deleteMutation.mutate(activity.id);
                }
              }}
              onMoveActivity={moveActivity}
              onOpenReuse={() => setShowReuseDialog(true)}
            />
          )}

          <div className="admin-step-footer-bar">
            <button
              type="button"
              className="admin-secondary-button"
              onClick={() => navigate({ to: "/admin/temas/$themeId/crecer", params: { themeId } })}
            >
              <ArrowLeft size={16} /> Paso anterior: Enseñanza CRECER
            </button>
            <button
              type="button"
              className="admin-primary-button"
              onClick={() => {
                const totalActs = estudioQuery.data?.completitud?.estadisticas?.actividades ?? activities.length;
                if (totalActs === 0 && activities.length === 0) {
                  toast.error("Crea al menos una actividad antes de continuar al Paso 5.");
                  return;
                }
                navigate({
                  to: "/admin/temas/$themeId/edit",
                  params: { themeId },
                  search: { tab: "publicacion" },
                });
              }}
            >
              Continuar al Paso 5: Revisar y publicar <ArrowRight size={17} />
            </button>
          </div>
        </>
      )}

      {showReuseDialog ? (
        <div
          className="activity-theme-picker-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setShowReuseDialog(false);
          }}
        >
          <section className="activity-theme-picker max-w-2xl w-full" role="dialog" aria-modal="true" aria-labelledby="reuse-activity-title">
            <header>
              <div>
                <span className="admin-eyebrow">Biblioteca de actividades</span>
                <h2 id="reuse-activity-title">Reutilizar una actividad existente</h2>
                <p>Elige una actividad ya creada para copiarla directo a esta franja o cargarla como plantilla editable.</p>
              </div>
              <button type="button" onClick={() => setShowReuseDialog(false)} aria-label="Cerrar"><X size={19} /></button>
            </header>

            <div className="activity-theme-picker__toolbar !flex-col !items-stretch gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="activity-library-search sm:col-span-2">
                  <Search size={16} />
                  <input
                    value={reuseSearch}
                    onChange={(e) => setReuseSearch(e.target.value)}
                    placeholder="Buscar por título, consigna o tema…"
                  />
                </label>
                <AdminSelect
                  variant="filter"
                  ariaLabel="Filtrar por tipo"
                  value={reuseTypeCode}
                  onChange={setReuseTypeCode}
                  options={[
                    { value: "", label: "Todos los tipos" },
                    ...(typesQuery.data ?? []).map((type) => ({
                      value: type.codigo,
                      label: type.nombre,
                    })),
                  ]}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">Momento CRECER destino:</span>
                <div className="min-w-[200px]">
                  <AdminSelect
                    size="sm"
                    variant="field"
                    ariaLabel="Momento CRECER destino"
                    value={reuseTargetStepId}
                    onChange={setReuseTargetStepId}
                    options={combinedSteps.map((step) => ({
                      value: step.id,
                      label: step.tipo_paso?.nombre ?? "Momento",
                    }))}
                  />
                </div>
              </div>
            </div>

            <div className="activity-theme-picker__list max-h-96 overflow-y-auto space-y-2.5">
              {reusableActivitiesQuery.isLoading ? (
                <div className="admin-activity-loading"><Loader2 className="animate-spin" /><span>Cargando actividades…</span></div>
              ) : reusableActivities.length === 0 ? (
                <div className="activity-theme-picker__empty"><Search size={20} /><p>No encontramos actividades con ese filtro.</p></div>
              ) : (
                reusableActivities.slice(0, 30).map((act) => (
                  <div key={act.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                    <div className="min-w-0">
                      <strong className="block truncate text-sm font-extrabold">{act.titulo}</strong>
                      <small className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {act.tipo_actividad?.nombre ?? "Actividad"} · {act.tema?.titulo ?? "Otro tema"} · {act.grupo_edad?.nombre ?? "Franja"}
                      </small>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="admin-secondary-button !py-1.5 !px-3 text-xs"
                        onClick={() => usarComoPlantilla(act)}
                      >
                        Editar como plantilla
                      </button>
                      <button
                        type="button"
                        disabled={copyingId === act.id}
                        className="admin-primary-button !py-1.5 !px-3 text-xs"
                        onClick={() => void copiarDirectoDesdeBiblioteca(act)}
                      >
                        {copyingId === act.id ? "Copiando..." : "Copiar aquí"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function isEditorTab(value: unknown): value is ActivityEditorTab {
  return value === "contexto" || value === "contenido" || value === "mecanica" || value === "preview";
}
