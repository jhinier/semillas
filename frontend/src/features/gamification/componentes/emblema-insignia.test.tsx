import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmblemaInsignia } from "./emblema-insignia";

describe("EmblemaInsignia", () => {
  it("renderiza emblemas vectoriales diferenciados cuando no hay imagen", () => {
    const htmlTema = renderToStaticMarkup(
      <EmblemaInsignia codigo="primera_leccion" codigoCriterio="temas_completados" valorCriterio={1} />,
    );
    const htmlRacha = renderToStaticMarkup(
      <EmblemaInsignia codigo="racha_siete_dias" codigoCriterio="dias_racha" valorCriterio={7} />,
    );
    const htmlReto = renderToStaticMarkup(
      <EmblemaInsignia codigo="explorador_palabra" codigoCriterio="actividades_completadas" valorCriterio={10} />,
    );

    expect(htmlTema).toContain("logro-emblema");
    expect(htmlTema).toContain(">1<");
    expect(htmlRacha).toContain(">7d<");
    expect(htmlReto).toContain(">10<");
    expect(htmlTema).not.toEqual(htmlRacha);
  });

  it("renderiza contenedor de imagen cuadrada cuando existe urlIcono pública", () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <EmblemaInsignia
          codigo="personalizada"
          urlIcono="https://cdn.ejemplo.com/insignia.png"
          nombre="Especial"
        />
      </QueryClientProvider>,
    );
    expect(html).toContain("logro-emblema--imagen");
    expect(html).toContain("https://cdn.ejemplo.com/insignia.png");
  });
});
