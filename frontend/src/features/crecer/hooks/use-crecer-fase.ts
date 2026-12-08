import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { obtenerTema, obtenerPasos, obtenerActividades } from "@/features/themes/themes.api";
import { obtenerMiPerfil, obtenerMiProgreso } from "@/features/perfil/profile.api";
import type { ContenidoPaso, EventoProgreso, Paso } from "@/shared/api/api";
import { registrarEventosCrecer } from "../services/crecer-progress";
import { esActividadCompletable } from "../utils/actividad-config";
import { playSound } from "@/lib/audio";

type UseCrecerFaseOptions = {
  themeId: string;
  pasoCodigo: string;
};

export type ClaveSenda = "padre" | "hijo" | "espiritu";
export type CodigoEdad = "semillas" | "exploradores" | "embajadores";

export function resolverCodigoGrupoEdad(
  grupoEdadId?: string | null,
  gruposEdad?: Array<{ id: string; codigo: string; nombre: string }>,
): CodigoEdad {
  if (!grupoEdadId) return "semillas";
  const encontrado = gruposEdad?.find((g) => g.id === grupoEdadId);
  const codigo = (encontrado?.codigo ?? "").toLowerCase();
  if (codigo.includes("embajador")) return "embajadores";
  if (codigo.includes("explorador")) return "exploradores";
  if (codigo.includes("semilla")) return "semillas";

  if (grupoEdadId.endsWith("0003")) return "embajadores";
  if (grupoEdadId.endsWith("0002")) return "exploradores";
  return "semillas";
}

export function resolverClaveSendaTema(tema?: {
  slug?: string | null;
  titulo?: string | null;
  senda?: { codigo?: string | null; nombre?: string | null } | null;
} | null): ClaveSenda {
  const sendaCodigo = (tema?.senda?.codigo ?? "").toLowerCase();
  const sendaNombre = (tema?.senda?.nombre ?? "").toLowerCase();
  const slug = (tema?.slug ?? "").toLowerCase();
  const titulo = (tema?.titulo ?? "").toLowerCase();

  if (
    sendaCodigo.includes("hijo") ||
    sendaNombre.includes("hijo") ||
    slug.includes("parabola") ||
    slug.includes("jesus") ||
    titulo.includes("parábola") ||
    titulo.includes("parabola") ||
    titulo.includes("jesús") ||
    titulo.includes("jesus")
  ) {
    return "hijo";
  }

  if (
    sendaCodigo.includes("espiritu") ||
    sendaCodigo.includes("espíritu") ||
    sendaNombre.includes("espiritu") ||
    sendaNombre.includes("espíritu") ||
    slug.includes("fruto") ||
    slug.includes("espiritu") ||
    titulo.includes("fruto") ||
    titulo.includes("espíritu") ||
    titulo.includes("espiritu")
  ) {
    return "espiritu";
  }

  return "padre";
}

