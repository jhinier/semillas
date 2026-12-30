import { describe, expect, it } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql as drizzleSql } from "drizzle-orm";
import { schema, type DbClient } from "../../db/client";
import { crearProgressRepository } from "./progress.repository";

type EstadoSimulado = {
  temas: Map<string, { xpRecompensa: number; pasosObligatorios: number }>;
  eventos: Array<{
    id: string;
    usuarioId: string;
    idEventoCliente: string;
    tipoEvento: string;
    temaId: string | null;
    pasoId: string | null;
    actividadId: string | null;
    xpOtorgada: number;
  }>;
  progresoTema: Map<
    string,
    {
      usuarioId: string;
      temaId: string;
      estado: string;
      porcentaje: number;
      ultimoPasoId: string | null;
      iniciadoEn: Date | null;
      completadoEn: Date | null;
      actualizadoEn: Date;
    }
  >;
  progresoActividad: Map<
    string,
    {
      usuarioId: string;
      actividadId: string;
      intentos: number;
      mejorPuntaje: number;
      completado: boolean;
      completadoEn: Date | null;
      actualizadoEn: Date;
    }
  >;
  logrosGanados: Set<string>;
  rawDateParamDetected: boolean;
};

function inspeccionarParamsSql(valor: unknown, dialecto: PgDialect): boolean {
  if (!valor || typeof valor !== "object") return false;
  // Detectar instancias SQL de Drizzle y validar que ningún parámetro interpolado sea un Date crudo
  if ("queryChunks" in valor) {
    const query = dialecto.sqlToQuery(valor as ReturnType<typeof drizzleSql>);
    return query.params.some((param) => param instanceof Date);
  }
  return false;
}

