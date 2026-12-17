import type { Actividad } from "@/shared/api/api";

/**
 * Normaliza `actividad.configuracion` devolviendo siempre un objeto plano.
 * Soporta filas heredadas donde `configuracion` llegó serializada como cadena JSON (1 o 2 veces).
 */
export function normalizarConfiguracionActividadRaw(raw: unknown): Record<string, unknown> {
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

function textoNoVacio(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function tieneElementos(valor: unknown): boolean {
  return Array.isArray(valor) && valor.length > 0;
}

/**
 * Determina si una actividad tiene configuración interactiva mínima para completarse.
 * Evita que una actividad incompleta o mal configurada bloquee de forma permanente el avance de CRECER.
 */
export function esActividadCompletable(actividad: Actividad): boolean {
  const config = normalizarConfiguracionActividadRaw(actividad.configuracion);
  const codigo = (actividad.tipo_actividad?.codigo ?? "").toLowerCase();
  const tieneOpcionesServidor = tieneElementos(actividad.opciones);

  switch (codigo) {
    case "sopa_letras":
      return (
        Array.isArray(config.palabras) &&
        config.palabras.some((palabra) => typeof palabra === "string" && palabra.trim().length > 0)
      );

    case "completar_versiculo": {
      const fraseBase =
        textoNoVacio(config.versiculo_con_huecos) ||
        textoNoVacio(config.frase) ||
        textoNoVacio(config.texto_completo);
      if (!fraseBase) return false;
      if (/_{2,}/.test(fraseBase)) return true;
      const palabrasOcultas = Array.isArray(config.palabras_ocultas) ? config.palabras_ocultas : [];
      const opcionCorrecta = actividad.opciones?.find((o) => o.correcta)?.texto;
      const respuestaUnica =
        textoNoVacio(config.respuesta) ||
        textoNoVacio(palabrasOcultas[0]) ||
        textoNoVacio(opcionCorrecta);
      return Boolean(respuestaUnica && fraseBase.includes(respuestaUnica));
    }

    case "arrastrar_soltar":
    case "ordenar_secuencia":
      return tieneElementos(config.items);

    case "verdadero_falso":
      return (
        tieneElementos(config.afirmaciones) ||
        Boolean(textoNoVacio(config.enunciado)) ||
        (tieneOpcionesServidor && Boolean(textoNoVacio(actividad.consigna) || textoNoVacio(actividad.titulo)))
      );

    case "relacionar_pares":
    case "relacionar_conceptos":
    case "tarjetas_memoria":
    case "flashcards":
    case "memoria":
      return tieneElementos(config.pares) || tieneOpcionesServidor;

    case "cuestionario":
      return tieneOpcionesServidor || tieneElementos(config.preguntas) || tieneElementos(config.opciones);

    case "aventura_decisiones":
      return tieneElementos(config.escenas);

    case "actividad_audio":
    case "audio":
      return (
        Boolean(
          textoNoVacio(config.audio_recurso_id) ||
            textoNoVacio(config.recurso_audio_id) ||
            textoNoVacio(config.audio_url),
        ) ||
        tieneElementos(config.opciones) ||
        tieneOpcionesServidor
      );

    case "actividad_video":
    case "video":
      return (
        Boolean(
          textoNoVacio(config.video_recurso_id) ||
            textoNoVacio(config.recurso_id) ||
            textoNoVacio(config.video_url),
        ) ||
        tieneElementos(config.opciones) ||
        tieneOpcionesServidor
      );

    case "rompecabezas":
      return Boolean(
        textoNoVacio(config.imagen) ||
          textoNoVacio(config.imagen_url) ||
          textoNoVacio(config.imagen_recurso_id) ||
          textoNoVacio(config.recurso_id),
      );

    default:
      return true;
  }
}
