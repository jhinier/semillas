import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Gamepad2,
  Layers3,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import type { ActividadAdmin } from "../../admin.api";
import { FASES_CRECER } from "@/features/crecer/crecer-fases";
import { renderizarEnCapaModalAdmin, useContenedorModalAdmin } from "../admin-modal-portal";
import { getActivityTypeDefinition } from "./activity-type-catalog";

export interface MethodologyStepItem {
  id: string;
  orden?: number;
  tipo_paso?: {
    id?: string;
    codigo?: string | null;
    nombre?: string | null;
    color_hex?: string | null;
  } | null;
}

export interface MethodologyActivityTypeItem {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
}

export interface AddMethodologyActivityParams {
  pasoCodigo: string;
  pasoId?: string;
  tipoCodigo?: string;
  tipoActividadId?: string;
}

interface MethodologyActivitiesPanelProps {
  steps: MethodologyStepItem[];
  activities: ActividadAdmin[];
  activityTypes?: MethodologyActivityTypeItem[];
  ageGroupName?: string | null;
  activeStepCode?: string | null;
  compact?: boolean;
  onAddActivity: (params: AddMethodologyActivityParams) => void;
  onEditActivity: (activityId: string) => void;
  onPreviewActivity?: (activityId: string) => void;
  onDuplicateActivity?: (activityId: string) => void;
  onDeleteActivity?: (activity: ActividadAdmin) => void;
  onMoveActivity?: (activityId: string, direction: -1 | 1) => void;
  onOpenReuse?: () => void;
}

function limpiarNombreFase(nombre?: string | null, fallback = "Momento"): string {
  if (!nombre) return fallback;
  return nombre.replace(/\s*\(se creará al guardar\)\s*/gi, "").trim() || fallback;
}