function crearDbProgresoEnMemoria(temasIniciales: Array<{ id: string; xpRecompensa: number; pasosObligatorios: number }>) {
  const dialecto = new PgDialect();
  const estado: EstadoSimulado = {
    temas: new Map(temasIniciales.map((t) => [t.id, { xpRecompensa: t.xpRecompensa, pasosObligatorios: t.pasosObligatorios }])),
    eventos: [],
    progresoTema: new Map(),
    progresoActividad: new Map(),
    logrosGanados: new Set(),
    rawDateParamDetected: false,
  };

  let lastInsertTemaId: string | null = null;
  let lastInsertUsuarioId: string | null = null;

  const dbMock = {
    select(campos?: Record<string, unknown>) {
      return {
        from(tabla: unknown) {
          const ejecutar = () => {
            if (tabla === schema.progresoTemaUsuario && !campos) {
              return [...estado.progresoTema.values()];
            }
            if (tabla === schema.progresoActividadUsuario && !campos) {
              return [...estado.progresoActividad.values()];
            }
            if (tabla === schema.tema) {
              const t = lastInsertTemaId ? estado.temas.get(lastInsertTemaId) : undefined;
              return t ? [{ xpRecompensa: t.xpRecompensa }] : [];
            }
            if (tabla === schema.pasoTema) {
              const t = lastInsertTemaId ? estado.temas.get(lastInsertTemaId) : undefined;
              return [{ count: t?.pasosObligatorios ?? 0 }];
            }
            if (tabla === schema.eventoProgreso && campos && "count" in campos) {
              const pasosUnicos = new Set(
                estado.eventos
                  .filter(
                    (e) =>
                      e.usuarioId === lastInsertUsuarioId &&
                      e.temaId === lastInsertTemaId &&
                      e.tipoEvento === "bloque_completado" &&
                      e.pasoId,
                  )
                  .map((e) => e.pasoId),
              );
              return [{ count: pasosUnicos.size }];
            }
            if (tabla === schema.eventoProgreso && campos && "id" in campos) {
              const encontrado = estado.eventos.find(
                (e) =>
                  e.usuarioId === lastInsertUsuarioId &&
                  e.temaId === lastInsertTemaId &&
                  e.tipoEvento === "tema_completado" &&
                  e.xpOtorgada > 0,
              );
              return encontrado ? [{ id: encontrado.id }] : [];
            }
            if (tabla === schema.logro) {
              return [
                {
                  id: "logro-primer-tema",
                  codigo: "primer_tema",
                  nombre: "Primer tema completado",
                  descripcion: "Completaste tu primer tema",
                  codigoCriterio: "temas_completados",
                  valorCriterio: 1,
                  bonoXp: 25,
                  urlIcono: null,
                  activo: true,
                },
              ];
            }
            if (tabla === schema.logroUsuario) {
              return [...estado.logrosGanados].map((logroId) => ({ logroId }));
            }
            if (tabla === schema.progresoTemaUsuario && campos && "total" in campos) {
              const total = [...estado.progresoTema.values()].filter(
                (p) => p.usuarioId === lastInsertUsuarioId && p.estado === "completado",
              ).length;
              return [{ total }];
            }
            return [];
          };

          const resultado = {
            where() {
              const filas = ejecutar();
              return Object.assign(Promise.resolve(filas), {
                limit: async () => filas.slice(0, 1),
              });
            },
          };
          return resultado;
        },
      };
    },
    insert(tabla: unknown) {
      return {
        values(valores: Record<string, unknown>) {
          if (typeof valores.temaId === "string") lastInsertTemaId = valores.temaId;
          if (typeof valores.usuarioId === "string") lastInsertUsuarioId = valores.usuarioId;

          const validarSet = (setObj: Record<string, unknown>) => {
            for (const v of Object.values(setObj)) {
              if (inspeccionarParamsSql(v, dialecto)) {
                estado.rawDateParamDetected = true;
                throw new TypeError(
                  'The "string" argument must be of type string or an instance of Buffer or ArrayBuffer. Received an instance of Date',
                );
              }
            }
          };

          return {
            onConflictDoNothing() {
              if (tabla === schema.eventoProgreso) {
                const duplicado = estado.eventos.some(
                  (e) =>
                    e.usuarioId === valores.usuarioId &&
                    e.idEventoCliente === valores.idEventoCliente,
                );
                if (duplicado) {
                  return { returning: async () => [] };
                }
                const creado = {
                  id: `ev-${estado.eventos.length + 1}`,
                  usuarioId: String(valores.usuarioId),
                  idEventoCliente: String(valores.idEventoCliente),
                  tipoEvento: String(valores.tipoEvento),
                  temaId: (valores.temaId as string | null) ?? null,
                  pasoId: (valores.pasoId as string | null) ?? null,
                  actividadId: (valores.actividadId as string | null) ?? null,
                  xpOtorgada: Number(valores.xpOtorgada ?? 0),
                };
                estado.eventos.push(creado);
                return { returning: async () => [creado] };
              }
              if (tabla === schema.logroUsuario) {
                estado.logrosGanados.add(String(valores.logroId));
                return Promise.resolve([]);
              }
              return { returning: async () => [] };
            },
            onConflictDoUpdate({ set }: { set: Record<string, unknown> }) {
              validarSet(set);

              if (tabla === schema.progresoTemaUsuario) {
                const clave = `${valores.usuarioId}:${valores.temaId}`;
                const previo = estado.progresoTema.get(clave);
                const nuevoEstado =
                  previo?.estado === "completado" || valores.estado === "completado"
                    ? "completado"
                    : "en_progreso";
                const nuevoPorcentaje =
                  nuevoEstado === "completado"
                    ? 100
                    : Math.max(previo?.porcentaje ?? 0, Number(valores.porcentaje ?? 0));
                estado.progresoTema.set(clave, {
                  usuarioId: String(valores.usuarioId),
                  temaId: String(valores.temaId),
                  estado: nuevoEstado,
                  porcentaje: nuevoPorcentaje,
                  ultimoPasoId:
                    (valores.ultimoPasoId as string | null) ?? previo?.ultimoPasoId ?? null,
                  iniciadoEn: previo?.iniciadoEn ?? (valores.iniciadoEn as Date) ?? new Date(),
                  completadoEn:
                    nuevoEstado === "completado"
                      ? previo?.completadoEn ?? (valores.completadoEn as Date) ?? new Date()
                      : null,
                  actualizadoEn: (valores.actualizadoEn as Date) ?? new Date(),
                });
              }

              if (tabla === schema.progresoActividadUsuario) {
                const clave = `${valores.usuarioId}:${valores.actividadId}`;
                const previo = estado.progresoActividad.get(clave);
                estado.progresoActividad.set(clave, {
                  usuarioId: String(valores.usuarioId),
                  actividadId: String(valores.actividadId),
                  intentos: (previo?.intentos ?? 0) + 1,
                  mejorPuntaje: Math.max(previo?.mejorPuntaje ?? 0, Number(valores.mejorPuntaje ?? 0)),
                  completado: Boolean(previo?.completado || valores.completado),
                  completadoEn: previo?.completadoEn ?? (valores.completadoEn as Date) ?? new Date(),
                  actualizadoEn: (valores.actualizadoEn as Date) ?? new Date(),
                });
              }

              return Promise.resolve([]);
            },
          };
        },
      };
    },
  } as unknown as DbClient;

  return {
    dbMock,
    estado,
    setContexto(usuarioId: string, temaId: string) {
      lastInsertUsuarioId = usuarioId;
      lastInsertTemaId = temaId;
    },
  };
}

