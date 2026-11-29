import { useState } from "react";
import { PanelSeccionAdmin } from "@/componentes/ui/panel-seccion-admin";
import { AdminSelect } from "../admin-select";

type BarData = {
  dia: string;
  valor: number;
};

type WeeklyProgressChartProps = {
  datos: BarData[];
  onPeriodoChange?: (periodo: string) => void;
};

export function WeeklyProgressChart({ datos, onPeriodoChange }: WeeklyProgressChartProps) {
  const [periodo, setPeriodo] = useState("esta_semana");

  const handleSelect = (val: string) => {
    setPeriodo(val);
    onPeriodoChange?.(val);
  };

  // Find max value to normalize heights
  const maxValor = Math.max(...datos.map((d) => d.valor), 1);

  return (
    <PanelSeccionAdmin
      titulo="Progreso semanal"
      descripcion="Contenido publicado por semana"
      accion={
        <div className="min-w-[145px]">
          <AdminSelect
            size="sm"
            variant="filter"
            align="right"
            ariaLabel="Periodo del progreso semanal"
            value={periodo}
            onChange={handleSelect}
            options={[
              { value: "esta_semana", label: "Esta semana" },
              { value: "mes_pasado", label: "Mes pasado" },
            ]}
          />
        </div>
      }
      contenidoClassName="border-b border-slate-100 pb-1"
    >
      <div className="flex h-[180px] items-end justify-between select-none px-2 pt-6">
        {datos.map((d, idx) => {
          const percentageHeight = Math.round((d.valor / maxValor) * 80);
          return (
            <div key={idx} className="group flex flex-1 flex-col items-center">
              <span className="mb-1.5 text-[10px] font-bold text-neutro-oscuro-max opacity-80 transition-opacity group-hover:opacity-100">
                {d.valor}
              </span>
              <div
                className="w-4 cursor-pointer rounded-t-lg bg-primario transition-all duration-500 ease-out hover:bg-primario-oscuro sm:w-6"
                style={{ height: `${percentageHeight}%` }}
              />
              <span className="mt-2 text-[10px] font-bold uppercase leading-none text-neutro">
                {d.dia}
              </span>
            </div>
          );
        })}
      </div>
    </PanelSeccionAdmin>
  );
}
