import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  obtenerGamificacionPropia,
  reclamarLogroApi,
  type LogroGamificacion,
  type ReglaNivelGamificacion,
  type GamificacionPropia,
} from "../../gamification/gamification.api";
import type { CategoriaLogro } from "../../gamification/componentes/logros-tabs-filter";
import { resolverIconoInsigniaCatalogo } from "../../gamification/componentes/emblema-insignia";
import { claveCacheScope } from "@/lib/offline/scoped-cache";
import { obtenerScopeOffline } from "@/lib/offline/user-scope";
import { crearTarjetaInsignia, descargarTarjetaInsignia } from "../utils/crear-tarjeta-insignia";

const REGLAS_NIVEL_FALLBACK: ReglaNivelGamificacion[] = [
  { numero_nivel: 1, nombre: "Brote", xp_minima: 0 },
  { numero_nivel: 2, nombre: "Raíz", xp_minima: 100 },
  { numero_nivel: 3, nombre: "Tallo", xp_minima: 250 },
  { numero_nivel: 4, nombre: "Rama", xp_minima: 500 },
  { numero_nivel: 5, nombre: "Árbol", xp_minima: 1000 },
  { numero_nivel: 6, nombre: "Cosecha", xp_minima: 2000 },
  { numero_nivel: 7, nombre: "Explorador", xp_minima: 3000 },
];

export type InsigniaPresentacion = LogroGamificacion & {
  criterio: string;
  obtenido: boolean;
  pendienteReclamar: boolean;
  ganadoEn: string | null;
  reclamadoEn: string | null;
};

