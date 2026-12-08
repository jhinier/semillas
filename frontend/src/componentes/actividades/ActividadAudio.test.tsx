import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Actividad } from "../../shared/api/api";
import { ActividadAudio } from "./ActividadAudio";

function crearActividad(configuracion: Actividad["configuracion"]): Actividad {
  return {
    id: "actividad-audio-1",
    tema_id: "tema-1",
    paso_id: null,
    grupo_edad_id: "grupo-1",
    tipo_actividad_id: "tipo-audio",
    titulo: "Canto de gratitud",
    consigna: "Escucha la canción.",
    orden: 1,
    xp_recompensa: 10,
    dificultad: "facil",
    limite_tiempo_seg: null,
    obligatorio: true,
    retroalimentacion: null,
    configuracion,
    tipo_actividad: null,
    opciones: [],
  };
}

describe("ActividadAudio", () => {
  it("usa audio_url configurada cuando contiene una URL no vacía", () => {
    const html = renderToStaticMarkup(
      <ActividadAudio
        actividad={crearActividad({ audio_url: " https://media.example/canto.mp3 " })}
        onComplete={() => undefined}
      />,
    );

    expect(html).toContain('src="https://media.example/canto.mp3"');
    expect(html).not.toContain("SoundHelix-Song-1.mp3");
  });

  it("muestra estado vacío cuando no hay una URL ni opciones configuradas", () => {
    const html = renderToStaticMarkup(
      <ActividadAudio actividad={crearActividad({ audio_url: "   " })} onComplete={() => undefined} />,
    );

    expect(html).toContain("Esta actividad aún no tiene un audio configurado.");
    expect(html).not.toContain("SoundHelix-Song-1.mp3");
  });

  it("normaliza opciones en arreglo de cadenas heredadas", () => {
    const html = renderToStaticMarkup(
      <ActividadAudio
        actividad={crearActividad({
          pregunta: "¿Qué aprendiste sobre Dios?",
          opciones: ["Dios me cuida", "Dios está lejos"],
          respuesta_correcta: 0,
        })}
        onComplete={() => undefined}
      />,
    );

    expect(html).toContain("¿Qué aprendiste sobre Dios?");
    expect(html).toContain("Dios me cuida");
    expect(html).toContain("Dios está lejos");
  });
});
