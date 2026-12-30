import { describe, expect, it } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { DbClient } from "../../db/client";
import { crearSyncRepository } from "./sync.repository";

function contieneDateCrudoEnSql(valor: unknown, dialecto: PgDialect): boolean {
  if (!valor || typeof valor !== "object") return false;
  if ("queryChunks" in valor) {
    const query = dialecto.sqlToQuery(valor as SQL);
    return query.params.some((param) => param instanceof Date);
  }
  return false;
}

describe("sync.repository (seguridad SQL sin Date crudo en coalesce y validación por franja)", () => {
  it("marcarTemaCompletado, aplicarRespuestaActividad y aplicarActividadCompletada nunca interpolan Date crudo en sql``", async () => {
    const dialecto = new PgDialect();
    const setsCapturados: Record<string, unknown>[] = [];

    const dbMock = {
      insert() {
        return {
          values() {
            return {
              onConflictDoUpdate({ set }: { set: Record<string, unknown> }) {
                setsCapturados.push(set);
                for (const valor of Object.values(set)) {
                  if (contieneDateCrudoEnSql(valor, dialecto)) {
                    throw new TypeError(
                      'The "string" argument must be of type string or an instance of Buffer or ArrayBuffer. Received an instance of Date',
                    );
                  }
                }
                return Promise.resolve([]);
              },
            };
          },
        };
      },
    } as unknown as DbClient;

    const repo = crearSyncRepository({ db: dbMock });

    await repo.aplicarRespuestaActividad("u-1", "act-1", "tema-1", true);
    await repo.aplicarActividadCompletada("u-1", "act-2", "tema-1");
    await repo.marcarTemaCompletado("u-1", "tema-1");

    expect(setsCapturados.length).toBeGreaterThanOrEqual(5);
  });

  it("validarTemaCompletable evalúa las actividades de la franja del usuario (sin exigir actividades de otras edades)", async () => {
    let selectIndex = 0;
    const dbMock = {
      select() {
        return {
          from() {
            const chain = {
              leftJoin() {
                return chain;
              },
              where() {
                selectIndex++;
                if (selectIndex === 1) {
                  // tema
                  return { limit: async () => [{ xpRecompensa: 150 }] };
                }
                if (selectIndex === 2) {
                  // perfil.grupoEdadId (Embajadores)
                  return { limit: async () => [{ grupoEdadId: "4a69e67c-4fd3-4263-8f30-58416f323870" }] };
                }
                // conteos filtrados por franja: 2 de 2 actividades de Embajadores completadas
                return Promise.resolve([{ total: 2, completadas: 2 }]);
              },
            };
            return chain;
          },
        };
      },
    } as unknown as DbClient;

    const repo = crearSyncRepository({ db: dbMock });
    const res = await repo.validarTemaCompletable("u-1", "47a2e22f-86da-466f-92ff-1847d85de609");

    expect(res).toEqual({ xpOtorgada: 150 });
  });
});