export function useLogrosPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<CategoriaLogro>("todas");
  const [sharedBadge, setSharedBadge] = useState<string | null>(null);
  const [modalCelebracion, setModalCelebracion] = useState<{
    nombre: string;
    bonoXp: number;
    imagen: string;
  } | null>(null);

  const query = useQuery({
    queryKey: ["gamification", "me"],
    queryFn: obtenerGamificacionPropia,
    staleTime: 1000 * 30,
  });

  const reclamarMutation = useMutation({
    mutationFn: (logroId: string) => reclamarLogroApi(logroId),
    onSuccess: async (data, logroId) => {
      queryClient.setQueryData<GamificacionPropia>(["gamification", "me"], (oldData) => {
        if (!oldData) return oldData;
        return {
          ...oldData,
          pendientes_reclamar: Math.max(0, (oldData.pendientes_reclamar ?? 0) - 1),
          logros: oldData.logros.map((l) =>
            l.logro_id === logroId ? { ...l, reclamado_en: new Date().toISOString() } : l,
          ),
          nivel: oldData.nivel
            ? { ...oldData.nivel, xp_total: oldData.nivel.xp_total + data.bono_xp }
            : null,
        };
      });

      void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      localStorage.removeItem("semillas_gamification_cache_v1");
      localStorage.removeItem("semillas_gamification_cache_v2");
      const claveScoped = claveCacheScope(
        "semillas_gamification_cache_v2",
        await obtenerScopeOffline().catch(() => null),
      );
      if (claveScoped) {
        localStorage.removeItem(claveScoped);
      }

      const insignia = insigniasCompletas.find((i) => i.id === logroId);
      const imagen = insignia ? (insignia.url_icono ?? "") : "";

      setModalCelebracion({
        nombre: data.nombre,
        bonoXp: data.bono_xp,
        imagen,
      });
    },
    onError: (error) => {
      console.error("Error al reclamar logro:", error);
      toast.error(error instanceof Error ? error.message : "No se pudo reclamar el logro.");
    },
  });

  const nivel = query.data?.nivel;
  const logrosObtenidos = query.data?.logros ?? [];
  const catalogo = useMemo(
    () => (query.data?.catalogo_logros ?? []).filter((logro) => logro.activo),
    [query.data?.catalogo_logros],
  );

  const reglasNivel = useMemo(
    () =>
      (query.data?.reglas_nivel?.length ? query.data.reglas_nivel : REGLAS_NIVEL_FALLBACK)
        .slice()
        .sort((a, b) => a.xp_minima - b.xp_minima),
    [query.data?.reglas_nivel],
  );

  const xpInfo = useMemo(() => {
    const xpTotal = nivel?.xp_total ?? 0;
    const reglaActual =
      reglasNivel.filter((regla) => regla.xp_minima <= xpTotal).at(-1) ??
      reglasNivel[0] ??
      REGLAS_NIVEL_FALLBACK[0]!;
    const siguienteRegla = reglasNivel.find((regla) => regla.xp_minima > xpTotal) ?? null;
    const tramo = siguienteRegla ? siguienteRegla.xp_minima - reglaActual.xp_minima : 1;
    const avance = Math.max(0, xpTotal - reglaActual.xp_minima);
    const porcentaje = siguienteRegla ? Math.min(100, Math.round((avance / tramo) * 100)) : 100;

    return {
      xpTotal,
      numNivel: nivel?.numero_nivel ?? reglaActual.numero_nivel,
      nombreNivel: nivel?.nombre_nivel || reglaActual.nombre,
      xpRestantes: siguienteRegla ? Math.max(0, siguienteRegla.xp_minima - xpTotal) : 0,
      porcentaje,
      nombreSiguienteNivel: siguienteRegla?.nombre ?? null,
      esNivelMaximo: siguienteRegla === null,
    };
  }, [nivel, reglasNivel]);

  const insigniasCompletas = useMemo<InsigniaPresentacion[]>(() => {
    const obtenidosPorCodigo = new Map(
      logrosObtenidos
        .filter((registro) => registro.logro?.codigo)
        .map((registro) => [registro.logro!.codigo, registro]),
    );

    const mapeadas = catalogo.map((logro) => {
      const registro = obtenidosPorCodigo.get(logro.codigo);
      const obtenido = Boolean(registro);
      const reclamadoEn = registro?.reclamado_en ?? null;
      const pendienteReclamar = obtenido && reclamadoEn === null;

      if (registro) obtenidosPorCodigo.delete(logro.codigo);

      const criterio = formatearCriterioInsignia(logro, obtenido);
      const urlIconoEfectiva = resolverIconoInsigniaCatalogo(logro);

      return {
        ...logro,
        url_icono: urlIconoEfectiva,
        bono_xp: logro.bono_xp,
        descripcion: logro.descripcion ?? "",
        id: registro ? registro.logro_id : logro.id,
        criterio,
        obtenido,
        pendienteReclamar,
        ganadoEn: registro?.ganado_en ?? null,
        reclamadoEn,
      };
    });

    const extras: InsigniaPresentacion[] = Array.from(obtenidosPorCodigo.values()).map(
      (registro) => {
        const logro = registro.logro!;
        const reclamadoEn = registro.reclamado_en ?? null;
        return {
          ...logro,
          url_icono: resolverIconoInsigniaCatalogo(logro),
          bono_xp: logro.bono_xp,
          descripcion: logro.descripcion ?? "",
          id: registro.logro_id,
          criterio: formatearCriterioInsignia(logro, true),
          obtenido: true,
          pendienteReclamar: reclamadoEn === null,
          ganadoEn: registro.ganado_en,
          reclamadoEn,
        };
      },
    );

    return [...mapeadas, ...extras];
  }, [catalogo, logrosObtenidos]);

  const insignias = useMemo(() => {
    if (activeTab === "obtenidas") {
      return insigniasCompletas.filter((insignia) => insignia.obtenido);
    }
    if (activeTab === "pendientes")
      return insigniasCompletas.filter((insignia) => !insignia.obtenido);
    return insigniasCompletas;
  }, [activeTab, insigniasCompletas]);

  const resumen = useMemo(() => {
    const obtenidas = insigniasCompletas.filter((insignia) => insignia.obtenido).length;
    return {
      total: insigniasCompletas.length,
      obtenidas,
      pendientes: Math.max(0, insigniasCompletas.length - obtenidas),
    };
  }, [insigniasCompletas]);

  const primerLogroObtenido =
    insigniasCompletas.find((insignia) => insignia.obtenido && insignia.reclamadoEn !== null) ??
    insigniasCompletas.find((insignia) => insignia.obtenido) ??
    null;
  const proximaInsignia = insigniasCompletas.find((insignia) => !insignia.obtenido) ?? null;

  const handleReclamar = (logroId: string) => {
    reclamarMutation.mutate(logroId);
  };

  const cerrarModalCelebracion = () => setModalCelebracion(null);

  const handleShare = async (badgeNombre: string, imagenUrl: string) => {
    const texto = `¡Obtuve la insignia "${badgeNombre}" en Semillas!`;
    try {
      const archivo = await crearTarjetaInsignia(badgeNombre, imagenUrl);
      const puedeCompartirArchivo =
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [archivo] });

      if (puedeCompartirArchivo) {
        await navigator.share({
          title: "Mi logro en Semillas",
          text: texto,
          files: [archivo],
        });
      } else {
        descargarTarjetaInsignia(archivo);
      }

      setSharedBadge(badgeNombre);
      window.setTimeout(() => setSharedBadge(null), 2000);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("No se pudo compartir la insignia", error);
    }
  };

  return {
    query,
    xpInfo,
    insignias,
    resumen,
    primerLogroObtenido,
    proximaInsignia,
    activeTab,
    setActiveTab,
    sharedBadge,
    handleShare,
    handleReclamar,
    reclamandoId: reclamarMutation.isPending ? reclamarMutation.variables : null,
    modalCelebracion,
    cerrarModalCelebracion,
    insigniasCompletas,
    historialXp: query.data?.historial_xp ?? [],
  };
}

function formatearCriterioInsignia(logro: LogroGamificacion, obtenido: boolean): string {
  const criterioCodigo = (logro.codigo_criterio ?? "").toLowerCase();
  const cantidad = logro.valor_criterio && logro.valor_criterio > 0 ? logro.valor_criterio : 1;

  switch (criterioCodigo) {
    case "temas_completados":
      return obtenido
        ? `Cómo la obtuviste: Completaste ${cantidad} ${cantidad === 1 ? "tema bíblico" : "temas bíblicos"}`
        : `Cómo obtenerla: Completa ${cantidad} ${cantidad === 1 ? "tema bíblico" : "temas bíblicos"}`;
    case "actividades_completadas":
      return obtenido
        ? `Cómo la obtuviste: Completaste ${cantidad} ${cantidad === 1 ? "actividad" : "actividades"}`
        : `Cómo obtenerla: Completa ${cantidad} ${cantidad === 1 ? "actividad" : "actividades"}`;
    case "dias_racha":
      return obtenido
        ? `Cómo la obtuviste: Alcanzaste ${cantidad} ${cantidad === 1 ? "día" : "días"} de racha`
        : `Cómo obtenerla: Mantén ${cantidad} ${cantidad === 1 ? "día" : "días"} de racha`;
    default:
      return obtenido
        ? "Cómo la obtuviste: Logro concedido por tu avance"
        : "Cómo obtenerla: Requisito definido por el administrador";
  }
}
