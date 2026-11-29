import { Check, Plus, Trash2, X } from "lucide-react";
import { crearIdFila, type Afirmacion } from "../activity-config-utils";

export function VerdaderoFalsoBuilder({
  afirmaciones,
  onChange,
}: {
  afirmaciones: Afirmacion[];
  onChange: (afirmaciones: Afirmacion[]) => void;
}) {
  const filas = afirmaciones.length
    ? afirmaciones
    : [{ id: crearIdFila("afirmacion"), texto: "", es_verdadero: true }];

  return (
    <fieldset className="admin-config-builder__group">
      <legend>Afirmaciones</legend>
      <p>Escribe cada afirmación y marca si es verdadera o falsa.</p>
      {filas.map((afirmacion, indice) => (
        <div
          className="admin-config-row admin-config-row--statement"
          key={afirmacion.id}
        >
          <input
            aria-label={`Afirmación ${indice + 1}`}
            placeholder="Ej. Jesús enseñó a amar al prójimo…"
            value={afirmacion.texto}
            onChange={(event) =>
              onChange(
                filas.map((fila, posicion) =>
                  posicion === indice ? { ...fila, texto: event.target.value } : fila,
                ),
              )
            }
          />
          <div
            role="radiogroup"
            aria-label={`Valor de la afirmación ${indice + 1}`}
            className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              role="radio"
              aria-checked={afirmacion.es_verdadero}
              onClick={() =>
                onChange(
                  filas.map((fila, posicion) =>
                    posicion === indice ? { ...fila, es_verdadero: true } : fila,
                  ),
                )
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                afirmacion.es_verdadero
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Check size={13} /> Verdadera
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!afirmacion.es_verdadero}
              onClick={() =>
                onChange(
                  filas.map((fila, posicion) =>
                    posicion === indice ? { ...fila, es_verdadero: false } : fila,
                  ),
                )
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                !afirmacion.es_verdadero
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <X size={13} /> Falsa
            </button>
          </div>
          <button
            type="button"
            className="admin-icon-button !h-8 !w-8 !text-red-500"
            aria-label={`Eliminar afirmación ${indice + 1}`}
            onClick={() => onChange(filas.filter((_, posicion) => posicion !== indice))}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="admin-secondary-button w-fit"
        onClick={() =>
          onChange([...filas, { id: crearIdFila("afirmacion"), texto: "", es_verdadero: true }])
        }
      >
        <Plus size={14} /> Agregar afirmación
      </button>
    </fieldset>
  );
}
