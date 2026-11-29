import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AdminSelect } from "./admin-select";
import { AdminUsersFilters } from "./usuarios/admin-users-filters";
import { AdminUsersSummary } from "./usuarios/admin-users-summary";
import { avatarUsuario } from "../hooks/use-admin-users";
import { MAPA_AVATARES, extraerClaveAvatar, resolverAvatar } from "@/shared/constants/avatares";

describe("AdminSelect y avatares de usuarios", () => {
  it("renderiza el disparador accesible con la opción seleccionada", () => {
    const html = renderToStaticMarkup(
      <AdminSelect
        ariaLabel="Filtrar por rol"
        value="administrador"
        onChange={() => {}}
        options={[
          { value: "", label: "Todos los roles" },
          { value: "administrador", label: "Administradores", count: 1 },
        ]}
      />,
    );

    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain("Administradores");
    expect(html).not.toContain("<select");
  });

  it("resuelve claves numéricas '1'..'10' y rutas heredadas sin generar imágenes rotas", () => {
    expect(extraerClaveAvatar("1")).toBe("1");
    expect(extraerClaveAvatar("avatar-3")).toBe("3");
    expect(extraerClaveAvatar("/src/assets/images/avatars/Avatar 10.webp")).toBe("10");

    expect(resolverAvatar("1")).toBe(MAPA_AVATARES["1"]!);
    expect(resolverAvatar("3")).toBe(MAPA_AVATARES["3"]!);
    expect(resolverAvatar("/src/assets/images/avatars/Avatar 6.webp")).toBe(MAPA_AVATARES["6"]!);

    const imgUsuario = avatarUsuario({
      id: "0535a233-e931-4195-be7c-997a31e95086",
      perfil: {
        id: "p1",
        apodo: "Semillero",
        avatar_url: "1",
        clave_avatar: "1",
        grupo_edad_id: null,
        prefiere_audio: false,
        tamano_texto_preferido: "mediano",
      },
    });
    expect(imgUsuario).toBe(MAPA_AVATARES["1"]!);
    expect(imgUsuario).not.toBe("1");
  });

  it("renderiza métricas y filtros de usuarios sin selectores nativos", () => {
    const summaryHtml = renderToStaticMarkup(
      <AdminUsersSummary
        stats={{
          total: 121,
          registrados: 8,
          invitados: 113,
          activos: 4,
          inactivos: 117,
          pendientes: 0,
          bloqueados: 0,
          administradores: 1,
          estudiantes: 6,
          padres: 0,
        }}
        onSelectFilter={() => {}}
      />,
    );
    expect(summaryHtml).toContain("Cuentas registradas");
    expect(summaryHtml).toContain("Activos (últimos 30 días)");
    expect(summaryHtml).toContain("Sin uso reciente");
    expect(summaryHtml).toContain("8");

    const filtersHtml = renderToStaticMarkup(
      <AdminUsersFilters
        searchValue=""
        onSearchChange={() => {}}
        selectedRol=""
        onRolChange={() => {}}
        selectedFranja=""
        onFranjaChange={() => {}}
        selectedEstado=""
        onEstadoChange={() => {}}
        selectedClub=""
        onClubChange={() => {}}
        catalogos={{ grupos_edad: [], clubes: [], tutores: [] }}
        tieneFiltros={false}
        onClear={() => {}}
      />,
    );
    expect(filtersHtml).toContain("Todos los roles");
    expect(filtersHtml).not.toContain("<select");
  });
});
