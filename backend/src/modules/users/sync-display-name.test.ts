import { describe, expect, it, mock } from "bun:test";
import {
  construirMetadataDisplayName,
  sincronizarDisplayNameSupabase,
  type ClienteAuthAdminSupabase,
} from "./sync-display-name";

describe("construirMetadataDisplayName", () => {
  it("sincroniza full_name, name, display_name y apodo preservando toda la metadata existente y respaldando provider_full_name", () => {
    const metadataActual = {
      avatar_url: "https://lh3.googleusercontent.com/foto.png",
      email_verified: true,
      iss: "https://accounts.google.com",
      provider_id: "1234567890",
      full_name: "Xyro Omen",
      name: "Xyro Omen",
    };

    const resultado = construirMetadataDisplayName(metadataActual, "  Juancito  ");

    expect(resultado).toEqual({
      avatar_url: "https://lh3.googleusercontent.com/foto.png",
      email_verified: true,
      iss: "https://accounts.google.com",
      provider_id: "1234567890",
      provider_full_name: "Xyro Omen",
      full_name: "Juancito",
      name: "Juancito",
      display_name: "Juancito",
      apodo: "Juancito",
    });
  });

  it("no sobrescribe provider_full_name en ediciones posteriores del apodo", () => {
    const metadataActual = {
      provider_full_name: "Xyro Omen",
      full_name: "Juancito",
      name: "Juancito",
      email_verified: true,
    };

    const resultado = construirMetadataDisplayName(metadataActual, "Mario");

    expect(resultado.provider_full_name).toBe("Xyro Omen");
    expect(resultado.full_name).toBe("Mario");
    expect(resultado.name).toBe("Mario");
    expect(resultado.display_name).toBe("Mario");
    expect(resultado.apodo).toBe("Mario");
  });

  it("completa Display name para cuentas de Correo con metadata vacía y cumple RS-03 (sin edad ni fecha_nacimiento)", () => {
    const resultado = construirMetadataDisplayName(
      { email_verified: true, edad: 12, fecha_nacimiento: "2014-01-01" },
      "Huguin"
    );

    expect(resultado).toEqual({
      email_verified: true,
      full_name: "Huguin",
      name: "Huguin",
      display_name: "Huguin",
      apodo: "Huguin",
    });
    expect("edad" in resultado).toBe(false);
    expect("fecha_nacimiento" in resultado).toBe(false);
    expect("provider_full_name" in resultado).toBe(false);
  });
});

describe("sincronizarDisplayNameSupabase", () => {
  it("lee el usuario actual y actualiza user_metadata en Supabase Auth", async () => {
    const getUserById = mock(async () => ({
      data: {
        user: {
          user_metadata: {
            email_verified: true,
            provider_id: "abc",
          },
        },
      },
      error: null,
    }));
    const updateUserById = mock(async () => ({
      data: { user: { id: "auth-1" } },
      error: null,
    }));
    const supabaseAdmin: ClienteAuthAdminSupabase = {
      auth: { admin: { getUserById, updateUserById } },
    };

    const res = await sincronizarDisplayNameSupabase({
      supabaseAdmin,
      idExterno: "auth-1",
      apodo: "Huguin",
    });

    expect(res).toEqual({ sincronizado: true });
    expect(getUserById).toHaveBeenCalledWith("auth-1");
    expect(updateUserById).toHaveBeenCalledWith("auth-1", {
      user_metadata: {
        email_verified: true,
        provider_id: "abc",
        full_name: "Huguin",
        name: "Huguin",
        display_name: "Huguin",
        apodo: "Huguin",
      },
    });
  });

  it("es no bloqueante: captura errores del Admin API sin lanzar excepción", async () => {
    const warn = mock(() => undefined);
    const supabaseAdmin: ClienteAuthAdminSupabase = {
      auth: {
        admin: {
          getUserById: async () => {
            throw new Error("Admin API timeout");
          },
          updateUserById: async () => ({ data: null, error: null }),
        },
      },
    };

    const res = await sincronizarDisplayNameSupabase({
      supabaseAdmin,
      idExterno: "auth-1",
      apodo: "Huguin",
      logger: { warn },
    });

    expect(res).toEqual({ sincronizado: false, motivo: "error" });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("omite apodos por defecto o ausencia de cliente admin", async () => {
    expect(
      await sincronizarDisplayNameSupabase({
        supabaseAdmin: null,
        idExterno: "auth-1",
        apodo: "Huguin",
      })
    ).toEqual({ sincronizado: false, motivo: "omitido" });

    expect(
      await sincronizarDisplayNameSupabase({
        supabaseAdmin: {
          auth: {
            admin: {
              getUserById: async () => ({ data: null, error: null }),
              updateUserById: async () => ({ data: null, error: null }),
            },
          },
        },
        idExterno: "auth-1",
        apodo: "Semillero",
      })
    ).toEqual({ sincronizado: false, motivo: "omitido" });
  });
});
