import { describe, expect, it } from "bun:test";
import {
  calcularXpEventoFusionado,
  fusionarDatosPerfilExistente,
} from "./usuario.repository";

describe("SG-29 fusión de invitado sobre cuenta Google existente", () => {
  it("Escenario A: conserva XP una sola vez cuando el tema/actividad es nuevo para la cuenta destino", () => {
    const temasDestino = new Set<string>(["tema-previo"]);
    const actividadesDestino = new Set<string>(["act-previa"]);

    expect(
      calcularXpEventoFusionado(
        { tipoEvento: "tema_completado", temaId: "tema-nuevo", actividadId: null, xpOtorgada: 50 },
        temasDestino,
        actividadesDestino
      )
    ).toBe(50);

    expect(
      calcularXpEventoFusionado(
        { tipoEvento: "actividad_respondida", temaId: "tema-nuevo", actividadId: "act-nueva", xpOtorgada: 15 },
        temasDestino,
        actividadesDestino
      )
    ).toBe(15);
  });

  it("Escenario B: evita duplicar XP cuando el tema o actividad ya estaba completado en la cuenta destino", () => {
    const temasDestino = new Set<string>(["tema-ya-completado"]);
    const actividadesDestino = new Set<string>(["act-ya-completada"]);

    expect(
      calcularXpEventoFusionado(
        { tipoEvento: "tema_completado", temaId: "tema-ya-completado", actividadId: null, xpOtorgada: 50 },
        temasDestino,
        actividadesDestino
      )
    ).toBe(0);

    expect(
      calcularXpEventoFusionado(
        { tipoEvento: "actividad_completada", temaId: "tema-ya-completado", actividadId: "act-ya-completada", xpOtorgada: 20 },
        temasDestino,
        actividadesDestino
      )
    ).toBe(0);
  });

  it("Escenario C: nunca sobrescribe apodo, avatar ni franja existentes en la cuenta Google destino", () => {
    const parche = fusionarDatosPerfilExistente(
      {
        apodo: "Anthony",
        grupoEdadId: "uuid-embajadores",
        claveAvatar: "4",
      },
      {
        apodo: "InvitadoTemp",
        grupoEdadId: "uuid-semillas",
        claveAvatar: "1",
      }
    );

    expect(parche).toBeNull();
  });

  it("Escenario C (parcial): rellena solo campos vacíos o por defecto si el perfil destino estaba incompleto", () => {
    const parche = fusionarDatosPerfilExistente(
      {
        apodo: "Semillero",
        grupoEdadId: null,
        claveAvatar: null,
      },
      {
        apodo: "Mateo",
        grupoEdadId: "uuid-exploradores",
        claveAvatar: "3",
      }
    );

    expect(parche).toEqual({
      apodo: "Mateo",
      grupoEdadId: "uuid-exploradores",
      claveAvatar: "3",
    });
  });
});
