import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { solicitarConfirmacion } from "../componentes/ui/dialogo-confirmacion-global";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Compass,
  Copy,
  Eye,
  FilePenLine,
  FolderPlus,
  Gamepad2,
  Layers3,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  asegurarGrupoEdadEnTema,
  crearActividad,
  duplicarActividad,
  eliminarActividad,
  obtenerActividadesAdmin,
  obtenerPasosAdmin,
  type ActividadAdmin,
} from "@/features/admin/admin.api";
import { AdminSelect } from "@/features/admin/componentes/admin-select";
import {
  renderizarEnCapaModalAdmin,
  useContenedorModalAdmin,
} from "@/features/admin/componentes/admin-modal-portal";
import { resolverPasoTemaParaActividad } from "@/features/admin/hooks/use-theme-activities";
import { prepararOpcionesYConfiguracionActividad } from "@/features/admin/componentes/temas/activity-configuration";
import { resolverFranjasDelTema } from "@/features/admin/componentes/temas";
import { obtenerPasosCrecer } from "@/features/catalog/catalog.api";
import {
  type ActivityLibraryStatus,
  getActivityLibraryStatus,
  useAdminActivities,
} from "@/features/admin/hooks/use-admin-activities";
import { getActivityTypeDefinition } from "@/features/admin/componentes/temas/activity-type-catalog";
import "./admin-activities-studio.css";

export const Route = createFileRoute("/admin/actividades")({
  component: AdminActivitiesPage,
});

const STATUS_CARDS: Array<{
  id: ActivityLibraryStatus;
  label: string;
  helper: string;
  tone: "violet" | "emerald" | "amber" | "slate";
  icon: typeof Gamepad2;
}> = [
  {
    id: "todas",
    label: "Total en banco",
    helper: "Todas las experiencias",
    tone: "violet",
    icon: Layers3,
  },
  {
    id: "publicada",
    label: "Publicadas",
    helper: "Activas para estudiantes",
    tone: "emerald",
    icon: CheckCircle2,
  },
  {
    id: "revision",
    label: "En revisión",
    helper: "Pendientes de aprobación",
    tone: "amber",
    icon: Clock3,
  },
  {
    id: "borrador",
    label: "Borradores",
    helper: "En edición o preparación",
    tone: "slate",
    icon: FilePenLine,
  },
];

type DropdownOption = {
  value: string;
  label: string;
  sublabel?: string;
  count?: number;
  icon?: ReactNode;
  dotColor?: string | null;
};