export function useCrecerFase({ themeId, pasoCodigo }: UseCrecerFaseOptions) {
  const queryClient = useQueryClient();
  const eventSentRef = useRef(false);
  const [actividadesCompletadas, setActividadesCompletadas] = useState<Set<string>>(
    () => new Set(),
  );

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
  });

  const grupoEdadId =
    meQuery.data?.perfil?.grupo_edad_id ||
    (typeof localStorage !== "undefined" ? localStorage.getItem("onboarding_grupo_edad_id") : null) ||
    undefined;
  const codigoGrupoEdad = useMemo(
    () => resolverCodigoGrupoEdad(grupoEdadId, meQuery.data?.grupos_edad),
    [grupoEdadId, meQuery.data?.grupos_edad],
  );

  const themeQuery = useQuery({
    queryKey: ["theme", themeId],
    queryFn: () => obtenerTema(themeId),
  });
  const temaDbId = themeQuery.data?.id;

  const claveSenda = useMemo(
    () => resolverClaveSendaTema(themeQuery.data),
    [themeQuery.data],
  );

  const stepsQuery = useQuery({
    queryKey: ["theme", temaDbId, "steps", grupoEdadId ?? "all"],
    queryFn: () => obtenerPasos(temaDbId!, grupoEdadId),
    enabled: !!temaDbId,
  });

  const activitiesQuery = useQuery({
    queryKey: ["theme", temaDbId, "activities", grupoEdadId ?? "all"],
    queryFn: () => obtenerActividades(temaDbId!, grupoEdadId),
    enabled: !!temaDbId,
  });

  const progressQuery = useQuery({
    queryKey: ["progress"],
    queryFn: obtenerMiProgreso,
    staleTime: 60_000,
  });

  // Reiniciar el seguimiento de actividades en pantalla al cambiar de paso, tema o rango de edad
  useEffect(() => {
    setActividadesCompletadas(new Set());
    eventSentRef.current = false;
  }, [themeId, pasoCodigo, grupoEdadId]);

  const idsCompletadosServidor = useMemo(() => {
    const set = new Set<string>();
    for (const item of progressQuery.data?.progresos_actividad ?? []) {
      if (item.completado && item.actividad_id) {
        set.add(item.actividad_id);
      }
    }
    return set;
  }, [progressQuery.data?.progresos_actividad]);

  const pasoActual = useMemo<Paso | undefined>(() => {
    const paso = stepsQuery.data?.find((item) => item.tipo_paso?.codigo === pasoCodigo);
    if (!paso) return undefined;

    let preguntasFinales = paso.preguntas ?? [];
    if (grupoEdadId && preguntasFinales.length > 0) {
      preguntasFinales = preguntasFinales.filter((p) => p.grupo_edad_id === grupoEdadId);
    }

    return { ...paso, preguntas: preguntasFinales };
  }, [stepsQuery.data, pasoCodigo, grupoEdadId]);

  const contenidoPaso = useMemo<
    (ContenidoPaso & {
      cita_biblica?: string;
      versiculo_clave?: string;
    }) | undefined
  >(() => {
    if (!pasoActual) return undefined;
    const contenidos = pasoActual.contenidos ?? [];
    const exactoPorEdad = grupoEdadId
      ? contenidos.find((c) => c.grupo_edad_id === grupoEdadId)
      : undefined;
    const base = exactoPorEdad ?? (!grupoEdadId ? contenidos[0] : undefined);
    if (!base) return undefined;

    const vc = themeQuery.data?.versiculo_clave;
    const versiculoTemaTexto = vc?.texto ?? undefined;
    const citaTemaTexto = vc
      ? `${vc.libro_nombre ? `${vc.libro_nombre} ` : ""}${vc.capitulo}:${vc.versiculo}${vc.versiculo_fin ? `-${vc.versiculo_fin}` : ""}`
      : undefined;
    const citaExtra =
      typeof base.datos_extra?.cita_biblica === "string"
        ? base.datos_extra.cita_biblica
        : citaTemaTexto;
    const versiculoExtra =
      typeof base.datos_extra?.versiculo_clave === "string"
        ? base.datos_extra.versiculo_clave
        : versiculoTemaTexto;

    return {
      ...base,
      ...(citaExtra ? { cita_biblica: citaExtra } : {}),
      ...(versiculoExtra ? { versiculo_clave: versiculoExtra } : {}),
    };
  }, [pasoActual, grupoEdadId, themeQuery.data?.versiculo_clave]);

  const actividadesFase = useMemo(() => {
    const lista = activitiesQuery.data ?? [];
    let candidatas = lista.filter((actividad) => actividad.paso_id === pasoActual?.id);
    if (candidatas.length === 0) {
      const sinPasoId = lista.filter(
        (actividad) => actividad.paso_id === null || actividad.paso_id === undefined,
      );
      if (sinPasoId.length > 0 && pasoCodigo === "comprobar") {
        candidatas = sinPasoId;
      }
    }

    const esGrupoUuid = Boolean(
      grupoEdadId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(grupoEdadId),
    );
    if (grupoEdadId && candidatas.length > 0) {
      const porGrupo = candidatas.filter(
        (a) => !a.grupo_edad_id || a.grupo_edad_id === grupoEdadId,
      );
      if (esGrupoUuid) {
        candidatas = porGrupo;
      } else if (porGrupo.length > 0) {
        return porGrupo;
      }
    }

    return candidatas;
  }, [
    activitiesQuery.data,
    pasoActual?.id,
    pasoCodigo,
    grupoEdadId,
  ]);

  const actividadesCompletadasTotales = useMemo(() => {
    const combinado = new Set<string>(idsCompletadosServidor);
    for (const id of actividadesCompletadas) combinado.add(id);
    return combinado;
  }, [idsCompletadosServidor, actividadesCompletadas]);

  const completedActivityCount = useMemo(
    () => actividadesFase.filter((a) => actividadesCompletadasTotales.has(a.id)).length,
    [actividadesFase, actividadesCompletadasTotales],
  );

  const allActivitiesCompleted = useMemo(() => {
    const obligatorias = actividadesFase.filter(
      (actividad) => actividad.obligatorio !== false && esActividadCompletable(actividad),
    );
    return (
      obligatorias.length === 0 ||
      obligatorias.every((actividad) => actividadesCompletadasTotales.has(actividad.id))
    );
  }, [actividadesFase, actividadesCompletadasTotales]);

  const isLoading =
    meQuery.isLoading ||
    themeQuery.isLoading ||
    (!!temaDbId && (stepsQuery.isLoading || activitiesQuery.isLoading));
  const isError = themeQuery.isError && !themeQuery.data && !contenidoPaso;

  const invalidarProgreso = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["progress"] });
    void queryClient.invalidateQueries({ queryKey: ["sync"] });
    void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
    void queryClient.invalidateQueries({ queryKey: ["temas"] });
    void queryClient.invalidateQueries({ queryKey: ["theme"] });
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  }, [queryClient]);

  const inicioMutation = useMutation({
    mutationFn: registrarEventosCrecer,
    onSuccess: invalidarProgreso,
  });

  const progresoMutation = useMutation({
    mutationFn: registrarEventosCrecer,
    onSuccess: invalidarProgreso,
  });

  useEffect(() => {
    if (
      isLoading ||
      isError ||
      !temaDbId ||
      !pasoActual?.id ||
      eventSentRef.current
    ) {
      return;
    }

    eventSentRef.current = true;
    const ocurridoEn = new Date().toISOString();
    const eventos: EventoProgreso[] = [
      ...(pasoCodigo === "conectar"
        ? [
            {
              evento_id_cliente: crypto.randomUUID(),
              tipo_evento: "tema_iniciado" as const,
              tema_id: temaDbId,
              ocurrido_en_cliente: ocurridoEn,
            },
          ]
        : []),
      {
        evento_id_cliente: crypto.randomUUID(),
        tipo_evento: "bloque_iniciado",
        tema_id: temaDbId,
        paso_id: pasoActual.id,
        ocurrido_en_cliente: ocurridoEn,
      },
    ];

    inicioMutation.mutate(eventos);
  }, [isLoading, isError, temaDbId, pasoActual?.id, pasoCodigo, inicioMutation]);

  const handleActivityComplete = useCallback(
    async (actividadId: string, xp?: number, puntaje?: number) => {
      setActividadesCompletadas((actuales) => {
        const siguiente = new Set(actuales);
        siguiente.add(actividadId);
        return siguiente;
      });

      const actividad = actividadesFase.find((a) => a.id === actividadId);
      const usaCuestionarioServidor =
        (actividad?.tipo_actividad?.codigo ?? "").toLowerCase() === "cuestionario" &&
        Boolean(actividad?.opciones?.length);

      if (usaCuestionarioServidor) {
        invalidarProgreso();
        return {
          xp_otorgada: xp ?? 0,
          ya_completada: (xp ?? 0) === 0,
          offline: typeof navigator !== "undefined" && !navigator.onLine,
        };
      }

      if (!temaDbId) return;

      const xpFinal = xp ?? actividad?.xp_recompensa ?? 0;

      if (xpFinal > 0) {
        await playSound("insignia");
      }

      try {
        const res = await progresoMutation.mutateAsync([
          {
            evento_id_cliente: crypto.randomUUID(),
            tipo_evento: "actividad_completada",
            tema_id: temaDbId,
            paso_id: pasoActual?.id && !pasoActual.id.startsWith("fallback-") ? pasoActual.id : undefined,
            actividad_id: actividadId,
            xp_otorgada: xpFinal,
            puntaje,
            ocurrido_en_cliente: new Date().toISOString(),
          },
        ]);
        if (!res) {
          return {
            xp_otorgada: 0,
            ya_completada: false,
            offline: true,
          };
        }
        return {
          xp_otorgada: res.xp_otorgada,
          ya_completada: res.ya_completada || res.duplicado,
          duplicado: res.duplicado,
          offline: false,
        };
      } catch {
        return {
          xp_otorgada: 0,
          ya_completada: false,
          offline: typeof navigator !== "undefined" && !navigator.onLine,
        };
      }
    },
    [pasoActual?.id, progresoMutation, temaDbId, actividadesFase, invalidarProgreso],
  );

  const completeStep = useCallback(async () => {
    if (!temaDbId || !pasoActual?.id) return;

    void playSound("siguiente");

    try {
      await progresoMutation.mutateAsync([
        {
          evento_id_cliente: crypto.randomUUID(),
          tipo_evento: "bloque_completado",
          tema_id: temaDbId,
          paso_id: pasoActual.id,
          ocurrido_en_cliente: new Date().toISOString(),
        },
      ]);
    } catch {
      // Continuar al siguiente paso aunque esté sin conexión
    }
  }, [pasoActual?.id, progresoMutation, temaDbId]);

  return {
    meQuery,
    themeQuery,
    stepsQuery,
    activitiesQuery,
    temaDbId,
    grupoEdadId,
    codigoGrupoEdad,
    claveSenda,
    pasoActual,
    contenidoPaso,
    actividadesFase,
    actividadesCompletadas,
    completedActivityCount,
    allActivitiesCompleted,
    isLoading,
    isError,
    isSavingProgress: progresoMutation.isPending,
    progressError: progresoMutation.error,
    handleActivityComplete,
    completeStep,
  };
}
