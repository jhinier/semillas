import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { obtenerTema, obtenerPasos, obtenerActividades } from "../../themes/themes.api";
import { obtenerMiPerfil } from "../../perfil/profile.api";
import { obtenerGruposEdad } from "../../catalog/catalog.api";
import { enviarEventosProgreso } from "../../progress/progress.api";
import { registrarEventosCrecer } from "../services/crecer-progress";
import type { EventoProgreso } from "../../../shared/api/api";
import { playSound } from "../../../lib/audio";

export function useComprobarPage({ themeId }: { themeId: string }) {
  const queryClient = useQueryClient();

  const themeQuery = useQuery({ queryKey: ["theme", themeId], queryFn: () => obtenerTema(themeId) });
  const temaDbId = themeQuery.data?.id;

  const profileQuery = useQuery({ queryKey: ["me"], queryFn: obtenerMiPerfil });
  const ageGroupsQuery = useQuery({ queryKey: ["ageGroups"], queryFn: obtenerGruposEdad });
  const grupoEdadActivoId =
    profileQuery.data?.perfil?.grupo_edad_id ||
    (typeof localStorage !== "undefined" ? localStorage.getItem("onboarding_grupo_edad_id") : null) ||
    undefined;

  const stepsQuery = useQuery({
    queryKey: ["theme", temaDbId, "steps", grupoEdadActivoId ?? "all"],
    queryFn: () => obtenerPasos(temaDbId!, grupoEdadActivoId),
    enabled: !!temaDbId
  });

  const activitiesQuery = useQuery({
    queryKey: ["theme", temaDbId, "activities", grupoEdadActivoId ?? "all"],
    queryFn: () => obtenerActividades(temaDbId!, grupoEdadActivoId),
    enabled: !!temaDbId
  });

  const pasoActual = stepsQuery.data?.find((p) => p.tipo_paso?.codigo === 'comprobar');
  const contenidoPaso = pasoActual?.contenidos?.[0];

  const isLoading = themeQuery.isLoading || (!!temaDbId && (stepsQuery.isLoading || activitiesQuery.isLoading));
  const isError = themeQuery.isError || stepsQuery.isError || activitiesQuery.isError;

  const eventMutation = useMutation({
    mutationFn: enviarEventosProgreso,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["progress"] });
      void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
    }
  });

  const eventSentRef = useRef(false);
  useEffect(() => {
    if (!isLoading && !isError && temaDbId && pasoActual?.id && !eventSentRef.current) {
      eventSentRef.current = true;
      const evento: EventoProgreso = {
        evento_id_cliente: crypto.randomUUID(),
        tipo_evento: "bloque_iniciado",
        tema_id: temaDbId,
        paso_id: pasoActual.id,
        ocurrido_en_cliente: new Date().toISOString()
      };
      eventMutation.mutate([evento]);
    }
  }, [isLoading, isError, temaDbId, pasoActual, eventMutation]);

  const handleLegacyComplete = async (actividadId: string, xp?: number) => {
    playSound("insignia");

    if (!temaDbId) return;
    const evento: EventoProgreso = {
      evento_id_cliente: crypto.randomUUID(),
      tipo_evento: "actividad_completada",
      tema_id: temaDbId,
      paso_id: pasoActual?.id,
      actividad_id: actividadId,
      xp_otorgada: xp,
      ocurrido_en_cliente: new Date().toISOString(),
      datos: { origen: "juego_configuracion_cliente" }
    };
    const res = await registrarEventosCrecer([evento]);
    void queryClient.invalidateQueries({ queryKey: ["progress"] });
    void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
    if (!res) {
      return { xp_otorgada: 0, ya_completada: false, offline: true };
    }
    return {
      xp_otorgada: res.xp_otorgada,
      ya_completada: res.ya_completada || res.duplicado,
      duplicado: res.duplicado,
      offline: false,
    };
  };

  const guardarProgresoFase = () => {
    if (temaDbId && pasoActual?.id) {
      const evento: EventoProgreso = {
        evento_id_cliente: crypto.randomUUID(),
        tipo_evento: "bloque_completado",
        tema_id: temaDbId,
        paso_id: pasoActual.id,
        ocurrido_en_cliente: new Date().toISOString()
      };
      eventMutation.mutate([evento]);
    }
  };

  const botonesAccion = {
    siguiente: { 
      to: "/app/E_experimentar/$themeId", 
      themeId, 
      label: "Siguiente Fase",
      onClick: () => {
        playSound("siguiente");
        guardarProgresoFase();
      }
    },
    regresar: { to: "/app/E_ensenar/$themeId", themeId },
  };

  return {
    themeQuery,
    stepsQuery,
    activitiesQuery,
    profileQuery,
    ageGroupsQuery,
    pasoActual,
    contenidoPaso,
    isLoading,
    isError,
    botonesAccion,
    handleLegacyComplete,
  };
}
