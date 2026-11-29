import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { obtenerTema, obtenerPasos, obtenerActividades, obtenerUrlPortadaTema } from "../themes.api";
import { obtenerMiPerfil } from "../../perfil/profile.api";
import { obtenerMiProgreso } from "../../progress/progress.api";
import { playSound } from "../../../lib/audio";
import {
  eliminarTemaDescargado,
  useDescargarTema,
  useOnlineStatus,
  useTemasLocales,
} from "@/lib/offline";
import { FASES_CRECER, obtenerRutaFase } from "@/features/crecer/crecer-fases";

export function useTemaDetalle(themeId: string) {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);

  const meQuery = useQuery({ queryKey: ["me"], queryFn: obtenerMiPerfil, staleTime: 1000 * 60 * 5 });
  const franjaOverride =
    typeof localStorage !== "undefined" ? localStorage.getItem("semillas_franja_prueba_id") : null;
  const grupoEdadActivoId =
    franjaOverride ||
    meQuery.data?.perfil?.grupo_edad_id ||
    (typeof localStorage !== "undefined" ? localStorage.getItem("onboarding_grupo_edad_id") : null) ||
    undefined;
  const themeQuery = useQuery({ queryKey: ["theme", themeId], queryFn: () => obtenerTema(themeId) });
  const portadaQuery = useQuery({
    queryKey: ["theme-portada", themeId],
    queryFn: () => obtenerUrlPortadaTema(themeId),
    enabled: Boolean(themeId),
    staleTime: 10 * 60 * 1000,
  });
  const stepsQuery = useQuery({
    queryKey: ["theme", themeId, "steps", grupoEdadActivoId],
    queryFn: () => obtenerPasos(themeId, grupoEdadActivoId),
    enabled: Boolean(themeId),
  });
  const activitiesQuery = useQuery({
    queryKey: ["theme", themeId, "activities", grupoEdadActivoId],
    queryFn: () => obtenerActividades(themeId, grupoEdadActivoId),
    enabled: Boolean(themeId),
  });
  const progressQuery = useQuery({ queryKey: ["progress", themeId], queryFn: obtenerMiProgreso, staleTime: 1000 * 60 * 3 });
  const localesQuery = useTemasLocales();
  const downloadMutation = useDescargarTema();

  const firstActivity = activitiesQuery.data?.[0];
  const theme = themeQuery.data;
  const temaDbId = theme?.id;
  const temaLocal = useMemo(
    () => (localesQuery.data ?? []).find((item) => item.serverId === themeId),
    [localesQuery.data, themeId],
  );
  const actualizacionDisponible = Boolean(theme && temaLocal && theme.version_contenido > temaLocal.versionContenido);

  const progresoActual = progressQuery.data?.progresos_tema?.find((p) => p.tema_id === temaDbId);
  const progresoReal = progresoActual ? progresoActual.porcentaje : 0;
  const ultimoPaso = stepsQuery.data?.find((paso) => paso.id === progresoActual?.ultimo_paso_id);
  const pasosDisponibles = stepsQuery.data?.length ?? 6;
  const pasosEstimadosCompletados =
    progresoActual?.estado === "completado"
      ? pasosDisponibles
      : Math.min(pasosDisponibles, Math.floor((progresoReal / 100) * pasosDisponibles));

  const rutaContinuacion = useMemo(() => {
    if (!progresoActual || progresoActual.estado === "completado" || progresoReal >= 100) {
      return obtenerRutaFase("conectar");
    }
    const codigoUltimo = ultimoPaso?.tipo_paso?.codigo;
    if (!codigoUltimo) {
      return obtenerRutaFase(FASES_CRECER[pasosEstimadosCompletados]?.codigo ?? "conectar");
    }
    const idxUltimo = FASES_CRECER.findIndex((f) => f.codigo === codigoUltimo);
    if (idxUltimo >= 0 && pasosEstimadosCompletados > idxUltimo) {
      const siguienteFase = FASES_CRECER[Math.min(idxUltimo + 1, FASES_CRECER.length - 1)];
      return obtenerRutaFase(siguienteFase?.codigo);
    }
    return obtenerRutaFase(codigoUltimo);
  }, [progresoActual, progresoReal, ultimoPaso?.tipo_paso?.codigo, pasosEstimadosCompletados]);
  const temaDescargado = Boolean(temaLocal);

  const handleIniciarClick = () => playSound("iniciar");

  const handleDescargar = async () => {
    const grupoEdadId = meQuery.data?.perfil?.grupo_edad_id || "10000000-0000-0000-0000-000000000001";
    try {
      setDownloadProgress(1);
      await downloadMutation.mutateAsync({
        temaId: themeId,
        perfilGrupoEdadId: grupoEdadId ?? undefined,
        onProgress: (progress) => setDownloadProgress(progress),
      });
      toast.success("Tema listo para usar sin conexión.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo descargar el tema.");
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleEliminarDescarga = async () => {
    if (!window.confirm("¿Eliminar este tema del dispositivo?")) return;
    try {
      await eliminarTemaDescargado(themeId);
      await queryClient.invalidateQueries({ queryKey: ["offline"] });
      toast.success("Tema eliminado del dispositivo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar la descarga.");
    }
  };

  return {
    meQuery,
    themeQuery,
    portadaQuery,
    stepsQuery,
    activitiesQuery,
    progressQuery,
    firstActivity,
    theme,
    temaDbId,
    progresoActual,
    progresoReal,
    ultimoPaso,
    rutaContinuacion,
    temaDescargado,
    pasosDisponibles,
    pasosEstimadosCompletados,
    handleIniciarClick,
    isOnline,
    actualizacionDisponible,
    downloadProgress,
    isDownloading: downloadMutation.isPending,
    handleDescargar,
    handleEliminarDescarga,
  };
}
