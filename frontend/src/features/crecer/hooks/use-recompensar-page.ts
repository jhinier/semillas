import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { obtenerTema, obtenerPasos, obtenerActividades, obtenerUrlPortadaTema } from "@/features/themes/themes.api";
import { obtenerMiPerfil, obtenerMiProgreso } from "@/features/perfil/profile.api";
import { playSound } from "@/lib/audio";
import { registrarEventosCrecer } from "../services/crecer-progress";
import { completarTema as registrarTemaCompletado } from "../services/recompensar-progress";
import {
  obtenerSeedSendaEdad,
  resolverClaveSendaTema,
  resolverCodigoGrupoEdad,
} from "./use-crecer-fase";

interface UseRecompensarPageOptions {
  themeId: string;
}

export function useRecompensarPage({ themeId }: UseRecompensarPageOptions) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
  });
  const grupoEdadId = meQuery.data?.perfil?.grupo_edad_id ?? undefined;
  const codigoGrupoEdad = useMemo(
    () => resolverCodigoGrupoEdad(grupoEdadId, meQuery.data?.grupos_edad),
    [grupoEdadId, meQuery.data?.grupos_edad],
  );

  const themeQuery = useQuery({
    queryKey: ["theme", themeId],
    queryFn: () => obtenerTema(themeId),
  });
  const tema = themeQuery.data;
  const temaDbId = tema?.id;
  const claveSenda = useMemo(() => resolverClaveSendaTema(tema), [tema]);
  const seedSendaEdad = useMemo(
    () => obtenerSeedSendaEdad(claveSenda, codigoGrupoEdad),
    [claveSenda, codigoGrupoEdad],
  );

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
    const exacto = grupoEdadId
      ? pasoActual?.contenidos?.find((c) => c.grupo_edad_id === grupoEdadId)
      : undefined;
    if (exacto) return exacto;
    const seed = seedSendaEdad.pasos.recompensar;
    return {
      id: `recompensar-${claveSenda}-${codigoGrupoEdad}`,
      paso_id: pasoActual?.id ?? "",
      grupo_edad_id: grupoEdadId ?? "",
      titulo: seed.titulo,
      instruccion_corta: seed.instruccion_corta,
      cuerpo: seed.cuerpo,
      recurso_id: null,
      recurso_audio_id: null,
      datos_extra: {},
    };
  }, [pasoActual, grupoEdadId, seedSendaEdad, claveSenda, codigoGrupoEdad]);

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
    const obligatorias = actividadesFase.filter((a) => a.obligatorio !== false);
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

  const completarTema = async () => {
    const idFinal = temaDbId ?? themeId;
    try {
      await registrarTemaCompletado(idFinal, pasoActual?.id, eventMutation.mutateAsync);
    } catch {
      // permitir cerrar la lección aunque esté sin conexión
    }
    void playSound("insignia");
  };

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
    progresoConfirmado: eventMutation.isSuccess,
    completarTema,
  };
}
