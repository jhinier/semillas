import { useEffect } from "react";
import { Outlet, createFileRoute, isRedirect, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppSidebar } from "../shared/layout/app-sidebar";
import { AppTopbar } from "../shared/layout/app-topbar";
import { useAdminLayout } from "../features/admin/hooks/use-admin-layout";
import { obtenerMiPerfil } from "../features/perfil/profile.api";
import { sessionStorageApi } from "../shared/api/session";
import { resolverAccesoAdmin } from "../shared/auth/admin-access";
import {
  aplicarPreferenciasDispositivo,
  aplicarTemaVisual,
  esTemaOscuroActivo,
  leerPreferenciaPerfil,
} from "../shared/accessibility/preferences";
import { queryClient } from "../app/query-client";
import "./app.css";
import "./admin-content-studio.css";
import "../features/admin/componentes/admin-select.css";

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ location }) => {
    try {
      const { usuario } = await queryClient.fetchQuery({
        queryKey: ["me"],
        queryFn: obtenerMiPerfil,
      });
      const acceso = resolverAccesoAdmin(usuario);

      if (!acceso.permitido) {
        if (acceso.redireccion === "/login" || usuario.rol === "invitado") {
          throw redirect({ to: "/login", search: { redirect: location.href } });
        }
        throw redirect({ to: "/acceso-denegado" });
      }
    } catch (error) {
      if (isRedirect(error)) throw error;
      throw redirect({
        to: "/login",
        search: { redirect: location.href, reason: "backend_unavailable" },
      });
    }
  },
  component: AdminLayout,
});

function AdminLayout() {
  const { sidebarOpen, closeSidebar, openSidebar, handleLogout, pageHeader, activePage } = useAdminLayout();
  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
    staleTime: 1000 * 60 * 5,
  });
  const scopeId = meQuery.data?.perfil?.id || meQuery.data?.usuario?.id;

  useEffect(() => {
    if (!scopeId && meQuery.isLoading) return;

    const aplicarTemaAdmin = () => {
      aplicarPreferenciasDispositivo(scopeId);
    };

    aplicarTemaAdmin();

    const mediaQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      const tema = leerPreferenciaPerfil("semillas-pref-tema", scopeId, "claro");
      if (tema === "sistema") {
        aplicarTemaVisual("sistema");
      }
    };

    window.addEventListener("semillas:preferences-changed", aplicarTemaAdmin);
    window.addEventListener("storage", aplicarTemaAdmin);
    mediaQuery?.addEventListener?.("change", handleMediaChange);

    return () => {
      window.removeEventListener("semillas:preferences-changed", aplicarTemaAdmin);
      window.removeEventListener("storage", aplicarTemaAdmin);
      mediaQuery?.removeEventListener?.("change", handleMediaChange);
      const appOscuro = esTemaOscuroActivo(scopeId);
      document.documentElement.setAttribute("data-theme", appOscuro ? "app-dark" : "app-light");
      document.documentElement.classList.toggle("dark", appOscuro);
    };
  }, [meQuery.isLoading, scopeId]);

  return (
    <div className="app-shell app-shell--admin">
      <AppSidebar
        activePage={activePage}
        variant="admin"
        isOffline={false}
        isOpen={sidebarOpen}
        onClose={closeSidebar}
        onLogout={handleLogout}
      />

      <a className="skip-link" href="#main-content">Ir al contenido</a>
      <main id="main-content" className="app-shell__main app-shell__main--admin">
        <AppTopbar
          title={pageHeader.titulo}
          subtitle={pageHeader.subtitulo}
          onOpenSidebar={openSidebar}
          onLogout={handleLogout}
          showMenuButton={false}
        />

        <div className="app-shell__content app-shell__content--admin">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
