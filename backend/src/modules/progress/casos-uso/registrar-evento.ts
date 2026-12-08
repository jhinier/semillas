import type { ProgressRepository } from "../progress.repository";

type Dependencias = { progreso: ProgressRepository };

type Entrada = {
  evento_id_cliente: string;
  tipo_evento: string;
  tema_id?: string;
  paso_id?: string;
  actividad_id?: string;
  correcta?: boolean;
  puntaje?: number;
  xp_otorgada?: number;
  datos?: Record<string, unknown>;
  ocurrido_en_cliente?: string;
  dispositivo_id?: string;
};

export function crearCasoRegistrarEvento({ progreso }: Dependencias) {
  return async function registrarEvento(usuarioId: string, entrada: Entrada) {
    const resultado = await progreso.registrarEvento(usuarioId, entrada);

    if (!resultado) {
      return {
        duplicado: true,
        ya_completada: true,
        xp_otorgada: 0,
        logros_ganados: [],
        mensaje: "Evento ya procesado",
      };
    }

    const { data, logrosGanados, yaCompletada, xpOtorgada } = resultado;

    if (!data) {
      return {
        duplicado: true,
        ya_completada: Boolean(yaCompletada),
        xp_otorgada: 0,
        logros_ganados: logrosGanados ?? [],
        mensaje: "Evento ya procesado",
      };
    }

    return {
      duplicado: false,
      ya_completada: Boolean(yaCompletada),
      xp_otorgada: Number((data as { xpOtorgada?: number }).xpOtorgada ?? xpOtorgada ?? 0),
      evento: data,
      logros_ganados: logrosGanados ?? [],
    };
  };
}
