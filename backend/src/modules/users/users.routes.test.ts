import { describe, expect, it } from "bun:test";
import { createMiddleware } from "hono/factory";
import type { AppBindings } from "../../config/env";
import type { DbClient } from "../../db/client";
import { crearModuloUsuarios } from "./users.routes";

describe("users.routes", () => {
  it("reclama una cuenta invitada para una sesión autenticada", async () => {
    const actualizacion: Record<string, unknown>[] = [];

    let selectCallCount = 0;

    const dbMock = {
      transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(dbMock),
      update() {
        return {
          set(datos: Record<string, unknown>) {
            actualizacion.push(datos);

            return {
              where() {
                return {
                  returning: async () => [
                    {
                      id: "usuario-invitado",
                      rol: "usuario",
                      proveedor: "google",
                      nombre_visible: "Visitante",
                      correo: "semillero@ejemplo.com"
                    }
                  ]
                };
              }
            };
          }
        };
      },
      select() {
        return {
          from() {
            return {
              where() {
                return {
                  limit: async () => {
                    selectCallCount++;

                    if (selectCallCount === 1) {
                      return [];
                    }

                    return [
                      {
                        id: "perfil-1",
                        usuarioId: "usuario-invitado",
                        apodo: "Visitante",
                        grupoEdadId: null,
                        urlAvatar: null,
                        claveAvatar: null,
                        prefiereAudio: false,
                        tamanoTextoPreferido: "mediano"
                      }
                    ];
                  }
                };
              }
            };
          }
        };
      }
    } as unknown as DbClient;

    const authMiddlewareStub = createMiddleware<AppBindings>(async (c, next) => {
      c.set("user", {
        id: "usuario-invitado",
        role: "invitado",
        displayName: "Visitante",
        email: null,
        provider: "invitado"
      });

      c.set("authSessionUser", {
        id: "auth-1",
        displayName: "Semillero",
        email: "semillero@ejemplo.com",
        provider: "google"
      });

      await next();
    });

    const app = crearModuloUsuarios({ db: dbMock, authMiddleware: authMiddlewareStub });

    const response = await app.fetch(new Request("http://localhost/vincular-cuenta", { method: "POST" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");

    const body = (await response.json()) as {
      exito: true;
      datos: {
        usuario: { id: string; proveedor: string; correo: string | null };
        perfil: { id: string } | null;
        vinculada: boolean;
      };
    };

    expect(body.datos.vinculada).toBe(true);
    expect(body.datos.usuario.id).toBe("usuario-invitado");
    expect(body.datos.usuario.proveedor).toBe("google");
    expect(body.datos.usuario.correo).toBe("semillero@ejemplo.com");
    expect(body.datos.perfil?.id).toBe("perfil-1");
    expect(actualizacion[0]).toMatchObject({
      idExterno: "auth-1",
      proveedor: "google",
      rol: "usuario",
      correo: "semillero@ejemplo.com",
      tokenInvitadoHash: null
    });
  });

  it("actualiza el perfil y sincroniza Display name en Supabase Auth sin bloquear el guardado si falla Admin API", async () => {
    const syncCalls: Array<{ idExterno: string | null | undefined; apodo: string | null | undefined }> = [];

    const dbMock = {
      update() {
        return {
          set() {
            return {
              where() {
                return {
                  returning: async () => [
                    {
                      id: "perfil-2",
                      usuarioId: "usuario-correo",
                      apodo: "Huguin",
                      grupoEdadId: "4a69e67c-4fd3-4263-8f30-58416f323870",
                      urlAvatar: null,
                      claveAvatar: "4",
                      prefiereAudio: true,
                      tamanoTextoPreferido: "mediano"
                    }
                  ]
                };
              }
            };
          }
        };
      }
    } as unknown as DbClient;

    const authMiddlewareStub = createMiddleware<AppBindings>(async (c, next) => {
      c.set("user", {
        id: "usuario-correo",
        role: "usuario",
        displayName: "vargassebas214@gmail.com",
        email: "vargassebas214@gmail.com",
        provider: "correo"
      });
      c.set("authSessionUser", {
        id: "auth-correo-1",
        displayName: "vargassebas214@gmail.com",
        email: "vargassebas214@gmail.com",
        provider: "correo"
      });
      await next();
    });

    const app = crearModuloUsuarios({
      db: dbMock,
      authMiddleware: authMiddlewareStub,
      sincronizarDisplayName: async (params) => {
        syncCalls.push({ idExterno: params.idExterno, apodo: params.apodo });
        return { sincronizado: false, motivo: "error" };
      }
    });

    const response = await app.fetch(
      new Request("http://localhost/actualizar", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apodo: "Huguin",
          clave_avatar: "4",
          url_avatar: null,
          grupo_edad_id: "4a69e67c-4fd3-4263-8f30-58416f323870"
        })
      })
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { exito: true; datos: { apodo: string; clave_avatar: string } };
    expect(body.datos.apodo).toBe("Huguin");
    expect(body.datos.clave_avatar).toBe("4");
    expect(syncCalls).toEqual([{ idExterno: "auth-correo-1", apodo: "Huguin" }]);
  });
});