describe("progress.repository (regresión 83% → 100% y tema sin pasos)", () => {
  const TEMA_AMOR_DE_DIOS = "47a2e22f-86da-466f-92ff-1847d85de609";
  const TEMA_PARABOLAS = "fc54e07e-6ed2-4541-909d-041cfc679b81";

  it("invitado completa los 6 pasos CRECER de El Amor de Dios: pasa de 83% a 100% completado, otorga 150 XP y desbloquea insignia sin Date crudo en SQL", async () => {
    const { dbMock, estado, setContexto } = crearDbProgresoEnMemoria([
      { id: TEMA_AMOR_DE_DIOS, xpRecompensa: 150, pasosObligatorios: 6 },
    ]);
    const repo = crearProgressRepository(dbMock);
    const guestId = "656cb70a-300d-4d51-a115-bc036310c15d";
    const pasos = ["paso-1", "paso-2", "paso-3", "paso-4", "paso-5"];

    setContexto(guestId, TEMA_AMOR_DE_DIOS);

    for (let i = 0; i < pasos.length; i++) {
      await repo.registrarEvento(guestId, {
        evento_id_cliente: `ev-paso-${i + 1}`,
        tipo_evento: "bloque_completado",
        tema_id: TEMA_AMOR_DE_DIOS,
        paso_id: pasos[i],
      });
    }

    const trasPaso5 = estado.progresoTema.get(`${guestId}:${TEMA_AMOR_DE_DIOS}`);
    expect(trasPaso5?.porcentaje).toBe(83);
    expect(trasPaso5?.estado).toBe("en_progreso");

    // Paso 6: Recompensar → tema_completado
    const resultadoFinal = await repo.registrarEvento(guestId, {
      evento_id_cliente: "ev-recompensar",
      tipo_evento: "tema_completado",
      tema_id: TEMA_AMOR_DE_DIOS,
      paso_id: "paso-6-recompensar",
    });

    expect(estado.rawDateParamDetected).toBe(false);
    expect(resultadoFinal?.data?.xpOtorgada).toBe(150);
    expect(resultadoFinal?.logrosGanados.map((l) => l.codigo)).toContain("primer_tema");

    const progresoFinal = await repo.obtenerProgresoPropio(guestId);
    expect(progresoFinal.themes).toHaveLength(1);
    expect(progresoFinal.themes[0]?.estado).toBe("completado");
    expect(progresoFinal.themes[0]?.porcentaje).toBe(100);
    expect(progresoFinal.themes[0]?.completadoEn).not.toBeNull();

    // Idempotencia: reenviar tema_completado no duplica XP ni degrada 100%
    const repetido = await repo.registrarEvento(guestId, {
      evento_id_cliente: "ev-recompensar-2",
      tipo_evento: "tema_completado",
      tema_id: TEMA_AMOR_DE_DIOS,
      paso_id: "paso-6-recompensar",
    });
    expect(repetido).toBeNull();
    const xpTotal = estado.eventos.reduce((acc, ev) => acc + ev.xpOtorgada, 0);
    expect(xpTotal).toBe(150);
  });

  it("invitado completa Jesús enseña con parábolas (0 pasos en paso_tema): registra actividades, no queda en 0% y pasa a 100% completado", async () => {
    const { dbMock, estado, setContexto } = crearDbProgresoEnMemoria([
      { id: TEMA_PARABOLAS, xpRecompensa: 150, pasosObligatorios: 0 },
    ]);
    const repo = crearProgressRepository(dbMock);
    const guestId = "656cb70a-300d-4d51-a115-bc036310c15d";
    setContexto(guestId, TEMA_PARABOLAS);

    await repo.registrarEvento(guestId, {
      evento_id_cliente: "ev-inicio-parabolas",
      tipo_evento: "tema_iniciado",
      tema_id: TEMA_PARABOLAS,
    });

    await repo.registrarEvento(guestId, {
      evento_id_cliente: "ev-act-video",
      tipo_evento: "actividad_completada",
      tema_id: TEMA_PARABOLAS,
      actividad_id: "4ef94143-5b9a-4ed9-ab80-ecad6a2348f5",
      xp_otorgada: 10,
      puntaje: 100,
    });

    expect(estado.progresoActividad.get(`${guestId}:4ef94143-5b9a-4ed9-ab80-ecad6a2348f5`)?.completado).toBe(true);
    expect(estado.progresoTema.get(`${guestId}:${TEMA_PARABOLAS}`)?.estado).toBe("en_progreso");

    const res = await repo.registrarEvento(guestId, {
      evento_id_cliente: "ev-fin-parabolas",
      tipo_evento: "tema_completado",
      tema_id: TEMA_PARABOLAS,
    });

    expect(estado.rawDateParamDetected).toBe(false);
    expect(res?.data?.xpOtorgada).toBe(150);

    const progresoFinal = await repo.obtenerProgresoPropio(guestId);
    const fila = progresoFinal.themes.find((t) => t.temaId === TEMA_PARABOLAS);
    expect(fila?.estado).toBe("completado");
    expect(fila?.porcentaje).toBe(100);
  });

  it("usuario autenticado (Google/Correo) completa un tema de punta a punta y conserva 100% tras recargar", async () => {
    const { dbMock, estado, setContexto } = crearDbProgresoEnMemoria([
      { id: TEMA_AMOR_DE_DIOS, xpRecompensa: 150, pasosObligatorios: 6 },
    ]);
    const repo = crearProgressRepository(dbMock);
    const authUserId = "8c401c0b-7e51-4fa0-9b29-3fc03478d205";
    setContexto(authUserId, TEMA_AMOR_DE_DIOS);

    await repo.registrarEvento(authUserId, {
      evento_id_cliente: "ev-auth-1",
      tipo_evento: "tema_completado",
      tema_id: TEMA_AMOR_DE_DIOS,
      paso_id: "39d0aedd-2517-4ef3-bb3d-bb8d3c812292",
    });

    expect(estado.rawDateParamDetected).toBe(false);
    const progreso = await repo.obtenerProgresoPropio(authUserId);
    expect(progreso.themes[0]).toMatchObject({
      usuarioId: authUserId,
      temaId: TEMA_AMOR_DE_DIOS,
      estado: "completado",
      porcentaje: 100,
    });
  });
});