function AdminActivitiesPage() {
  const page = useAdminActivities();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const contenedorModal = useContenedorModalAdmin();

  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [openDropdown, setOpenDropdown] = useState<
    "tipo" | "tema" | "senda" | "franja" | null
  >(null);
  const [temaFilterQuery, setTemaFilterQuery] = useState("");
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [themeSearch, setThemeSearch] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [cloneSource, setCloneSource] = useState<ActividadAdmin | null>(null);
  const [targetThemeId, setTargetThemeId] = useState("");
  const [targetAgeId, setTargetAgeId] = useState("");
  const [targetStepId, setTargetStepId] = useState("");
  const [cloneTitle, setCloneTitle] = useState("");
  const [cloning, setCloning] = useState(false);
  const filterBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (filterBarRef.current && target && !filterBarRef.current.contains(target)) {
        setOpenDropdown(null);
      }
      if (target && !(target as HTMLElement).closest?.(".activity-library-card__menu")) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenDropdown(null);
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "activities"] });

  const facetCounts = useMemo(() => {
    const byTheme: Record<string, number> = {};
    const bySenda: Record<string, number> = {};
    const byAge: Record<string, number> = {};
    for (const act of page.allActivities) {
      if (act.tema_id) byTheme[act.tema_id] = (byTheme[act.tema_id] ?? 0) + 1;
      const sendaId = act.tema?.senda?.id;
      if (sendaId) bySenda[sendaId] = (bySenda[sendaId] ?? 0) + 1;
      if (act.grupo_edad_id) byAge[act.grupo_edad_id] = (byAge[act.grupo_edad_id] ?? 0) + 1;
    }
    return { byTheme, bySenda, byAge };
  }, [page.allActivities]);

  const sortedTypes = useMemo(() => {
    return [...page.activityTypesBase].sort((a, b) => {
      const diff = (page.typeCounts[b.codigo] ?? 0) - (page.typeCounts[a.codigo] ?? 0);
      return diff !== 0 ? diff : a.nombre.localeCompare(b.nombre, "es");
    });
  }, [page.activityTypesBase, page.typeCounts]);

  const targetStepsQuery = useQuery({
    queryKey: ["admin", "theme", targetThemeId, "steps"],
    queryFn: () => obtenerPasosAdmin(targetThemeId),
    enabled: Boolean(cloneSource && targetThemeId),
  });
  const crecerStepsQuery = useQuery({
    queryKey: ["catalog", "crecer-steps"],
    queryFn: obtenerPasosCrecer,
    staleTime: 1000 * 60 * 60,
    enabled: Boolean(cloneSource),
  });

  const targetTheme = useMemo(
    () => page.temasBase.find((t) => t.id === targetThemeId) ?? null,
    [page.temasBase, targetThemeId],
  );
  const targetAgeOptions = useMemo(
    () => resolverFranjasDelTema(page.ageGroupsBase, targetTheme?.grupos_edad),
    [page.ageGroupsBase, targetTheme?.grupos_edad],
  );

  const targetStepOptions = useMemo(() => {
    const existing = targetStepsQuery.data ?? [];
    const catalog = [...(crecerStepsQuery.data ?? [])].sort((a, b) => a.orden - b.orden);
    if (!catalog.length) return existing.map((s) => ({ id: s.id, nombre: s.tipo_paso?.nombre ?? "Momento" }));
    return catalog.map((tipo) => {
      const match = existing.find((s) => s.tipo_paso?.id === tipo.id || s.tipo_paso?.codigo === tipo.codigo);
      return {
        id: match?.id ?? `crecer:${tipo.id}`,
        nombre: match ? (match.tipo_paso?.nombre ?? tipo.nombre) : `${tipo.nombre} (se creará al copiar)`,
      };
    });
  }, [crecerStepsQuery.data, targetStepsQuery.data]);

  useEffect(() => {
    if (!cloneSource) return;
    if (!targetAgeOptions.some((g) => g.id === targetAgeId)) {
      setTargetAgeId(targetAgeOptions[0]?.id ?? "");
    }
  }, [cloneSource, targetAgeId, targetAgeOptions]);

  useEffect(() => {
    if (!cloneSource) return;
    if (!targetStepOptions.some((s) => s.id === targetStepId)) {
      setTargetStepId(targetStepOptions[0]?.id ?? "");
    }
  }, [cloneSource, targetStepId, targetStepOptions]);

  const openCloneDialog = (activity: ActividadAdmin) => {
    const otroTema = page.temasBase.find((t) => t.id !== activity.tema_id) ?? page.temasBase[0];
    setCloneSource(activity);
    setTargetThemeId(otroTema?.id ?? activity.tema_id);
    setTargetAgeId(activity.grupo_edad_id || page.ageGroupsBase[0]?.id || "");
    setTargetStepId("");
    setCloneTitle(activity.titulo);
  };

  const confirmarClonarEnTema = async () => {
    if (!cloneSource || !targetThemeId || !targetAgeId || !targetStepId) {
      toast.error("Elige el tema, la franja de edad y el momento CRECER destino.");
      return;
    }

    try {
      setCloning(true);
      const pasoSeleccionado = targetStepOptions.find((s) => s.id === targetStepId);
      const pasoIdResuelto = await resolverPasoTemaParaActividad({
        themeId: targetThemeId,
        pasoIdSeleccionado: targetStepId,
        grupoEdadId: targetAgeId,
        pasoNombre: pasoSeleccionado?.nombre,
      });
      const existentesDestino = await obtenerActividadesAdmin({
        tema_id: targetThemeId,
        grupo_edad_id: targetAgeId,
        limit: 200,
      });

      const codigo = cloneSource.tipo_actividad?.codigo ?? "";
      const { configuracion, opciones } = prepararOpcionesYConfiguracionActividad(
        codigo,
        cloneSource.configuracion ?? {},
        cloneSource.opciones ?? [],
      );

      await crearActividad({
        tema_id: targetThemeId,
        paso_id: pasoIdResuelto,
        grupo_edad_id: targetAgeId,
        tipo_actividad_id: cloneSource.tipo_actividad_id,
        titulo: cloneTitle.trim() || cloneSource.titulo,
        consigna: cloneSource.consigna,
        retroalimentacion: cloneSource.retroalimentacion ?? undefined,
        orden: existentesDestino.actividades.length + 1,
        xp_recompensa: cloneSource.xp_recompensa,
        limite_tiempo_seg: cloneSource.limite_tiempo_seg,
        dificultad: (cloneSource.dificultad as "facil" | "normal" | "dificil") ?? "facil",
        obligatorio: cloneSource.obligatorio,
        configuracion,
        opciones,
      });

      if (!targetTheme?.grupos_edad?.length) {
        await asegurarGrupoEdadEnTema(targetThemeId, targetAgeId, targetTheme?.grupos_edad);
      }
      await invalidate();
      setCloneSource(null);
      toast.success(`Actividad copiada al tema “${targetTheme?.titulo ?? "destino"}”`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo copiar la actividad");
    } finally {
      setCloning(false);
    }
  };

  const duplicateMutation = useMutation({
    mutationFn: duplicarActividad,
    onSuccess: async () => {
      await invalidate();
      toast.success("Actividad duplicada");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo duplicar"),
  });

  const deleteMutation = useMutation({
    mutationFn: eliminarActividad,
    onSuccess: async () => {
      await invalidate();
      toast.success("Actividad eliminada");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo eliminar"),
  });

  const matchingThemes = useMemo(() => {
    const query = themeSearch.trim().toLocaleLowerCase("es");
    return page.temasBase
      .filter((theme) => !query || theme.titulo.toLocaleLowerCase("es").includes(query))
      .slice(0, 14);
  }, [page.temasBase, themeSearch]);

  const openEditor = (activity: ActividadAdmin, tab: "contexto" | "preview" = "contexto") => {
    navigate({
      to: "/admin/temas/$themeId/activities",
      params: { themeId: activity.tema_id },
      search: { form: "editar", actividadId: activity.id, tab },
    });
  };

  const typeOptions: DropdownOption[] = useMemo(() => {
    return sortedTypes.map((type) => {
      const def = getActivityTypeDefinition(type.codigo);
      const Icon = def.icono;
      return {
        value: type.codigo,
        label: def.nombre || type.nombre,
        sublabel: type.nombre !== def.nombre ? type.nombre : def.descripcion,
        count: page.typeCounts[type.codigo] ?? 0,
        icon: (
          <span className={`admin-activity-type-icon admin-activity-type-icon--${def.tono} !h-7 !w-7 !rounded-lg`}>
            <Icon size={15} />
          </span>
        ),
      };
    });
  }, [page.typeCounts, sortedTypes]);

  const themeOptions: DropdownOption[] = useMemo(() => {
    const q = temaFilterQuery.trim().toLocaleLowerCase("es");
    return page.temasBase
      .filter((t) => !q || t.titulo.toLocaleLowerCase("es").includes(q))
      .map((theme) => ({
        value: theme.id,
        label: theme.titulo,
        sublabel: theme.senda?.nombre ?? "Sin senda",
        count: facetCounts.byTheme[theme.id] ?? 0,
      }));
  }, [facetCounts.byTheme, page.temasBase, temaFilterQuery]);

  const sendaOptions: DropdownOption[] = useMemo(() => {
    return page.sendasBase.map((path) => ({
      value: path.id,
      label: path.nombre,
      count: facetCounts.bySenda[path.id] ?? 0,
      dotColor: path.color_hex,
    }));
  }, [facetCounts.bySenda, page.sendasBase]);

  const ageOptions: DropdownOption[] = useMemo(() => {
    return page.ageGroupsBase.map((group) => ({
      value: group.id,
      label: group.nombre,
      sublabel:
        group.edad_minima != null && group.edad_maxima != null
          ? `${group.edad_minima}–${group.edad_maxima} años`
          : undefined,
      count: facetCounts.byAge[group.id] ?? 0,
    }));
  }, [facetCounts.byAge, page.ageGroupsBase]);

  const selectedTypeObj = page.activityTypesBase.find((t) => t.codigo === page.selectedTypeCode);
  const selectedTypeDef = page.selectedTypeCode ? getActivityTypeDefinition(page.selectedTypeCode) : null;
  const selectedTemaObj = page.temasBase.find((t) => t.id === page.selectedTemaId);
  const selectedSendaObj = page.sendasBase.find((s) => s.id === page.selectedSendaId);
  const selectedAgeObj = page.ageGroupsBase.find((g) => g.id === page.selectedAgeGroupId);

  return (
    <div className="activity-library-v2">
      {/* Encabezado y métricas rápidas clicables */}
      <header className="activity-library-hero-card">
        <div className="activity-library-hero-card__top">
          <div className="activity-library-v2__heading">
            <span className="activity-library-v2__icon">
              <Gamepad2 size={24} />
            </span>
            <div>
              <span className="admin-eyebrow">Biblioteca editorial · CRECER</span>
              <h1>Catálogo de actividades</h1>
              <p>
                Explora, prueba y reutiliza dinámicas interactivas organizadas por formato, lección, senda y edad.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="admin-primary-button shrink-0"
            onClick={() => setShowThemePicker(true)}
          >
            <Plus size={17} /> Nueva actividad
          </button>
        </div>

        <div className="activity-library-kpi-grid" role="tablist" aria-label="Filtrar por estado editorial">
          {STATUS_CARDS.map((card) => {
            const Icon = card.icon;
            const active = page.activeStatus === card.id;
            return (
              <button
                key={card.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => page.setActiveStatus(card.id)}
                className={`activity-library-kpi activity-library-kpi--${card.tone} ${
                  active ? "is-active" : ""
                }`}
              >
                <span className="activity-library-kpi__icon">
                  <Icon size={18} />
                </span>
                <span className="activity-library-kpi__copy">
                  <strong>{page.statusCounts[card.id]}</strong>
                  <span>{card.label}</span>
                  <small>{card.helper}</small>
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Panel de búsqueda, menús desplegables personalizados y chips visuales */}
      <section
        ref={filterBarRef}
        className="activity-library-filter-panel"
        aria-label="Filtros de actividades"
      >
        <div className="activity-library-filter-panel__top">
          <label className="activity-library-search flex-1">
            <Search size={17} />
            <input
              value={page.searchValue}
              onChange={(event) => page.setSearchValue(event.target.value)}
              placeholder="Buscar por título, consigna, tema o tipo de actividad…"
            />
            {page.searchValue ? (
              <button
                type="button"
                onClick={() => page.setSearchValue("")}
                aria-label="Borrar búsqueda"
                className="activity-library-search__clear"
              >
                <X size={14} />
              </button>
            ) : null}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {page.hasFilters ? (
              <button
                type="button"
                className="activity-library-reset-btn"
                onClick={() => {
                  page.clearFilters();
                  setTemaFilterQuery("");
                }}
              >
                <RotateCcw size={14} /> Restablecer filtros
              </button>
            ) : null}

            <div className="activity-library-view-toggle" role="group" aria-label="Modo de visualización">
              <button
                type="button"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                className={viewMode === "grid" ? "is-active" : ""}
                title="Vista en tarjetas"
              >
                <LayoutGrid size={15} />
                <span>Tarjetas</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={viewMode === "list" ? "is-active" : ""}
                title="Vista en lista"
              >
                <List size={15} />
                <span>Lista</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 menús desplegables personalizados bien distribuidos */}
        <div className="activity-library-dropdown-row">
          <ActivityFilterDropdown
            label="Formato"
            placeholder="Todos los tipos"
            activeValue={page.selectedTypeCode}
            activeLabel={selectedTypeDef?.nombre || selectedTypeObj?.nombre}
            leadingIcon={<Gamepad2 size={15} />}
            totalCount={page.statusCounts.todas}
            isOpen={openDropdown === "tipo"}
            onToggle={() => setOpenDropdown(openDropdown === "tipo" ? null : "tipo")}
            options={typeOptions}
            wideMenu
            onSelect={(val) => {
              page.setSelectedTypeCode(val);
              setOpenDropdown(null);
            }}
          />

          <ActivityFilterDropdown
            label="Tema"
            placeholder="Todos los temas"
            activeValue={page.selectedTemaId}
            activeLabel={selectedTemaObj?.titulo}
            leadingIcon={<BookOpen size={15} />}
            totalCount={page.statusCounts.todas}
            isOpen={openDropdown === "tema"}
            onToggle={() => setOpenDropdown(openDropdown === "tema" ? null : "tema")}
            options={themeOptions}
            searchValue={temaFilterQuery}
            onSearchChange={setTemaFilterQuery}
            searchPlaceholder="Filtrar tema por nombre…"
            onSelect={(val) => {
              page.setSelectedTemaId(val);
              setOpenDropdown(null);
            }}
          />

          <ActivityFilterDropdown
            label="Senda"
            placeholder="Todas las sendas"
            activeValue={page.selectedSendaId}
            activeLabel={selectedSendaObj?.nombre}
            leadingIcon={<Compass size={15} />}
            activeDotColor={selectedSendaObj?.color_hex}
            totalCount={page.statusCounts.todas}
            isOpen={openDropdown === "senda"}
            onToggle={() => setOpenDropdown(openDropdown === "senda" ? null : "senda")}
            options={sendaOptions}
            onSelect={(val) => {
              page.setSelectedSendaId(val);
              setOpenDropdown(null);
            }}
          />

          <ActivityFilterDropdown
            label="Franja"
            placeholder="Todas las franjas"
            activeValue={page.selectedAgeGroupId}
            activeLabel={selectedAgeObj?.nombre}
            leadingIcon={<Users size={15} />}
            totalCount={page.statusCounts.todas}
            isOpen={openDropdown === "franja"}
            onToggle={() => setOpenDropdown(openDropdown === "franja" ? null : "franja")}
            options={ageOptions}
            onSelect={(val) => {
              page.setSelectedAgeGroupId(val);
              setOpenDropdown(null);
            }}
          />
        </div>

        {/* Cinta visual rápida por formato interactivo */}
        {sortedTypes.length > 0 ? (
          <div className="activity-library-type-strip" aria-label="Acceso rápido por formato">
            <button
              type="button"
              aria-pressed={page.selectedTypeCode === ""}
              onClick={() => page.setSelectedTypeCode("")}
              className={`activity-type-pill ${page.selectedTypeCode === "" ? "is-active" : ""}`}
            >
              <Sparkles size={13} />
              <span>Todos</span>
              <strong>{page.statusCounts.todas}</strong>
            </button>
            {sortedTypes.map((type) => {
              const def = getActivityTypeDefinition(type.codigo);
              const Icon = def.icono;
              const count = page.typeCounts[type.codigo] ?? 0;
              const active = page.selectedTypeCode === type.codigo;
              return (
                <button
                  key={type.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    page.setSelectedTypeCode(active ? "" : type.codigo)
                  }
                  className={`activity-type-pill activity-type-pill--${def.tono} ${
                    active ? "is-active" : ""
                  } ${count === 0 ? "is-empty" : ""}`}
                >
                  <Icon size={13} />
                  <span>{def.nombre || type.nombre}</span>
                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Resultados */}
      <section className="activity-library-v2__results">
        <header className="activity-library-results-header">
          <div>
            <span className="admin-eyebrow">Resultados filtrados</span>
            <h2>
              {page.filteredTotal} {page.filteredTotal === 1 ? "actividad encontrada" : "actividades encontradas"}
            </h2>
          </div>
          <p>
            Prueba la experiencia interactiva como estudiante, edita sus preguntas o reutilízala en otro tema.
          </p>
        </header>

        {page.isLoading ? (
          <div className="admin-activity-loading">
            <Loader2 className="animate-spin" />
            <span>Cargando banco de actividades…</span>
          </div>
        ) : page.isError ? (
          <div className="admin-activity-error">
            <strong>No se pudo cargar la biblioteca</strong>
            <button type="button" onClick={() => void invalidate()}>
              Reintentar
            </button>
          </div>
        ) : page.activities.length === 0 ? (
          <div className="admin-activity-empty-state">
            <span>
              <Search size={24} />
            </span>
            <h3>No encontramos actividades con esos filtros</h3>
            <p>Prueba limpiando algún filtro o crea una nueva actividad interactiva para tus lecciones.</p>
            {page.hasFilters ? (
              <button type="button" className="admin-secondary-button" onClick={page.clearFilters}>
                Limpiar filtros
              </button>
            ) : null}
          </div>
        ) : viewMode === "grid" ? (
          <div className="activity-library-cards-grid">
            {page.activities.map((activity) => {
              const definition = getActivityTypeDefinition(activity.tipo_actividad?.codigo);
              const Icon = definition.icono;
              const status = getActivityLibraryStatus(activity);
              const sendaColor = activity.tema?.senda?.color_hex ?? "#7c3aed";

              return (
                <article key={activity.id} className="activity-library-card">
                  <div className="activity-library-card__header">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`admin-activity-type-icon admin-activity-type-icon--${definition.tono}`}
                      >
                        <Icon size={20} />
                      </span>
                      <div className="min-w-0">
                        <span className="activity-library-card__format">
                          {definition.nombre || activity.tipo_actividad?.nombre || "Actividad"}
                        </span>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={status} />
                          <span className="activity-library-card__xp">+{activity.xp_recompensa} XP</span>
                        </div>
                      </div>
                    </div>

                    <div className="activity-library-card__menu">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(openMenuId === activity.id ? null : activity.id)}
                        aria-label="Más acciones"
                        className="admin-icon-button !h-8 !w-8 !rounded-lg"
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      {openMenuId === activity.id ? (
                        <div role="menu" className="activity-library-card__menu-popover">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              openCloneDialog(activity);
                            }}
                          >
                            <FolderPlus size={15} /> Usar en otro tema
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              duplicateMutation.mutate(activity.id);
                            }}
                          >
                            <Copy size={15} /> Duplicar aquí
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="activity-library-row__delete"
                            onClick={async () => {
                              setOpenMenuId(null);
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
                          >
                            <Trash2 size={15} /> Eliminar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="activity-library-card__body">
                    <h3>{activity.titulo}</h3>
                    <p>{activity.consigna || "Sin consigna registrada."}</p>
                  </div>

                  <div className="activity-library-card__context">
                    <div className="activity-library-card__theme">
                      <BookOpen size={13} className="shrink-0 text-violet-600 dark:text-violet-400" />
                      <strong className="truncate">{activity.tema?.titulo ?? "Tema sin nombre"}</strong>
                    </div>
                    <div className="activity-library-card__tags">
                      <span className="inline-flex items-center gap-1.5">
                        <i
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: sendaColor }}
                        />
                        {activity.tema?.senda?.nombre ?? "Sin senda"}
                      </span>
                      <span>{activity.grupo_edad?.nombre ?? "Sin franja"}</span>
                      <span>{formatDifficulty(activity.dificultad)}</span>
                    </div>
                  </div>

                  <footer className="activity-library-card__footer">
                    <small>{formatDate(activity.actualizado_en ?? activity.creado_en)}</small>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCloneDialog(activity)}
                        title="Copiar a otro tema"
                        className="activity-card-btn activity-card-btn--ghost"
                      >
                        <FolderPlus size={14} />
                        <span className="hidden sm:inline">Copiar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(activity, "preview")}
                        className="activity-card-btn activity-card-btn--secondary"
                      >
                        <Eye size={14} /> Probar
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(activity)}
                        className="activity-card-btn activity-card-btn--primary"
                      >
                        <Pencil size={14} /> Editar
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="activity-library-list">
            {page.activities.map((activity) => {
              const definition = getActivityTypeDefinition(activity.tipo_actividad?.codigo);
              const Icon = definition.icono;
              const status = getActivityLibraryStatus(activity);
              return (
                <article key={activity.id} className="activity-library-row">
                  <span className={`admin-activity-type-icon admin-activity-type-icon--${definition.tono}`}>
                    <Icon size={20} />
                  </span>
                  <div className="activity-library-row__copy">
                    <div className="activity-library-row__title">
                      <h3>{activity.titulo}</h3>
                      <StatusBadge status={status} />
                    </div>
                    <p>{activity.consigna}</p>
                    <div className="admin-activity-meta">
                      <span>{definition.nombre || activity.tipo_actividad?.nombre}</span>
                      <span>{activity.grupo_edad?.nombre ?? "Sin franja"}</span>
                      <span>+{activity.xp_recompensa} XP</span>
                      <span>{formatDifficulty(activity.dificultad)}</span>
                    </div>
                  </div>
                  <div className="activity-library-row__context">
                    <strong>{activity.tema?.titulo ?? "Tema sin nombre"}</strong>
                    <span>{activity.tema?.senda?.nombre ?? "Sin senda"}</span>
                    <small>{formatDate(activity.actualizado_en ?? activity.creado_en)}</small>
                  </div>
                  <div className="activity-library-row__actions">
                    <button
                      type="button"
                      onClick={() => openEditor(activity, "preview")}
                      className="activity-card-btn activity-card-btn--secondary"
                    >
                      <Eye size={14} /> Probar
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditor(activity)}
                      className="activity-card-btn activity-card-btn--primary"
                    >
                      <Pencil size={14} /> Editar
                    </button>
                    <div className="activity-library-card__menu">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(openMenuId === activity.id ? null : activity.id)}
                        aria-label="Más acciones"
                        className="admin-icon-button !h-8 !w-8 !rounded-lg"
                      >
                        <MoreHorizontal size={16} />
                      </button>
                      {openMenuId === activity.id ? (
                        <div role="menu" className="activity-library-card__menu-popover">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              openCloneDialog(activity);
                            }}
                          >
                            <FolderPlus size={15} /> Usar en otro tema
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              duplicateMutation.mutate(activity.id);
                            }}
                          >
                            <Copy size={15} /> Duplicar aquí
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="activity-library-row__delete"
                            onClick={async () => {
                              setOpenMenuId(null);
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
                          >
                            <Trash2 size={15} /> Eliminar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className="activity-library-pagination">
          <span>
            Mostrando{" "}
            <strong>
              {page.filteredTotal ? (page.paginaActual - 1) * page.porPagina + 1 : 0}–
              {Math.min(page.paginaActual * page.porPagina, page.filteredTotal)}
            </strong>{" "}
            de <strong>{page.filteredTotal}</strong>
          </span>
          <div className="activity-library-pagination__controls">
            <button
              type="button"
              disabled={page.paginaActual === 1}
              onClick={() => page.setPaginaActual(page.paginaActual - 1)}
              aria-label="Página anterior"
            >
              <ArrowLeft size={16} />
            </button>
            <strong>
              Página {page.paginaActual} de {page.totalPages}
            </strong>
            <button
              type="button"
              disabled={page.paginaActual === page.totalPages}
              onClick={() => page.setPaginaActual(page.paginaActual + 1)}
              aria-label="Página siguiente"
            >
              <ArrowRight size={16} />
            </button>
          </div>
          <div className="activity-library-pagination__size" role="group" aria-label="Elementos por página">
            {[12, 24, 48].map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={page.porPagina === size}
                onClick={() => page.setPorPagina(size)}
                className={page.porPagina === size ? "is-active" : ""}
              >
                {size} / pág
              </button>
            ))}
          </div>
        </footer>
      </section>

      {showThemePicker
        ? renderizarEnCapaModalAdmin(
            <div
              className="activity-theme-picker-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.currentTarget === event.target) setShowThemePicker(false);
              }}
            >
              <section
                className="activity-theme-picker"
                role="dialog"
                aria-modal="true"
                aria-labelledby="activity-theme-picker-title"
              >
                <header>
                  <div>
                    <span className="admin-eyebrow">Nueva actividad</span>
                    <h2 id="activity-theme-picker-title">¿En qué tema la quieres crear?</h2>
                    <p>
                      Cada actividad pertenece a una lección y franja de edad para integrarse en su recorrido CRECER.
                      Cuando quieras reutilizarla, podrás copiarla a otros temas.
                    </p>
                  </div>
                  <button type="button" onClick={() => setShowThemePicker(false)} aria-label="Cerrar">
                    <X size={19} />
                  </button>
                </header>
                <div className="activity-theme-picker__toolbar">
                  <label className="activity-library-search min-w-[220px] flex-1">
                    <Search size={17} />
                    <input
                      autoFocus
                      value={themeSearch}
                      onChange={(event) => setThemeSearch(event.target.value)}
                      placeholder="Buscar tema…"
                    />
                  </label>
                  <button
                    type="button"
                    className="admin-secondary-button shrink-0 !px-3.5 !py-2 text-xs"
                    onClick={() => navigate({ to: "/admin/temas/new" })}
                  >
                    <Plus size={14} /> Crear tema nuevo
                  </button>
                </div>
                <div className="activity-theme-picker__list">
                  {matchingThemes.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() =>
                        navigate({
                          to: "/admin/temas/$themeId/activities",
                          params: { themeId: theme.id },
                          search: { form: "nueva", tab: "contexto" },
                        })
                      }
                    >
                      <span>
                        <FilePenLine size={17} />
                      </span>
                      <div>
                        <strong>{theme.titulo}</strong>
                        <small>{theme.estado === "publicado" ? "Publicado" : "Borrador"}</small>
                      </div>
                      <ArrowRight size={17} />
                    </button>
                  ))}
                  {!matchingThemes.length ? (
                    <div className="activity-theme-picker__empty">
                      <Search size={20} />
                      <p>No se encontraron temas.</p>
                    </div>
                  ) : null}
                </div>
              </section>
            </div>,
            contenedorModal,
          )
        : null}

      {cloneSource
        ? renderizarEnCapaModalAdmin(
            <div
              className="activity-theme-picker-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.currentTarget === event.target) setCloneSource(null);
              }}
            >
              <section
                className="activity-theme-picker w-full max-w-lg"
                role="dialog"
                aria-modal="true"
                aria-labelledby="clone-activity-title"
              >
                <header>
                  <div>
                    <span className="admin-eyebrow">Reutilizar actividad</span>
                    <h2 id="clone-activity-title">Usar en otro tema o franja</h2>
                    <p>
                      Copia “{cloneSource.titulo}” con sus preguntas y configuración hacia el tema destino.
                    </p>
                  </div>
                  <button type="button" onClick={() => setCloneSource(null)} aria-label="Cerrar">
                    <X size={19} />
                  </button>
                </header>
                <div className="activity-theme-picker__body text-sm">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Título en el destino
                    </span>
                    <input
                      value={cloneTitle}
                      onChange={(e) => setCloneTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-transparent px-3.5 py-2.5 text-sm dark:border-slate-700"
                    />
                  </label>
                  <div className="block space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Tema destino
                    </span>
                    <AdminSelect
                      variant="field"
                      ariaLabel="Tema destino"
                      searchable
                      searchPlaceholder="Buscar tema destino…"
                      value={targetThemeId}
                      onChange={setTargetThemeId}
                      options={page.temasBase.map((theme) => ({
                        value: theme.id,
                        label: theme.titulo,
                      }))}
                    />
                  </div>
                  <div className="block space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Franja de edad destino
                    </span>
                    {targetAgeOptions.length === 1 ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-sm font-extrabold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200">
                        {targetAgeOptions[0]!.nombre} · Franja única del tema
                      </div>
                    ) : (
                      <AdminSelect
                        variant="field"
                        ariaLabel="Franja de edad destino"
                        value={targetAgeId}
                        onChange={setTargetAgeId}
                        options={targetAgeOptions.map((group) => ({
                          value: group.id,
                          label: group.nombre,
                        }))}
                      />
                    )}
                  </div>
                  <div className="block space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Momento CRECER
                    </span>
                    <AdminSelect
                      variant="field"
                      ariaLabel="Momento CRECER"
                      value={targetStepId}
                      onChange={setTargetStepId}
                      options={targetStepOptions.map((step) => ({
                        value: step.id,
                        label: step.nombre,
                      }))}
                    />
                  </div>
                </div>
                <div className="activity-theme-picker__footer">
                  <button
                    type="button"
                    className="admin-secondary-button"
                    onClick={() => setCloneSource(null)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="admin-primary-button"
                    disabled={cloning}
                    onClick={() => void confirmarClonarEnTema()}
                  >
                    {cloning ? "Copiando..." : "Copiar actividad al tema"}
                  </button>
                </div>
              </section>
            </div>,
            contenedorModal,
          )
        : null}
    </div>
  );
}

function ActivityFilterDropdown({
  label,
  placeholder,
  activeValue,
  activeLabel,
  leadingIcon,
  activeDotColor,
  totalCount,
  isOpen,
  onToggle,
  options,
  wideMenu = false,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  onSelect,
}: {
  label: string;
  placeholder: string;
  activeValue: string;
  activeLabel?: string | null;
  leadingIcon: ReactNode;
  activeDotColor?: string | null;
  totalCount: number;
  isOpen: boolean;
  onToggle: () => void;
  options: DropdownOption[];
  wideMenu?: boolean;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onSelect: (value: string) => void;
}) {
  const hasSelection = Boolean(activeValue);

  return (
    <div className={`activity-custom-select ${isOpen ? "is-open" : ""}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Filtrar por ${label.toLowerCase()}`}
        onClick={onToggle}
        className={`activity-custom-select__trigger ${hasSelection ? "is-filtered" : ""}`}
      >
        <span className="activity-custom-select__lead">
          {activeDotColor ? (
            <i
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: activeDotColor }}
            />
          ) : (
            leadingIcon
          )}
        </span>
        <span className="activity-custom-select__text">
          <small>{label}</small>
          <strong>{activeLabel || placeholder}</strong>
        </span>
        {hasSelection ? (
          <span
            role="button"
            tabIndex={0}
            aria-label={`Quitar filtro de ${label.toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onSelect("");
              }
            }}
            className="activity-custom-select__clear"
          >
            <X size={13} />
          </span>
        ) : (
          <ChevronDown
            size={16}
            className={`activity-custom-select__chevron ${isOpen ? "rotate-180" : ""}`}
          />
        )}
      </button>

      {isOpen ? (
        <div
          role="listbox"
          aria-label={`Opciones de ${label.toLowerCase()}`}
          className={`activity-custom-select__popover ${
            wideMenu ? "activity-custom-select__popover--wide" : ""
          }`}
        >
          {typeof onSearchChange === "function" ? (
            <div className="activity-custom-select__search">
              <Search size={14} />
              <input
                autoFocus
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder || "Buscar…"}
              />
              {searchValue ? (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label="Limpiar búsqueda"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            className={`activity-custom-select__list ${
              wideMenu ? "activity-custom-select__list--grid" : ""
            }`}
          >
            <button
              type="button"
              role="option"
              aria-selected={!activeValue}
              onClick={() => onSelect("")}
              className={`activity-custom-select__option ${!activeValue ? "is-selected" : ""} ${
                wideMenu ? "col-span-full" : ""
              }`}
            >
              <span className="activity-custom-select__option-main">
                <span className="activity-custom-select__all-badge">
                  <Sparkles size={13} />
                </span>
                <span>
                  <strong>{placeholder}</strong>
                  <small>Mostrar todas las opciones disponibles</small>
                </span>
              </span>
              <span className="activity-custom-select__option-meta">
                <em className="activity-custom-select__count">{totalCount}</em>
                {!activeValue ? <Check size={15} className="text-violet-600 dark:text-violet-300" /> : null}
              </span>
            </button>

            {options.map((opt) => {
              const selected = opt.value === activeValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => onSelect(opt.value)}
                  className={`activity-custom-select__option ${selected ? "is-selected" : ""}`}
                >
                  <span className="activity-custom-select__option-main">
                    {opt.icon ? (
                      opt.icon
                    ) : opt.dotColor ? (
                      <i
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full ring-2 ring-black/5"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    ) : null}
                    <span className="min-w-0">
                      <strong className="truncate">{opt.label}</strong>
                      {opt.sublabel ? <small className="truncate">{opt.sublabel}</small> : null}
                    </span>
                  </span>
                  <span className="activity-custom-select__option-meta">
                    {typeof opt.count === "number" ? (
                      <em className="activity-custom-select__count">{opt.count}</em>
                    ) : null}
                    {selected ? <Check size={15} className="text-violet-600 dark:text-violet-300" /> : null}
                  </span>
                </button>
              );
            })}

            {options.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">Sin coincidencias.</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StatusBadge({ status }: { status: "publicada" | "revision" | "borrador" }) {
  if (status === "publicada") {
    return (
      <span className="activity-status activity-status--published">
        <CheckCircle2 size={12} /> Publicada
      </span>
    );
  }
  if (status === "revision") {
    return (
      <span className="activity-status activity-status--review">
        <Clock3 size={12} /> En revisión
      </span>
    );
  }
  return <span className="activity-status activity-status--draft">Borrador</span>;
}

function formatDifficulty(value: string) {
  if (value === "dificil") return "Difícil";
  if (value === "normal") return "Normal";
  return "Fácil";
}

function formatDate(value?: string | null) {
  if (!value) return "Sin fecha";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha";
  return new Intl.DateTimeFormat("es-EC", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
