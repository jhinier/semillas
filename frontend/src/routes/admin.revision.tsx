import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock3,
  Eye,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import {
  formatearDetalleValidacionPublicacion,
  obtenerAjustesAdmin,
  obtenerEstudioTemaAdmin,
  obtenerRevisionAdmin,
  obtenerRevisionesAdmin,
  resolverRevisionAdmin,
  type RevisionAdmin,
} from "@/features/admin/admin.api";
import { resolverDestinoErrorTema } from "@/features/admin/componentes/temas";

export const Route = createFileRoute("/admin/revision")({ component: AdminRevisionPage });

export function AdminRevisionPage() {
  const queryClient = useQueryClient();
  const [revisionAbiertaId, setRevisionAbiertaId] = useState<string | null>(null);
  const [notesPorRevision, setNotesPorRevision] = useState<Record<string, string>>({});

  const cola = useQuery({
    queryKey: ["admin", "revisiones"],
    queryFn: () => obtenerRevisionesAdmin({ estado: "enviado", limit: 50, offset: 0 }),
  });
  const ajustesQuery = useQuery({
    queryKey: ["admin", "ajustes"],
    queryFn: obtenerAjustesAdmin,
    staleTime: 60_000,
  });

  const revisiones = cola.data?.revisiones ?? [];
  const exigirNotasCambios = ajustesQuery.data?.notas_obligatorias_cambios ?? true;
  const exigirNotasRechazo = ajustesQuery.data?.notas_obligatorias_rechazo ?? true;

  const mutation = useMutation({
    mutationFn: ({
      id,
      estado,
      notas,
    }: {
      id: string;
      estado: "aprobado" | "cambios_solicitados" | "rechazado";
      notas?: string;
    }) => resolverRevisionAdmin(id, { estado, notas }),
    onSuccess: async (_res, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
      setRevisionAbiertaId((prev) => (prev === variables.id ? null : prev));
      toast.success("Revisión actualizada");
    },
    onError: (error) => {
      const mensaje = error instanceof Error ? error.message : "No se pudo resolver la revisión";
      toast.error(mensaje);
      void queryClient.invalidateQueries({ queryKey: ["admin", "revisiones"] });
    },
  });

  return (
    <div className="admin-theme-studio">
      <section className="admin-theme-library__hero">
        <div>
          <span className="admin-eyebrow">Control editorial</span>
          <h2>Revisión de contenido</h2>
          <p>
            Revisa cada tema como estudiante o abre sus detalles de revisión para aprobarlo, solicitar cambios o rechazarlo.
          </p>
        </div>
        <button type="button" className="admin-secondary-button" onClick={() => cola.refetch()}>
          <RefreshCw size={17} /> Actualizar
        </button>
      </section>

      {cola.isLoading ? (
        <div className="admin-dashboard-state">
          <span><Loader2 className="animate-spin" /></span>
          <h2>Cargando revisiones</h2>
          <p>Consultando la cola editorial.</p>
        </div>
      ) : cola.isError ? (
        <div className="admin-dashboard-state">
          <span><ShieldCheck /></span>
          <h2>No se pudo cargar la cola</h2>
          <p>{cola.error instanceof Error ? cola.error.message : "Vuelve a intentarlo."}</p>
        </div>
      ) : revisiones.length === 0 ? (
        <div className="admin-dashboard-state">
          <span><CheckCircle2 /></span>
          <h2>Todo está al día</h2>
          <p>No hay temas pendientes de revisión.</p>
        </div>
      ) : (
        <section className="admin-studio-card" aria-label="Cola editorial de revisión">
          <h3>Cola editorial ({revisiones.length})</h3>
          <p>
            Debajo de cada tema puedes abrir directamente la vista del estudiante o desplegar los detalles de revisión para tomar una decisión.
          </p>

          <div className="mt-4 flex flex-col gap-3.5">
            {revisiones.map((revision) => {
              const abierta = revisionAbiertaId === revision.id;
              const valorNotas = notesPorRevision[revision.id] ?? "";

              return (
                <RevisionQueueCard
                  key={revision.id}
                  revision={revision}
                  abierta={abierta}
                  notas={valorNotas}
                  pending={mutation.isPending && mutation.variables?.id === revision.id}
                  onToggleDetalles={() =>
                    setRevisionAbiertaId((prev) =>
                      prev === revision.id ? null : revision.id,
                    )
                  }
                  onNotasChange={(value) =>
                    setNotesPorRevision((actuales) => ({
                      ...actuales,
                      [revision.id]: value,
                    }))
                  }
                  onAction={(estado) => {
                    const notasLimpias = valorNotas.trim();
                    if (estado === "cambios_solicitados" && exigirNotasCambios && notasLimpias.length < 3) {
                      toast.error("Escribe las observaciones en «Notas de revisión» antes de solicitar cambios.");
                      return;
                    }
                    if (estado === "rechazado" && exigirNotasRechazo && notasLimpias.length < 3) {
                      toast.error("Indica el motivo en «Notas de revisión» antes de rechazar el tema.");
                      return;
                    }
                    mutation.mutate({
                      id: revision.id,
                      estado,
                      notas: notasLimpias || undefined,
                    });
                  }}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function RevisionQueueCard({
  revision,
  abierta,
  notas,
  pending,
  onToggleDetalles,
  onNotasChange,
  onAction,
}: {
  revision: RevisionAdmin;
  abierta: boolean;
  notas: string;
  pending: boolean;
  onToggleDetalles: () => void;
  onNotasChange: (value: string) => void;
  onAction: (estado: "aprobado" | "cambios_solicitados" | "rechazado") => void;
}) {
  const navigate = useNavigate();

  const detalleQuery = useQuery({
    queryKey: ["admin", "revision", "detalle", revision.id],
    queryFn: () => obtenerRevisionAdmin(revision.id),
    enabled: abierta,
  });

  const estudioQuery = useQuery({
    queryKey: ["admin", "revision", "estudio", revision.tema_id],
    queryFn: () => obtenerEstudioTemaAdmin(revision.tema_id),
    enabled: abierta && Boolean(revision.tema_id),
  });

  const estudio = estudioQuery.data ?? null;
  const resumen = detalleQuery.data?.resumen_contenido;
  const criteriosIncompletos = (estudio?.completitud?.criterios ?? []).filter(
    (c) => !c.completo,
  );

  return (
    <article
      className={`rounded-2xl border p-4 transition ${
        abierta
          ? "border-violet-300 bg-violet-50/35 shadow-sm dark:border-violet-500/45 dark:bg-violet-950/20"
          : "border-slate-200 bg-white dark:border-slate-700/90 dark:bg-slate-900/75"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300">
            <Clock3 size={18} />
          </span>
          <div className="min-w-0">
            <h4 className="truncate text-base font-black text-slate-900 dark:text-slate-100">
              {revision.titulo ?? "Tema sin título"}
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {revision.senda ?? "Sin senda"} · enviado por{" "}
              <strong className="font-bold text-slate-700 dark:text-slate-200">
                {revision.enviado_por ?? "Administrador"}
              </strong>
            </p>
          </div>
        </div>

        <time className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {new Date(revision.creado_en).toLocaleString("es-EC")}
        </time>
      </div>

      {/* Acciones directas debajo del tema */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
        <Link
          to="/admin/temas/$themeId/preview"
          params={{ themeId: revision.tema_id }}
          className="admin-secondary-button !min-h-[2.35rem] !px-3.5 !py-1.5 text-xs font-extrabold"
        >
          <Eye size={15} /> Visualizar estudiante
        </Link>

        <button
          type="button"
          aria-expanded={abierta}
          onClick={onToggleDetalles}
          className={
            abierta
              ? "admin-primary-button !min-h-[2.35rem] !px-3.5 !py-1.5 text-xs"
              : "admin-secondary-button !min-h-[2.35rem] !px-3.5 !py-1.5 text-xs font-extrabold !border-violet-300 !text-violet-700 dark:!border-violet-500/50 dark:!text-violet-200"
          }
        >
          <ClipboardList size={15} />
          <span>{abierta ? "Ocultar detalles de revisión" : "Detalles de revisión"}</span>
          {abierta ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        <Link
          to="/admin/temas/$themeId/detalle"
          params={{ themeId: revision.tema_id }}
          className="admin-secondary-button !min-h-[2.35rem] !px-3.5 !py-1.5 text-xs"
        >
          <ShieldCheck size={15} /> Abrir estudio
        </Link>
      </div>

      {abierta ? (
        <div className="mt-4 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Nota del autor al enviar
              </span>
              <p className="mt-1 text-xs leading-5 text-slate-700 dark:text-slate-200">
                {revision.notas_envio || "El autor no agregó notas al enviar este tema."}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Resumen editorial
              </span>
              {estudioQuery.isLoading || detalleQuery.isLoading ? (
                <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 size={14} className="animate-spin" /> Consultando resumen…
                </p>
              ) : estudio ? (
                <p className="mt-1 text-xs font-bold leading-5 text-slate-800 dark:text-slate-100">
                  {estudio.completitud?.porcentaje ?? 100}% completo ·{" "}
                  {estudio.completitud?.estadisticas?.grupos_edad ??
                    estudio.completitud?.franjas_detalle?.length ??
                    1}{" "}
                  {(estudio.completitud?.estadisticas?.grupos_edad ?? 1) === 1
                    ? "franja"
                    : "franjas"}{" "}
                  · {estudio.completitud?.estadisticas?.contenidos_creados ?? 0}/
                  {estudio.completitud?.estadisticas?.contenidos_esperados ?? 6} momentos ·{" "}
                  {estudio.completitud?.estadisticas?.actividades ?? 0}{" "}
                  {(estudio.completitud?.estadisticas?.actividades ?? 0) === 1
                    ? "actividad"
                    : "actividades"}
                </p>
              ) : resumen ? (
                <p className="mt-1 text-xs font-bold leading-5 text-slate-800 dark:text-slate-100">
                  {resumen.pasos} pasos · {resumen.actividades} actividades · {resumen.grupos_edad} franjas
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Resumen listo para evaluación.</p>
              )}
            </div>
          </div>

          {criteriosIncompletos.length > 0 ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/85 p-3.5 text-xs dark:border-emerald-500/45 dark:bg-emerald-950/35">
              <strong className="flex items-center gap-1.5 font-extrabold text-emerald-900 dark:text-emerald-100">
                <AlertCircle size={15} className="text-emerald-600 dark:text-emerald-300" />
                Observaciones detectadas (haz clic para ir a la sección pendiente):
              </strong>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {criteriosIncompletos.map((crit) => {
                  const det =
                    crit.codigo === "publicacion"
                      ? formatearDetalleValidacionPublicacion(crit.detalle)
                      : crit.detalle;
                  const destino = resolverDestinoErrorTema({
                    criterioCodigo: crit.codigo,
                    detalle: det,
                    franjas: estudio?.completitud?.franjas_detalle,
                  });
                  return (
                    <button
                      key={crit.codigo}
                      type="button"
                      onClick={() => {
                        if (destino.paso === 1) {
                          navigate({
                            to: "/admin/temas/$themeId/edit",
                            params: { themeId: revision.tema_id },
                            search: { tab: "general", campo: destino.campo },
                          });
                        } else if (destino.paso === 2) {
                          navigate({
                            to: "/admin/temas/$themeId/edit",
                            params: { themeId: revision.tema_id },
                            search: { tab: "portada" },
                          });
                        } else if (destino.paso === 3) {
                          navigate({
                            to: "/admin/temas/$themeId/crecer",
                            params: { themeId: revision.tema_id },
                            search: {
                              grupoEdadId: destino.grupoEdadId,
                              paso: destino.pasoCodigo,
                            },
                          });
                        } else {
                          navigate({
                            to: "/admin/temas/$themeId/activities",
                            params: { themeId: revision.tema_id },
                            search: {
                              form: destino.form,
                              actividadId: destino.actividadId,
                              grupoEdadId: destino.grupoEdadId,
                            },
                          });
                        }
                      }}
                      className="admin-completeness-item admin-completeness-item--attention"
                    >
                      <span>
                        <strong>{crit.etiqueta}</strong>
                        {det ? ` · ${det}` : ""}
                      </span>
                      <span className="font-extrabold underline">
                        {destino.etiquetaAccion} →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <label className="block">
            <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
              Notas de revisión
            </span>
            <textarea
              value={notas}
              onChange={(event) => onNotasChange(event.target.value)}
              rows={3}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              placeholder="Explica los cambios solicitados o la razón de la decisión..."
            />
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={pending}
              onClick={() => onAction("aprobado")}
              className="inline-flex min-h-[2.6rem] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 size={15} /> Aprobar tema
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => onAction("cambios_solicitados")}
              className="inline-flex min-h-[2.6rem] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-50"
            >
              <MessageSquareWarning size={15} /> Solicitar cambios
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => onAction("rechazado")}
              className="inline-flex min-h-[2.6rem] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
            >
              <XCircle size={15} /> Rechazar
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
