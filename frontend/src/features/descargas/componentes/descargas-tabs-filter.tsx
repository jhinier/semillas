import { ArrowUpDown, Search, X } from "lucide-react";
import { AdminSelect } from "@/features/admin/componentes/admin-select";
import type { FiltroDescarga, OrdenDescarga } from "../hooks/use-descargas-page";

export interface DescargasTabsFilterProps {
  activeTab: FiltroDescarga;
  onTabChange: (tab: FiltroDescarga) => void;
  counts: { total: number; descargados: number; disponibles: number; actualizaciones: number };
  sortOrder: OrdenDescarga;
  onSortChange: (sort: OrdenDescarga) => void;
  searchQuery: string;
  onSearchChange: (search: string) => void;
}

const tabs: Array<{ id: FiltroDescarga; label: string; countKey: keyof DescargasTabsFilterProps["counts"] }> = [
  { id: "todos", label: "Todos", countKey: "total" },
  { id: "descargados", label: "En mi dispositivo", countKey: "descargados" },
  { id: "disponibles", label: "Por descargar", countKey: "disponibles" },
  { id: "actualizaciones", label: "Actualizaciones", countKey: "actualizaciones" },
];

export function DescargasTabsFilter({ activeTab, onTabChange, counts, sortOrder, onSortChange, searchQuery, onSearchChange }: DescargasTabsFilterProps) {
  return <section className="downloads-filters" aria-label="Filtros de descargas">
    <div className="downloads-filters__tabs" role="tablist" aria-label="Estado de descarga">
      {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} className={`downloads-filter-tab ${activeTab === tab.id ? "is-active" : ""}`} onClick={() => onTabChange(tab.id)}><span>{tab.label}</span><span className="downloads-filter-tab__count">{counts[tab.countKey]}</span></button>)}
    </div>
    <div className="downloads-filters__tools">
      <label className="downloads-search"><Search size={19} aria-hidden="true" /><span className="sr-only">Buscar temas para descargar</span><input type="search" value={searchQuery} onChange={(event) => onSearchChange(event.target.value)} placeholder="Buscar por título o Senda" />{searchQuery && <button type="button" onClick={() => onSearchChange("")} aria-label="Limpiar búsqueda"><X size={17} /></button>}</label>
      <div className="downloads-sort">
        <span>Ordenar</span>
        <AdminSelect
          variant="filter"
          size="lg"
          ariaLabel="Ordenar descargas"
          leadingIcon={<ArrowUpDown size={15} />}
          value={sortOrder}
          onChange={(val) => onSortChange(val as OrdenDescarga)}
          options={[
            { value: "recientes", label: "Más recientes" },
            { value: "nombre", label: "Nombre" },
            { value: "tamano", label: "Mayor tamaño" },
          ]}
        />
      </div>
    </div>
  </section>;
}
