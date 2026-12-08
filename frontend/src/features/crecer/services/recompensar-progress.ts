import type { ResultadoEnvioProgreso } from "@/features/progress/progress.api";
import type { EventoProgreso } from "@/shared/api/api";

type RegistrarEventos<T = ResultadoEnvioProgreso | undefined> = (
  eventos: EventoProgreso[],
) => Promise<T>;

export async function completarTema<T = ResultadoEnvioProgreso | undefined>(
  temaId: string,
  pasoId: string | undefined,
  registrarEventos: RegistrarEventos<T>,
): Promise<T> {
  return registrarEventos([
    {
      evento_id_cliente: crypto.randomUUID(),
      tipo_evento: "tema_completado",
      tema_id: temaId,
      paso_id: pasoId,
      ocurrido_en_cliente: new Date().toISOString(),
    },
  ]);
}
