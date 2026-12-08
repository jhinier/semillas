/**
 * Normaliza `actividad.configuracion` garantizando un objeto plano,
 * incluso cuando filas heredadas en Supabase guardan JSON doblemente serializado como cadena.
 */
export function normalizarConfiguracionActividad(raw: unknown): Record<string, unknown> {
  let valor: unknown = raw;
  for (let intento = 0; intento < 2 && typeof valor === "string"; intento++) {
    const recortado = valor.trim();
    if (!recortado) return {};
    try {
      valor = JSON.parse(recortado);
    } catch {
      return {};
    }
  }
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return {};
}
