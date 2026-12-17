import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { queryClient } from "../../../app/query-client";
import { randomUUID } from "../../../shared/utils/uuid";
import { responderActividad, obtenerActividad } from "../activities.api";

export function useActivityPage(activityId: string) {
  const navigate = useNavigate();
  const [completed, setCompleted] = useState(false);

  const activityQuery = useQuery({
    queryKey: ["activity", activityId],
    queryFn: () => obtenerActividad(activityId),
  });

  const completionMutation = useMutation({
    mutationFn: () =>
      responderActividad(activityId, {
        evento_id_cliente: randomUUID(),
        completada: true,
        ocurrido_en_cliente: new Date().toISOString(),
        dispositivo_id: "web",
      }),
    onSuccess() {
      setCompleted(true);
      invalidateProgress();
    },
    onError(error) {
      setCompleted(false);
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el progreso");
    },
  });

  const activity = activityQuery.data;
  const completionResult = completionMutation.data;

  const handleComplete = async (_actividadId?: string, xp?: number) => {
    const usesServerOptions =
      activity?.tipo_actividad?.codigo === "cuestionario" &&
      Boolean(activity.opciones.length);

    if (usesServerOptions) {
      setCompleted(true);
      invalidateProgress();
      return {
        xp_otorgada: xp ?? 0,
        ya_completada: (xp ?? 0) === 0,
        offline: typeof navigator !== "undefined" && !navigator.onLine,
      };
    }

    if (!completionMutation.isPending && !completionResult) {
      const res = await completionMutation.mutateAsync();
      return {
        xp_otorgada: res.resultado.xp_otorgada,
        ya_completada: Boolean(res.ya_completada || res.duplicado || res.resultado.ya_completada),
        duplicado: res.duplicado,
        offline: Boolean("offline" in res && res.offline),
      };
    }

    if (completionResult) {
      return {
        xp_otorgada: completionResult.resultado.xp_otorgada,
        ya_completada: Boolean(
          completionResult.ya_completada ||
            completionResult.duplicado ||
            completionResult.resultado.ya_completada,
        ),
        duplicado: completionResult.duplicado,
        offline: Boolean("offline" in completionResult && completionResult.offline),
      };
    }
  };

  const handleGoBack = () => {
    if (typeof window !== "undefined") {
      const retorno = new URLSearchParams(window.location.search).get("retorno");
      if (retorno && retorno.startsWith("/app/") && !retorno.startsWith("//")) {
        navigate({ to: retorno as never });
        return;
      }
    }
    if (activity?.tema_id) {
      navigate({ to: "/app/temas/$themeId", params: { themeId: activity.tema_id } });
      return;
    }
    navigate({ to: "/app" });
  };

  return {
    activity,
    completed,
    completionResult,
    resultadoOffline: Boolean(completionResult && "offline" in completionResult && completionResult.offline),
    handleComplete,
    handleGoBack,
    activityQuery,
    completionMutation,
  };
}

function invalidateProgress() {
  queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
  queryClient.invalidateQueries({ queryKey: ["progress"] });
}