export function MethodologyActivitiesPanel({
  steps,
  activities,
  activityTypes = [],
  ageGroupName,
  activeStepCode,
  compact = false,
  onAddActivity,
  onEditActivity,
  onPreviewActivity,
  onDuplicateActivity,
  onDeleteActivity,
  onMoveActivity,
  onOpenReuse,
}: MethodologyActivitiesPanelProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedPhaseCode, setSelectedPhaseCode] = useState<string>(
    activeStepCode || FASES_CRECER[0]?.codigo || "conectar",
  );
  const [selectedTypeId, setSelectedTypeId] = useState<string>("");
  const contenedorModal = useContenedorModalAdmin();

  useEffect(() => {
    if (!pickerOpen || typeof window === "undefined") return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPickerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [pickerOpen]);

  const orderedActivities = useMemo(
    () => [...activities].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)),
    [activities],
  );

  const globalIndexById = useMemo(() => {
    const map = new Map<string, number>();
    orderedActivities.forEach((act, idx) => map.set(act.id, idx));
    return map;
  }, [orderedActivities]);

  const phasesWithActivities = useMemo(() => {
    const stepByCode = new Map<string, MethodologyStepItem>();
    const codeByStepId = new Map<string, string>();
    for (const step of steps) {
      const code = step.tipo_paso?.codigo?.trim().toLowerCase();
      if (code) {
        stepByCode.set(code, step);
        codeByStepId.set(step.id, code);
      }
    }

    const grouped = new Map<string, ActividadAdmin[]>();
    const unassigned: ActividadAdmin[] = [];

    for (const act of orderedActivities) {
      const codeFromStep = act.paso_id ? codeByStepId.get(act.paso_id) : undefined;
      const codeFromNested = (act as { paso?: { tipo_paso?: { codigo?: string | null } | null } }).paso?.tipo_paso?.codigo
        ?.trim()
        .toLowerCase();
      const resolvedCode = codeFromStep || codeFromNested;
      if (resolvedCode) {
        const list = grouped.get(resolvedCode) ?? [];
        list.push(act);
        grouped.set(resolvedCode, list);
      } else {
        unassigned.push(act);
      }
    }

    const phases = FASES_CRECER.map((fase, idx) => {
      const codigo = (fase.codigo ?? "conectar").toLowerCase();
      const stepRecord = stepByCode.get(codigo);
      return {
        numero: fase.numero ?? idx + 1,
        codigo,
        nombre: limpiarNombreFase(stepRecord?.tipo_paso?.nombre, fase.nombre),
        descripcion: fase.descripcion,
        colorAccent: stepRecord?.tipo_paso?.color_hex || fase.colorAccent || "#6d28d9",
        pasoId: stepRecord?.id,
        items: grouped.get(codigo) ?? [],
      };
    });

    return { phases, unassigned };
  }, [orderedActivities, steps]);

  const phasesConActividadCount = phasesWithActivities.phases.filter(
    (p) => p.items.length > 0,
  ).length;

  const openQuickCreator = (phaseCode?: string) => {
    const targetCode =
      phaseCode || activeStepCode || FASES_CRECER[0]?.codigo || "conectar";
    if (!activityTypes.length) {
      const phaseObj = phasesWithActivities.phases.find((p) => p.codigo === targetCode);
      onAddActivity({ pasoCodigo: targetCode, pasoId: phaseObj?.pasoId });
      return;
    }
    setSelectedPhaseCode(targetCode);
    if (!selectedTypeId && activityTypes[0]) {
      setSelectedTypeId(activityTypes[0].id);
    }
    setPickerOpen(true);
  };

  const confirmQuickCreator = () => {
    const phaseObj = phasesWithActivities.phases.find(
      (p) => p.codigo === selectedPhaseCode,
    );
    const chosenType =
      activityTypes.find((t) => t.id === selectedTypeId) ?? activityTypes[0];
    setPickerOpen(false);
    onAddActivity({
      pasoCodigo: selectedPhaseCode,
      pasoId: phaseObj?.pasoId,
      tipoCodigo: chosenType?.codigo,
      tipoActividadId: chosenType?.id,
    });
  };

  const selectedPhaseForPicker = phasesWithActivities.phases.find(
    (p) => p.codigo === selectedPhaseCode,
  );

  return (
    <section
      className="admin-editor-section"
      aria-label="Actividades dentro de la metodología CRECER"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-slate-700/80">
        <div>
          <span className="admin-eyebrow">
            <Layers3 size={13} /> Metodología CRECER · Actividades por fase
          </span>
          <h2 className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">
            Listado de actividades en las 6 fases
            {ageGroupName ? ` · ${ageGroupName}` : ""}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {orderedActivities.length}{" "}
            {orderedActivities.length === 1 ? "actividad configurada" : "actividades configuradas"}{" "}
            en {phasesConActividadCount} de 6 fases. Puedes editar cualquiera o agregar actividades en las fases vacías.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenReuse ? (
            <button
              type="button"
              className="admin-secondary-button !min-h-[2.45rem] !px-3.5 !py-1.5 text-xs"
              onClick={onOpenReuse}
            >
              <Copy size={15} /> Reutilizar existente
            </button>
          ) : null}
          <button
            type="button"
            className="admin-primary-button !min-h-[2.45rem] !px-3.5 !py-1.5 text-xs"
            onClick={() => openQuickCreator(activeStepCode ?? undefined)}
          >
            <Plus size={16} /> Agregar actividad (elegir fase y tipo)
          </button>
        </div>
      </div>

      {pickerOpen && activityTypes.length > 0
        ? renderizarEnCapaModalAdmin(
            <div
              className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setPickerOpen(false);
                }
              }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="quick-activity-picker-title"
                className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-700">
                  <div>
                    <span className="admin-eyebrow">
                      Nueva actividad {selectedPhaseForPicker ? `· Fase ${selectedPhaseForPicker.numero}: ${selectedPhaseForPicker.nombre}` : ""}
                    </span>
                    <h3
                      id="quick-activity-picker-title"
                      className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-100"
                    >
                      Elige el tipo de actividad{selectedPhaseForPicker ? ` para ${selectedPhaseForPicker.nombre}` : ""}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    aria-label="Cerrar selector de fase y actividad"
                    className="admin-icon-button !h-9 !w-9 shrink-0"
                  >
                    <X size={17} />
                  </button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      1. ¿En qué fase de CRECER va esta actividad?
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {phasesWithActivities.phases.map((phase) => {
                        const isSelected = phase.codigo === selectedPhaseCode;
                        return (
                          <button
                            key={phase.codigo}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedPhaseCode(phase.codigo)}
                            className={`flex flex-col items-start rounded-xl border p-2.5 text-left text-xs transition ${
                              isSelected
                                ? "border-violet-600 bg-violet-600 text-white shadow-sm"
                                : "border-slate-200 bg-slate-50 text-slate-800 hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            }`}
                          >
                            <span className="font-black">
                              {phase.numero}. {phase.nombre}
                            </span>
                            <small
                              className={`mt-0.5 text-[11px] font-semibold ${
                                isSelected
                                  ? "text-violet-100"
                                  : phase.items.length === 0
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {phase.items.length === 0
                                ? "Sin actividad"
                                : `${phase.items.length} ${phase.items.length === 1 ? "actividad" : "actividades"}`}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      2. ¿Qué tipo de actividad quieres crear?
                    </span>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activityTypes.map((type) => {
                        const def = getActivityTypeDefinition(type.codigo);
                        const Icon = def.icono;
                        const active =
                          (selectedTypeId || activityTypes[0]?.id) === type.id;
                        return (
                          <button
                            key={type.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedTypeId(type.id)}
                            className={`flex items-center gap-3 rounded-xl border p-3 text-left text-xs transition ${
                              active
                                ? "border-violet-600 bg-violet-50/60 ring-2 ring-violet-500/25 dark:border-violet-400 dark:bg-violet-950/35"
                                : "border-slate-200 bg-white hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800/70"
                            }`}
                          >
                            <span
                              className={`admin-activity-type-icon admin-activity-type-icon--${def.tono} !h-9 !w-9 shrink-0`}
                            >
                              <Icon size={17} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <strong className="block truncate font-extrabold text-slate-900 dark:text-slate-100">
                                {type.nombre}
                              </strong>
                              <small className="line-clamp-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                {type.descripcion || def.descripcion}
                              </small>
                            </span>
                            {active ? (
                              <Check size={16} className="shrink-0 text-violet-600 dark:text-violet-300" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-700 dark:bg-slate-950/60">
                  <button
                    type="button"
                    className="admin-secondary-button !min-h-[2.45rem] !px-4 text-xs"
                    onClick={() => setPickerOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="admin-primary-button !min-h-[2.45rem] !px-4 text-xs"
                    onClick={confirmQuickCreator}
                  >
                    Continuar en {selectedPhaseForPicker?.nombre ?? "esta fase"}{" "}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </section>
            </div>,
            contenedorModal,
          )
        : null}

      <div className="mt-4 flex flex-col gap-3">
        {phasesWithActivities.phases.map((phase) => {
          const isCurrentPhase =
            Boolean(activeStepCode) && phase.codigo === activeStepCode;
          const empty = phase.items.length === 0;

          return (
            <div
              key={phase.codigo}
              className={`rounded-2xl border p-3.5 transition ${
                isCurrentPhase
                  ? "border-violet-300 bg-violet-50/40 dark:border-violet-500/50 dark:bg-violet-950/25"
                  : empty
                    ? "border-dashed border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/45"
                    : "border-slate-200 bg-white dark:border-slate-700/90 dark:bg-slate-900/80"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-black text-white"
                    style={{ backgroundColor: phase.colorAccent }}
                  >
                    {phase.numero}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-black text-slate-900 dark:text-slate-100">
                        {phase.nombre}
                      </strong>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                          empty
                            ? "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                        }`}
                      >
                        {empty
                          ? "Sin actividad"
                          : `${phase.items.length} ${phase.items.length === 1 ? "actividad" : "actividades"}`}
                      </span>
                      {isCurrentPhase ? (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-violet-700 dark:bg-violet-900/60 dark:text-violet-200">
                          Fase actual
                        </span>
                      ) : null}
                    </div>
                    {!compact ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {phase.descripcion}
                      </p>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openQuickCreator(phase.codigo)}
                  className={
                    empty
                      ? "admin-secondary-button !min-h-[2.15rem] !px-3 !py-1 text-xs font-extrabold !border-violet-300 !text-violet-700 dark:!border-violet-500/50 dark:!text-violet-200"
                      : "admin-secondary-button !min-h-[2.15rem] !px-3 !py-1 text-xs"
                  }
                >
                  <Plus size={14} />{" "}
                  {empty
                    ? `Agregar actividad en ${phase.nombre}`
                    : "Agregar otra"}
                </button>
              </div>

              {empty ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Esta fase aún no tiene actividades asignadas. Haz clic en «Agregar actividad en {phase.nombre}» si deseas sumar un reto o juego aquí.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-2">
                  {phase.items.map((activity) => {
                    const typeDef = getActivityTypeDefinition(
                      activity.tipo_actividad?.codigo,
                    );
                    const TypeIcon = typeDef.icono;
                    const globalIdx = globalIndexById.get(activity.id) ?? 0;

                    return (
                      <article
                        key={activity.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-700/80 dark:bg-slate-800/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {onMoveActivity ? (
                            <div className="flex flex-col items-center gap-0.5 text-slate-400">
                              <button
                                type="button"
                                disabled={globalIdx === 0}
                                onClick={() => onMoveActivity(activity.id, -1)}
                                aria-label={`Subir ${activity.titulo}`}
                                className="rounded p-0.5 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-700"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <span className="text-[10px] font-black text-slate-500">
                                {String(globalIdx + 1).padStart(2, "0")}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  globalIdx >= orderedActivities.length - 1
                                }
                                onClick={() => onMoveActivity(activity.id, 1)}
                                aria-label={`Bajar ${activity.titulo}`}
                                className="rounded p-0.5 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-700"
                              >
                                <ArrowDown size={13} />
                              </button>
                            </div>
                          ) : null}

                          <span
                            className={`admin-activity-type-icon admin-activity-type-icon--${typeDef.tono} !h-9 !w-9 shrink-0`}
                          >
                            <TypeIcon size={17} />
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                                {activity.titulo}
                              </strong>
                              <span className="rounded-md bg-violet-100/90 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
                                {activity.tipo_actividad?.nombre ?? typeDef.nombre}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                {activity.xp_recompensa} XP ·{" "}
                                {activity.obligatorio ? "Obligatoria" : "Opcional"}
                              </span>
                            </div>
                            {!compact && activity.consigna ? (
                              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                                {activity.consigna}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {onPreviewActivity ? (
                            <button
                              type="button"
                              onClick={() => onPreviewActivity(activity.id)}
                              className="admin-secondary-button !min-h-[2rem] !px-2.5 !py-1 text-xs"
                              title="Vista previa"
                            >
                              <Eye size={14} /> Probar
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onEditActivity(activity.id)}
                            className="admin-secondary-button !min-h-[2rem] !px-2.5 !py-1 text-xs font-bold"
                          >
                            <Pencil size={14} /> Editar
                          </button>
                          {onDuplicateActivity ? (
                            <button
                              type="button"
                              onClick={() => onDuplicateActivity(activity.id)}
                              aria-label={`Duplicar ${activity.titulo}`}
                              title="Duplicar actividad"
                              className="admin-icon-button !h-8 !w-8"
                            >
                              <Copy size={14} />
                            </button>
                          ) : null}
                          {onDeleteActivity ? (
                            <button
                              type="button"
                              onClick={() => onDeleteActivity(activity)}
                              aria-label={`Eliminar ${activity.titulo}`}
                              title="Eliminar actividad"
                              className="admin-icon-button admin-danger-icon !h-8 !w-8 !text-rose-600"
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {phasesWithActivities.unassigned.length > 0 ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-3.5 dark:border-rose-500/40 dark:bg-rose-950/30">
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-800 dark:text-rose-200">
              <Gamepad2 size={15} />
              <span>
                Actividades sin fase asignada ({phasesWithActivities.unassigned.length}) — haz clic en Editar para asignar su fase CRECER
              </span>
            </div>
            <div className="mt-2 flex flex-col gap-2">
              {phasesWithActivities.unassigned.map((activity) => (
                <div
                  key={activity.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs dark:border-rose-500/30 dark:bg-slate-900"
                >
                  <div>
                    <strong className="font-extrabold text-slate-900 dark:text-slate-100">
                      {activity.titulo}
                    </strong>{" "}
                    <span className="text-slate-500">
                      · {activity.tipo_actividad?.nombre ?? "Actividad"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditActivity(activity.id)}
                    className="admin-secondary-button !min-h-[1.95rem] !px-2.5 !py-1 text-xs font-bold"
                  >
                    <Pencil size={13} /> Editar y asignar fase
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
