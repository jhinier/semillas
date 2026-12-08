import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { obtenerTema, obtenerPasos, obtenerActividades, obtenerUrlPortadaTema } from "@/features/themes/themes.api";
import { obtenerMiPerfil, obtenerMiProgreso } from "@/features/perfil/profile.api";
import type { ResultadoEnvioProgreso } from "@/features/progress/progress.api";
import { playSound } from "@/lib/audio";
import { registrarEventosCrecer } from "../services/crecer-progress";
import { completarTema as registrarTemaCompletado } from "../services/recompensar-progress";
import { esActividadCompletable } from "../utils/actividad-config";

interface UseRecompensarPageOptions {
  themeId: string;
}

export function useRecompensarPage({ themeId }: UseRecompensarPageOptions) {
  const queryClient = useQueryClient();
  const completionSentForRef = useRef<string | null>(null);
  const [resultadoTema, setResultadoTema] = useState<ResultadoEnvioProgreso | null>(null);

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
  });
  const grupoEdadId =
    meQuery.data?.perfil?.grupo_edad_id ||
    (typeof localStorage !== "undefined" ? localStorage.getItem("onboarding_grupo_edad_id") : null) ||
    undefined;

  const themeQuery = useQuery({
    queryKey: ["theme", themeId],
    queryFn: () => obtenerTema(themeId),
  });
  const tema = themeQuery.data;
  const temaDbId = tema?.id;

  const portadaQuery = useQuery({
    queryKey: ["theme-portada", themeId],
    queryFn: () => obtenerUrlPortadaTema(themeId),
    enabled: !!tema?.portada_recurso?.id,
    staleTime: 3 * 60 * 1000,
  });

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

  const pasoActual = stepsQuery.data?.find((paso) => paso.tipo_paso?.codigo === "recompensar");
  const contenidoPaso = useMemo(() => {
    if (!pasoActual) return null;
    const contenidos = pasoActual.contenidos ?? [];
    const exacto = grupoEdadId
      ? contenidos.find((c) => c.grupo_edad_id === grupoEdadId)
      : undefined;
    return exacto ?? (!grupoEdadId ? contenidos[0] : undefined) ?? null;
  }, [pasoActual, grupoEdadId]);

  const progressQuery = useQuery({
    queryKey: ["progress"],
    queryFn: obtenerMiProgreso,
    staleTime: 60_000,
  });

  const [completadasLocal, setCompletadasLocal] = useState<Set<string>>(() => new Set());

  const actividadesFase =
    activitiesQuery.data?.filter(
      (actividad) =>
        actividad.paso_id === pasoActual?.id &&
        (!grupoEdadId || !actividad.grupo_edad_id || actividad.grupo_edad_id === grupoEdadId),
    ) ?? [];

  const completadasSet = useMemo(() => {
    const set = new Set<string>(completadasLocal);
    for (const item of progressQuery.data?.progresos_actividad ?? []) {
      if (item.completado && item.actividad_id) set.add(item.actividad_id);
    }
    return set;
  }, [completadasLocal, progressQuery.data?.progresos_actividad]);

  const completedActivityCount = useMemo(
    () => actividadesFase.filter((a) => completadasSet.has(a.id)).length,
    [actividadesFase, completadasSet],
  );

  const allActivitiesCompleted = useMemo(() => {
    const obligatorias = actividadesFase.filter(
      (a) => a.obligatorio !== false && esActividadCompletable(a),
    );
    return obligatorias.length === 0 || obligatorias.every((a) => completadasSet.has(a.id));
  }, [actividadesFase, completadasSet]);

  const isLoading =
    meQuery.isLoading ||
    themeQuery.isLoading ||
    (!!temaDbId && (stepsQuery.isLoading || activitiesQuery.isLoading));
  const isError = themeQuery.isError && !tema && !contenidoPaso;

  const eventMutation = useMutation({
    mutationFn: registrarEventosCrecer,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["progress"] });
      void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["gamificacion"] });
      void queryClient.invalidateQueries({ queryKey: ["temas"] });
      void queryClient.invalidateQueries({ queryKey: ["theme"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const handleActivityComplete = useCallback(
    async (actividadId: string, xp?: number, puntaje?: number) => {
      setCompletadasLocal((prev) => {
        const next = new Set(prev);
        next.add(actividadId);
        return next;
      });
      const idFinal = temaDbId ?? themeId;
      const xpFinal = xp ?? actividadesFase.find((a) => a.id === actividadId)?.xp_recompensa ?? 0;
      if (xpFinal > 0) void playSound("insignia");
      try {
        await eventMutation.mutateAsync([
          {
            evento_id_cliente: crypto.randomUUID(),
            tipo_evento: "actividad_completada",
            tema_id: idFinal,
            paso_id: pasoActual?.id,
            actividad_id: actividadId,
            xp_otorgada: xpFinal,
            puntaje,
            ocurrido_en_cliente: new Date().toISOString(),
          },
        ]);
      } catch {
        // continuar en modo offline
      }
    },
    [actividadesFase, eventMutation, pasoActual?.id, temaDbId, themeId],
  );

  const yaCompletadoEnProgreso = useMemo(() => {
    if (!temaDbId) return false;
    return (progressQuery.data?.progresos_tema ?? []).some(
      (item) => item.tema_id === temaDbId && item.estado === "completado",
    );
  }, [progressQuery.data?.progresos_tema, temaDbId]);

  useEffect(() => {
    setResultadoTema(null);
    completionSentForRef.current = null;
  }, [themeId]);

  const completarTema = useCallback(async () => {
    const idFinal = temaDbId ?? themeId;
    try {
      const resp = await registrarTemaCompletado(
        idFinal,
        pasoActual?.id,
        eventMutation.mutateAsync,
      );
      if (resp) {
        setResultadoTema(resp);
      }
    } catch {
      // permitir cerrar la lección aunque esté sin conexión
    }
    void playSound("insignia");
  }, [eventMutation.mutateAsync, pasoActual?.id, temaDbId, themeId]);

  useEffect(() => {
    if (
      isLoading ||
      isError ||
      !temaDbId ||
      !allActivitiesCompleted ||
      completionSentForRef.current === temaDbId
    ) {
      return;
    }
    completionSentForRef.current = temaDbId;
    void completarTema();
  }, [allActivitiesCompleted, completarTema, isError, isLoading, temaDbId]);

  return {
    themeQuery,
    tema,
    portadaQuery,
    stepsQuery,
    activitiesQuery,
    pasoActual,
    contenidoPaso,
    actividadesFase,
    completedActivityCount,
    allActivitiesCompleted,
    handleActivityComplete,
    isLoading,
    isError,
    isSavingProgress: eventMutation.isPending,
    progressError: eventMutation.error,
    progresoConfirmado: eventMutation.isSuccess || yaCompletadoEnProgreso,
    yaCompletadoAntes: resultadoTema?.ya_completada ?? yaCompletadoEnProgreso,
    xpOtorgadaTema: resultadoTema?.xp_otorgada ?? null,
    logrosGanadosTema: resultadoTema?.logros_ganados ?? [],
    completarTema,
  };
}
