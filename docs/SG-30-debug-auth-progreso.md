# SG-30 — Reporte de Debug y Auditoría: Autenticación, Registro y Migración de Progreso Invitado

## 1. Errores encontrados y causa raíz

Durante la auditoría de punta a punta de los flujos de autenticación (Correo, Google, Facebook), registro, recuperación de contraseña, verificación de correo y transición de usuario invitado a usuario registrado, se identificaron los siguientes defectos y sus causas raíz:

| # | Ticket | Hallazgo / Bug | Causa raíz | Ubicación |
|---|---|---|---|---|
| 1 | SG-27 | El correo de confirmación tras registrarse con email redirigía al Site URL por defecto configurado en Supabase (p. ej. dominios antiguos/externos) en lugar de regresar al entorno activo (`http://localhost:5173` o Cloudflare Pages). | `registrarConCorreoConCliente()` invocaba `supabase.auth.signUp({ email, password })` sin el parámetro `options.emailRedirectTo`. | `frontend/src/shared/auth/supabase.helpers.ts`, `frontend/src/features/auth/hooks/use-email-auth.ts` |
| 2 | SG-27 | El inicio de sesión con **Facebook OAuth** enviaba parámetros incompatibles propios de Google (`access_type: "offline"`, `prompt: "consent"`). | `iniciarSesionFacebookConCliente()` reutilizaba el mismo objeto `queryParams` que Google OAuth. | `frontend/src/shared/auth/supabase.helpers.ts` |
| 3 | SG-27 | Al vincular Google desde `/app/perfil` en modo invitado, se redirigía directamente a `/app/perfil?seccion=resumen` saltándose `/auth/callback`, y `vincularGoogleConCliente()` tampoco pasaba `redirectTo`. | Ruta de retorno hardcodeada fuera del callback dedicado de autenticación. | `frontend/src/routes/app.perfil.tsx`, `frontend/src/shared/auth/supabase.helpers.ts` |
| 4 | SG-27 | `/auth/callback` no validaba errores OAuth en el URL (`?error=` / `#error=`), no ejecutaba fallback PKCE (`exchangeCodeForSession`) ni OTP (`verifyOtp`), y tampoco verificaba si `session` era `null`. En modo invitado, si el OAuth era cancelado, `obtenerMiPerfil()` terminaba resolviendo la sesión invitada como si el login hubiese funcionado. | `resolverRedireccionAuthCallback()` solo llamaba `sincronizarSesionAutenticada()` y asumía sesión válida sin validar `session !== null` ni leer query/hash de retorno. | `frontend/src/routes/auth.callback.tsx`, `frontend/src/shared/auth/supabase.helpers.ts` |
| 5 | SG-27 | Errores de Google/Facebook en `/login` se silenciaban sin retroalimentación visible, y varios errores de Supabase Auth aparecían en inglés (`User not found`, `Email rate limit exceeded`, `access_denied`, `otp_expired`, etc.). | `googleMutation.error` / `facebookMutation.error` no se mostraban en `LoginFormCard`, y `obtenerMensajeError()` solo traducía 3 mensajes. | `frontend/src/features/auth/hooks/use-login-page.ts`, `frontend/src/features/auth/componentes/login-form-card.tsx`, `frontend/src/features/auth/utils/auth-errors.utils.ts` |
| 6 | SG-27 | El registro de un correo ya existente con confirmación habilitada mostraba erróneamente "¡Cuenta creada!" en lugar de avisar que el correo ya estaba registrado. | Supabase retorna `{ data: { user: { identities: [] }, session: null }, error: null }` cuando el correo ya existe y las confirmaciones están activas; `useEmailAuth` no inspeccionaba `identities.length === 0`. | `frontend/src/features/auth/hooks/use-email-auth.ts` |
| 7 | SG-28 | El formulario de registro permitía contraseñas débiles de 1 carácter, no mostraba checklist en tiempo real ni bloqueaba el envío hasta cumplir requisitos y confirmación exacta; `/restablecer-contrasena` también permitía contraseñas débiles de 6 caracteres. | `registerSchema` solo validaba `z.string().min(1)` y `EmailAuthForm` no evaluaba en tiempo real los 4 requisitos de seguridad. | `frontend/src/features/auth/schemas/auth.schemas.ts`, `frontend/src/features/auth/componentes/email-auth-form.tsx`, `frontend/src/routes/restablecer-contrasena.tsx` |
| 8 | SG-29 | **Pérdida / orfandad de progreso local Dexie al autenticarse:** al pasar de invitado a autenticado, `obtenerScopeOffline()` cambiaba inmediatamente de `invitado:<guestId>` a `usuario:<authUserId>`, dejando todos los eventos pendientes de `db.eventosOutbox` y registros de `db.progresoUsuario` huérfanos en el scope antiguo sin enviarse jamás a `/sync/push`. | No existía una migración transaccional de scopes en Dexie antes de limpiar la sesión invitada y disparar `syncFull()`. | `frontend/src/lib/offline/user-scope.ts`, `frontend/src/features/auth/migracion-invitado.ts` |
| 9 | SG-29 | `/auth/callback` (retorno de Google, Facebook y verificación de correo) **nunca invocaba la migración de invitado** antes de consultar `/perfil`, provocando que el backend siguiera resolviendo el usuario invitado o dejara la cuenta sin vincular. | `resolverRedireccionAuthCallback()` omitía por completo el paso de migración. | `frontend/src/routes/auth.callback.tsx` |
| 10 | SG-29 | **Condición de carrera con falsos errores 409:** `providers.tsx` (`onAuthStateChange`), `use-login-page.ts` y `auth.callback.tsx` podían invocar `POST /perfil/vincular-cuenta` de forma concurrente, provocando que la segunda petición fallara con `409 Conflict` y mostrara un modal de error aunque la vinculación hubiera tenido éxito. | Ausencia de serialización/lock compartido en la migración y redirección simultánea desde `AuthBootstrap` en rutas de auth dedicadas. | `frontend/src/app/providers.tsx`, `frontend/src/features/auth/migracion-invitado.ts` |
| 11 | SG-29 | Al vincular una cuenta invitada en el backend, la columna `rol` permanecía como `"invitado"` en lugar de promoverse a `"usuario"`, y la verificación de colisión solo filtraba por `(proveedor, id_externo)` en vez de `id_externo`. | `usuario.repository.ts` omitía `rol: "usuario"` en el `update` de `vincularCuenta`. | `backend/src/modules/users/usuario.repository.ts` |
| 12 | SG-30 | Fuga de mock global en pruebas unitarias de frontend (`profile.api.test.ts` reemplazaba `@/lib/offline/db` con `mock.module`), provocando fallos intermitentes en `db-migrations.test.ts` dentro de `bun run test`. | Uso de `mock.module` destructivo en lugar de `spyOn` restaurado en `afterEach`. | `frontend/src/features/perfil/profile.api.test.ts` |
| 13 | SG-30 | Doble borde/recuadro rectangular verde al enfocar los inputs de correo, contraseña y confirmar contraseña en `/login`, `/recuperar-contrasena` y `/restablecer-contrasena`, además de tarjetas derechas estrechas en anchos desktop intermedios. | La regla global `input:focus-visible` de `frontend/src/styles.css` tenía mayor especificidad que `.login-field__input`, dibujando un `outline` rectangular dentro de la píldora `.login-field`; `.login-benefits` usaba `repeat(2, minmax(0, 1fr))` fijo. | `frontend/src/routes/login.css`, `frontend/src/features/auth/componentes/email-auth-form.tsx`, `frontend/src/routes/recuperar-contrasena.tsx`, `frontend/src/routes/restablecer-contrasena.tsx` |
| 14 | SG-30 | Error de empaquetado `Rolldown failed to resolve import "workbox-window"` en Bun 1.4+ (linker aislado) + Vite 8. | `workbox-window` solo era dependencia transitiva de `vite-plugin-pwa` y no estaba declarada directamente en `frontend/package.json`. | `frontend/package.json`, `bun.lock` |
| 15 | SG-27 / SG-30 | Al fallar `POST /auth/v1/signup` con HTTP `500` (`unexpected_failure` / `"Error sending confirmation email"`), aparecía literalmente `{}` rojo sobre el botón **Crear cuenta** sin mensaje entendible. | En `@supabase/auth-js@2.110.2` (`lib/fetch.js`), el código `500` está incluido en `NETWORK_ERROR_CODES` y lanza `AuthRetryableFetchError` pasando `JSON.stringify(response)` (`"{}"`) como `error.message` sin leer el JSON del cuerpo. `obtenerMensajeError()` aceptaba `string` y devolvía `"{}"` tal cual. | `frontend/src/features/auth/utils/auth-errors.utils.ts`, `frontend/src/features/auth/hooks/use-email-auth.ts`, `frontend/src/features/auth/hooks/use-login-page.ts`, `frontend/src/routes/auth.callback.tsx`, `frontend/src/routes/recuperar-contrasena.tsx`, `frontend/src/routes/restablecer-contrasena.tsx`, `frontend/src/routes/app.perfil.tsx` |
| 16 | SG-30 | Al elegir un avatar distinto al primero (p. ej. avatar masculino) en Onboarding o editar perfil, seguía mostrándose el Avatar 1 femenino en `/app/perfil` y el header. | 1) `use-customize-page.ts` no actualizaba ni invalidaba la caché `["me"]` (con `staleTime: 5 min`) antes de navegar a `/app`, pintando el perfil viejo; 2) `app.tsx` priorizaba `url_avatar || clave_avatar || "1"` sobre la `clave_avatar` elegida; 3) `profile-edit-form.tsx` enviaba el ID numérico en `url_avatar` (rechazado por `z.string().url()` en backend) en lugar de `clave_avatar`; 4) `AvatarSelector.tsx` no tenía `htmlFor`/`id` explícitos ni `onClick` en `<label>`. | `frontend/src/shared/constants/avatares.ts`, `frontend/src/features/onboarding/componentes/AvatarSelector.tsx`, `frontend/src/features/onboarding/hooks/use-customize-page.ts`, `frontend/src/features/perfil/componentes/profile-edit-form.tsx`, `frontend/src/features/perfil/hooks/use-profile-dashboard.ts`, `frontend/src/routes/app.tsx` |
| 17 | SG-30 | Después de completar el paso 1 ("Tu edad") en Onboarding, `/app/perfil` mostraba `"Franja de edad sin definir"` aunque `GET /catalogo/grupos-etarios` devolvía 200 OK. | Si el usuario elegía una tarjeta antes de que cargara el catálogo real, `use-onboarding-page.ts` guardaba en `localStorage` el ID fallback no-UUID (`"semillas"`, `"exploradores"`, `"embajadores"`). Luego `use-customize-page.ts` verificaba `isUuid(...) ? grupoEdadId : null` y enviaba `grupo_edad_id: null`, además de no refrescar la caché `["me"]`. | `frontend/src/features/onboarding/hooks/use-onboarding-page.ts`, `frontend/src/features/onboarding/hooks/use-customize-page.ts`, `frontend/src/features/perfil/hooks/use-profile-dashboard.ts` |
| 18 | SG-30 | Al pulsar **Cerrar sesión** se disparaban peticiones `GET /perfil` y `GET /gamificacion/mi` devolviendo `401 Falta token de autenticación`, y existía riesgo de volver atrás a historial OAuth / `post_auth_redirect` residual. | `handleLogout()` limpiaba tokens e invocaba `queryClient.clear()` antes de salir de `/app`, provocando que los observadores activos (`meQuery`, `gamificacionQuery`, `progresoQuery`, sin guardia `enabled: hasSession()`) refetchearan sin token; además navegaba sin `replace: true` y sin limpiar `semillas_post_auth_redirect`. | `frontend/src/shared/layout/hooks/use-app-layout.ts`, `frontend/src/shared/auth/supabase.ts`, `frontend/src/routes/app.tsx`, `frontend/src/routes/app.perfil.tsx` |
| 19 | SG-30 | Dos llamadas idénticas simultáneas a `GET /sync/pull?since=...` (de ~6–7 s cada una) en logs de Wrangler al cargar la app. | `startAutoSync()` creaba un `window.setTimeout(() => void syncFull(), 1_000)` sin guardar ni limpiar el timer en `stopAutoSync()`, por lo que React 19 StrictMode programaba dos ejecuciones simultáneas; ni `pullCambios()` ni `syncFull()` tenían deduplicación en vuelo (*single-flight promise*). | `frontend/src/lib/offline/syncEngine.ts` |
| 20 | SG-30 | Recorte visual menor en tarjetas derechas de `/login` en resoluciones 1024px–1366px y texto `"Puntos acumulados"` truncado como `"Puntos acum..."` en `/app/perfil`. | `.login-panel--visual` y `.login-benefit` carecían de `min-width: 0` dentro del grid; `.profile-metric-card__value-row small` tenía `white-space: nowrap; text-overflow: ellipsis`. | `frontend/src/routes/login.css`, `frontend/src/routes/app-perfil.css` |
| 21 | SG-30 | Marco rectangular verde rígido (`outline`) al enfocar inputs/formularios en toda la app (p. ej. campo de apodo `anth81` en Onboarding Paso 2, edición de perfil, buscadores y selects). | Reglas globales **sin `@layer`** (`:focus-visible` e `input:focus-visible, select:focus-visible, textarea:focus-visible`) en `styles.css`, `estilos.css` y `app.css` sobrescribían todas las utilidades Tailwind (`focus:outline-none`) y dibujaban un `outline` rectangular interno dentro de contenedores redondeados. | `frontend/src/styles.css`, `frontend/src/estilos.css`, `frontend/src/routes/app.css`, `frontend/src/routes/onboarding-customize.css`, `frontend/src/routes/app-perfil.css`, `frontend/src/routes/login.css`, `frontend/src/features/auth/componentes/email-auth-form.tsx`, `frontend/src/componentes/ui/input-base.tsx`, `frontend/src/componentes/ui/campo-busqueda.tsx`, `frontend/src/componentes/ui/select.tsx`, `frontend/src/componentes/ui/textarea.tsx` |
| 22 | SG-30 | En `El Amor de Dios` (`embajadores`), el reproductor de `actividad_audio` (`4d6a21f9-c217-4e4a-8078-78f50178c22b`) mostraba botones vacíos y pintaba la respuesta correcta en rojo cuando las opciones venían como `string[]` + `respuesta_correcta` (y `ActividadVideo` fallaba si venían como objetos `{ texto, correcta }`). | `ActividadAudio.tsx` asumía objetos `{ texto, correcta }` mientras evaluaba el click con `index === respuestaCorrecta`; `ActividadVideo.tsx` asumía siempre `string[]`. | `frontend/src/componentes/actividades/ActividadAudio.tsx`, `frontend/src/componentes/actividades/ActividadVideo.tsx` |
| 23 | SG-29 | **Pérdida de progreso online de invitado al entrar con una cuenta Google YA existente + posible degradación/duplicación de XP en sync offline:** si un invitado completaba un tema en línea y luego iniciaba sesión con una cuenta Google ya existente, `vincularCuenta` lanzaba `409 Conflict` dejando el progreso del invitado huérfano en PostgreSQL; además `registrarPasoActual` degradaba `estado: 'completado'` a `'en_progreso'` y `procesar-sync-push` otorgaba XP duplicada si el tema/actividad ya estaba completado en la cuenta destino. | `usuario.repository.ts` rechazaba la fusión con `409` en lugar de fusionar transaccionalmente; `vincular-cuenta.ts` consultaba `obtenerPerfilPorUsuarioId(usuario.id)` en vez de `usuarioActualizado.id`; `sync.repository.ts` y `procesar-sync-push.ts` no preservaban estado completado ni ponían `xp_otorgada = 0` en repeticiones. | `backend/src/modules/users/usuario.repository.ts`, `backend/src/modules/users/casos-uso/vincular-cuenta.ts`, `backend/src/modules/sync/sync.repository.ts`, `backend/src/modules/sync/casos-uso/procesar-sync-push.ts` |
| 24 | SG-30 | Al pulsar **"Añadir acceso con Google"** en `/app/perfil`: 1) mostraba un toast prematuro `"Google se vinculó correctamente"` antes del redirect OAuth; 2) los errores `manual_linking_disabled` e `identity_already_exists` (`"Identity is already linked"`) salían en inglés y expulsaban al usuario autenticado a `/login`; 3) tras vincular Google exitosamente a una cuenta de correo, el botón seguía diciendo `"Añadir acceso con Google"`. | `app.perfil.tsx` disparaba `toast.success` justo después de `linkIdentity()`; `auth.callback.tsx` redirigía siempre a `/login` en el `catch` sin verificar sesión activa; `SeccionCuenta` solo revisaba `usuario.proveedor === "google"` sin consultar `user.identities` en Supabase. | `frontend/src/routes/app.perfil.tsx`, `frontend/src/routes/auth.callback.tsx`, `frontend/src/features/auth/utils/auth-errors.utils.ts`, `frontend/src/features/perfil/profile-dashboard.tsx`, `frontend/src/features/perfil/componentes/seccion-cuenta.tsx` |

---

## 2. Soluciones implementadas por ticket

### [SG-27] Login con Google, Facebook y Correo + Redirección Local/Producción
- **Auditoría de dominios antiguos:** Se verificó todo el repositorio (`frontend/`, `backend/`, `supabase/`, `.env*`, `wrangler.toml`) confirmando que no quedan referencias hardcodeadas a `render.com` / `onrender.com`.
- **Origen dinámico seguro (`obtenerOrigenSitio`):** En `frontend/src/shared/config/env.ts` y `frontend/src/features/auth/social-login.ts` se centralizó la construcción dinámica de `redirectTo` y `emailRedirectTo`:
  - En desarrollo local (`localhost` / `127.0.0.1`), siempre se usa `window.location.origin` (p. ej. `http://localhost:5173/auth/callback` y `http://localhost:5173/restablecer-contrasena`).
  - En producción/staging, se respeta `VITE_PUBLIC_SITE_URL` si está definida y en caso contrario `window.location.origin` (compatible con `semillas.pages.dev` y previews `*.semillas.pages.dev`).
  - Se actualizó `frontend/.env.example` documentando `VITE_PUBLIC_SITE_URL` y las Redirect URLs requeridas en Supabase Dashboard.
- **OAuth Google y Facebook corregidos:**
  - `iniciarSesionFacebookConCliente` ahora invoca `signInWithOAuth({ provider: "facebook", options: { redirectTo } })` sin parámetros exclusivos de Google.
  - `esFacebookPermitidoEnOrigen` permite también subdominios preview `*.semillas.pages.dev`.
  - Se agregó manejo visible de errores de OAuth en `use-login-page.ts` y `LoginFormCard`, y traducción completa al español en `auth-errors.utils.ts`.
  - `vincularGoogle` y `/app/perfil` ahora redirigen siempre al callback unificado `/auth/callback` y preservan el destino de retorno seguro mediante `sessionStorage`.
- **Callback unificado (`/auth/callback`) y verificación de correo:**
  - `capturarSesionDesdeCallbackConCliente()` procesa errores en query/hash, captura la sesión activa, realiza fallback PKCE (`exchangeCodeForSession`) y verificación OTP (`verifyOtp` para `token_hash`), y sincroniza inmediatamente el token y `authUserId` en `sessionStorageApi`.
  - `registrarConCorreo` envía `emailRedirectTo` dinámico hacia `/auth/callback`, detecta correos duplicados silenciosos (`identities.length === 0`), permite reenviar el correo de confirmación y soporta inicio inmediato cuando la confirmación está desactivada.
  - `iniciarSesionConCorreoConCliente` sincroniza `access_token` y `authUserId` de forma síncrona tras autenticar para evitar condiciones de carrera antes de `onAuthStateChange`.

### [SG-28] Registro con Checklist de Seguridad de Contraseña en Tiempo Real
- **Esquema Zod unificado (`auth.schemas.ts`):** Se implementó `evaluarRequisitosContrasena()` y `contrasenaSeguraSchema` exigiendo:
  1. Mínimo 8 caracteres.
  2. Al menos una letra mayúscula (`A-Z`).
  3. Al menos una letra minúscula (`a-z`).
  4. Al menos un carácter especial (`[^A-Za-z0-9\s]`, cubriendo `!@#$%^&*(),.?":{}|<>_-` y equivalentes).
- **Checklist visual interactivo (`PasswordStrengthChecklist`):** Componente accesible (`aria-live="polite"`) debajo del campo de contraseña que actualiza cada criterio en tiempo real (verde con ícono de verificación al cumplirse, neutro cuando está pendiente) y muestra un indicador `X/4 cumplidos` / `Contraseña segura`.
- **Confirmación de contraseña y bloqueo de envío:**
  - Campos de correo (con validación de formato y trim), contraseña y confirmar contraseña (con botones mostrar/ocultar).
  - Validación en vivo de coincidencia exacta de contraseñas.
  - El botón **Crear cuenta** permanece deshabilitado (`disabled` y `aria-disabled`) hasta que el correo es válido, se cumplen los 4 requisitos del checklist y las contraseñas coinciden.
  - Se aplicó el mismo checklist y bloqueo seguro en `/restablecer-contrasena`.

### [SG-29] Guardar y Migrar Progreso del Usuario Invitado sin Pérdida de Datos
- **Prompt intuitivo para invitados (`GuestSaveProgressBanner`):**
  - Se incorporó un banner contextual en `AppLayout` (`frontend/src/routes/app.tsx`) visible cuando la sesión es invitada, destacando el XP acumulado / progreso local y reapareciendo automáticamente en pantallas de recompensa CRECER (`/app/R_recompensar/...`).
  - Incluye accesos directos a **Crear cuenta** (`/login?tab=email&modo=registrarse`) e **Iniciar sesión** (`/login?tab=social`), y en `/login` se muestra un aviso contextual informando que el progreso invitado se transferirá automáticamente.
  - En `/app/perfil` (`SeccionCuenta`), se añadió soporte completo para vincular con Google, Facebook y Correo electrónico.
- **Migración transaccional Dexie (`frontend/src/lib/offline/guest-migration.ts`):**
  - `migrarDatosLocalesInvitado()` transfiere de forma atómica los registros de `eventosOutbox`, `progresoUsuario` y limpia `syncState`/`perfil` del scope `invitado:<guestId>` hacia `usuario:<authUserId>`, reiniciando `retries: 0` en los eventos pendientes para asegurar su envío.
- **Orquestador serializado e idempotente (`frontend/src/features/auth/migracion-invitado.ts`):**
  - `ejecutarMigracionCompletaInvitado()` utiliza un lock en memoria (`migracionEnCurso`) compartido entre `use-login-page.ts`, `auth.callback.tsx` y `providers.tsx` para eliminar llamadas duplicadas.
  - Flujo al autenticar (Correo, Google o Facebook):
    1. Vincula la cuenta invitada en backend (`POST /perfil/vincular-cuenta`), promoviendo `rol` a `"usuario"` y preservando todo su historial en PostgreSQL.
    2. Migra el outbox y progreso local de Dexie al scope `usuario:<authUserId>` y limpia la sesión invitada.
    3. Ejecuta `syncFull()` (`POST /sync/push` + `GET /sync/pull`) procesando los `evento_id_cliente` de forma idempotente sin duplicar XP ni insignias.
    4. Si la cuenta destino ya existía (`409 Conflict`) o el token invitado expiró (`401`), rescata igualmente los eventos locales de Dexie al nuevo usuario, completa `apodo`/`grupo_edad_id`/`clave_avatar` si el perfil remoto aún no tenía onboarding, e invalida las cachés de React Query (`me`, `progress`, `gamification`, `sync`, `offline`).

---

## 3. Configuración externa y hallazgos de infraestructura (Supabase Cloud / Meta / Build)

### URL Configuration en Supabase Dashboard
Para que las redirecciones funcionen sin bloqueos en local y producción, asegúrate de que en **Supabase Dashboard → Authentication → URL Configuration** estén registradas:
- **Site URL:** `https://semillas.pages.dev` (o `http://localhost:5173` en proyectos solo locales).
- **Redirect URLs permitidas:**
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/restablecer-contrasena`
  - `https://semillas.pages.dev/auth/callback`
  - `https://semillas.pages.dev/restablecer-contrasena`
  - `https://*.semillas.pages.dev/auth/callback`

### Error HTTP 500 `unexpected_failure` (`"Error sending confirmation email"`) en Supabase Cloud
- **Auditoría de solo lectura de `supabase/migrations/` y `semilla_base.sql`:** No existe ningún trigger sobre `auth.users` en el repositorio (el único trigger definido es `sincronizar_notas_revision_contenido_trigger` en `revision_contenido`), y el frontend envía `data: {}` en `signUp()`. Por tanto, **no es un fallo de trigger SQL ni de metadata del frontend**.
- **Causa real confirmada en infraestructura:** El servidor SMTP configurado (`smtp-relay.brevo.com:587`) devolvió `500 Error sending confirmation email` al intentar enviar el correo de confirmación (credenciales/remitente no verificado o cuota/bloqueo en Brevo).
- **Mitigación aplicada en frontend:** `obtenerMensajeError()` ahora detecta `500` / `AuthRetryableFetchError` / `sending confirmation email` / `unexpected_failure` y muestra siempre una alerta roja clara (`role="alert"`, clase `.login-feedback--alert`), nunca `{}` ni `[object Object]`.

### Diagnóstico de la pregunta de selección *"Nada" / "Nuestros pecados"* en `Semilla` (solo lectura)
- **Fila real consultada en `Semilla`:** Actividad `e398ce41-51e5-4986-8dfa-d2333da0378f` (y su copia `196d9242-806c-4498-8642-fe08b2ca7b41`), tema **"El Amor de Dios"**, franja **Embajadores**, tipo `cuestionario`.
  - **Consigna real en BD:** *"Según Romanos 8:38-39, ¿qué puede separarnos del amor de Dios?"* (no *"Dios perdona nuestros...?"*).
  - **Opciones en `opcion_actividad`:** `A: "Nada"` (`correcta = true`), `B: "Nuestros pecados"` (`correcta = false`), `C: "La muerte"` (`correcta = false`).
  - **Conclusión:** Tanto el dato en BD como la evaluación en backend (`opcion_id_seleccionada` → `opcion_actividad.correcta`) y frontend (`OpcionMultipleServidor`) son **correctos** para esa pregunta bíblica. Adicionalmente se cubrió con test unitario el caso *"NADA"* (`false`, primera posición) vs *"pecados"* (`true`), y se corrigió el bug real detectado en la segunda actividad del mismo tema (`ActividadAudio.tsx` / `ActividadVideo.tsx` normalizando `string[]` y `{ texto, correcta }[]`).

### Auditoría SG-29: Invitado → Cuenta Google YA existente (Escenarios A, B, C, D)
- **Escenario A (tema nuevo completado como invitado, no completado en Google existente):** `vincularCuenta()` en `usuario.repository.ts` ahora fusiona transaccionalmente `progreso_tema_usuario`, `progreso_actividad_usuario` y `evento_progreso` del invitado hacia la cuenta destino existente (en lugar de responder `409` y dejar el progreso online huérfano), transfiriendo la XP **una sola vez**, desactivando la cuenta invitada y evaluando logros. Si el avance fue offline, `migrarDatosLocalesInvitado()` + `syncFull()` suben los eventos pendientes bajo `usuario:<authUserId>`.
- **Escenario B (tema ya completado en Google existente):** La fusión en `usuario.repository.ts` y la sincronización en `procesar-sync-push.ts` + `sync.repository.ts` son **monotónicas e idempotentes**: no duplican filas, asignan `xp_otorgada = 0` si el tema o actividad ya estaban completados, nunca degradan `estado: 'completado'` ni `porcentaje: 100` en `registrarPasoActual`, y limpian `eventosOutbox` / `invitado:*` en Dexie.
- **Escenario C (perfil existente vs invitado):** Tanto en backend (`fusionarDatosPerfilExistente`) como en frontend (`construirActualizacionPerfilDesdeInvitado`), si la cuenta Google ya tiene `apodo`, `clave_avatar` y `grupo_edad_id`, nunca se sobrescriben con los datos temporales del invitado; solo se completan campos vacíos o por defecto.
- **Escenario D (logout previo → invitado → progreso → Google existente):** `ejecutarCierreSesionSeguro()` limpia `accessToken`, `authUserId`, `guestSession` y `post_auth_redirect`; al entrar como invitado se genera un nuevo scope Dexie `invitado:<nuevoGuestId>` aislado de `usuario:<googleId>`, y al volver a iniciar sesión con Google ambos scopes se fusionan sin colisión y la sesión invitada queda limpiada.

### Facebook OAuth — `"La app no está activa"` (Meta for Developers)
- Cuando Meta muestra *"La app no está activa: En estos momentos no es posible acceder a esta app..."*, el origen es externo al código de Semillas: la aplicación en **Meta for Developers** está en modo **Desarrollo** (o restringida) y la cuenta de prueba no está dada de alta como Administrador/Desarrollador/Evaluador (*App Roles → Roles*), o bien la app aún no ha pasado a modo **Activo (Live)** con URL de Política de Privacidad y Dominios de la App configurados.

### Aviso de code-splitting de `InstallPage` (`frontend/src/routes/install.tsx`)
- Durante `bun run build`, Vite/Rolldown puede mostrar un aviso informativo sobre `InstallPage` / `install.tsx` respecto al chunking/code-splitting. No se modificó `frontend/src/routes/install.tsx` por estar fuera del alcance de aislamiento de módulos de esta rama; queda documentado para mantenimiento posterior.

---

## 4. Checklist de flujo de usuario verificado

- [x] Sin URLs hardcodeadas hacia `render.com` / `onrender.com` en el repositorio.
- [x] Redirección dinámica de Google OAuth, Facebook OAuth, confirmación de registro y recuperación de contraseña hacia el origen actual (`localhost:5173` en local, Cloudflare Pages / `VITE_PUBLIC_SITE_URL` en producción).
- [x] Facebook OAuth sin parámetros inválidos de Google y habilitado en `localhost`, `127.0.0.1`, `semillas.pages.dev`, previews `*.semillas.pages.dev` y `semillas.org`.
- [x] Inicio de sesión con Correo y Contraseña con validación Zod y mensajes claros en español para credenciales inválidas, correo sin confirmar, usuario inexistente, rate limit `429`, HTTP `500` (`AuthRetryableFetchError` / envío de correo) y errores de red (nunca `{}` ni `[object Object]`).
- [x] Registro con Correo, Contraseña, Confirmar contraseña y checklist interactivo en tiempo real (8+ caracteres, mayúscula, minúscula, carácter especial) con bloqueo de botón hasta cumplimiento total.
- [x] Detección de correo duplicado silencioso en Supabase (`identities: []`) y botón de reenvío de confirmación.
- [x] Callback `/auth/callback` con soporte para errores OAuth en URL, intercambio PKCE (`?code=`), verificación OTP (`?token_hash=`), validación de sesión no nula y pantalla de carga clara sin estados colgados.
- [x] Selección y guardado consistente de avatar y franja de edad en Onboarding → `/app/perfil` y header (resolución de fallback a UUID real, prioridad de `clave_avatar`, envío correcto en `ProfileEditForm` e invalidación de caché `["me"]`).
- [x] Cierre de sesión seguro (`ejecutarCierreSesionSeguro`): cancela queries en vuelo, limpia `post_auth_redirect` y sesión local, navega con `replace: true` a `/login`, cierra sesión remota sin disparar `401` ni redirecciones OAuth residuales.
- [x] Deduplicación en vuelo (*single-flight*) en `GET /sync/pull` y `syncFull()`, limpieza de timer inicial en `stopAutoSync()` (compatible con React StrictMode) y guardia `hasSession()`.
- [x] Banner y accesos visibles para invitar al usuario invitado a respaldar su progreso en la nube.
- [x] Migración automática e idempotente del progreso invitado (BD + Dexie outbox + perfil/apodo/franja + `syncFull`) tras registrarse o iniciar sesión con Correo, Google o Facebook, sin duplicar XP ni generar conflictos concurrentes.
- [x] Promoción de `rol` de `"invitado"` a `"usuario"` en backend al vincular la cuenta.
- [x] Estilo limpio de inputs en `/login`, `/recuperar-contrasena` y `/restablecer-contrasena`, tarjetas derechas sin recorte en 1024px–1366px y métrica `"Puntos acumulados"` visible sin truncarse en `/app/perfil`.
- [x] `bun run --cwd backend typecheck`, `bun run --cwd frontend typecheck`, `bun run test` (backend + frontend + contrato), `bun run build` y `bun run pwa:check` ejecutados y verificados sin errores.

> **Nota sobre `bun run check` / `backend/test/app.e2e-spec.ts`:** `bun run check` ejecuta además `bun run --cwd backend test:e2e`, donde el archivo preexistente `backend/test/app.e2e-spec.ts` (fuera del alcance de módulos autorizados en esta rama) aún define `CORS_ORIGIN` en lugar de `CORS_BASE_DOMAIN` y falla por un cambio previo en `backend/src/app.ts`. No se modificó dicho archivo para respetar estrictamente el aislamiento de módulos.

---

## 5. Auditoría integral de Onboarding, Display name y Cumplimiento PDF v1.1 (30 dic 2026)

### 5.1 Diagnóstico de solo lectura en `Semilla` (`SELECT` sin escrituras)

| Cuenta | Proveedor / Creación (`auth.users`) | `rol` en `usuario_app` | `apodo` | Franja (`grupo_edad`) | `clave_avatar` | `user_metadata` (`full_name` / `name`) | Diagnóstico exacto |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `evelinlisbet4@gmail.com` | `google` (`2026-10-14`) | `usuario` | `Lisbet` | `exploradores` (`4afa01e2-...`) | `"3"` | `Evelin Lisbet` | **Perfil ya completo desde octubre 2026.** Por eso el 28 dic entró directo a `/app`; puede editar los 3 campos en `/app/perfil?seccion=editar`. |
| `evelinparra663@gmail.com` | `google` (`2026-10-01`) | `invitado` *(histórico)* | `Ivi` | `semillas` (`b7bb9917-...`) | `"1"` | `Evelin Parra` | **Perfil ya completo desde octubre 2026** (creada como invitada a las 20:44 y vinculada a las 22:00 antes del fix SG-29). Nota para el equipo: conserva `rol = 'invitado'` histórico pese a `proveedor = 'google'`. |
| `vargassebas214@gmail.com` | `correo` (`2026-12-28`) | `usuario` | `Huguin` | `embajadores` (`4a69e67c-...`) | `"4"` | `null` / `null` | **Causa confirmada de `Display name: -`:** el registro por correo y el guardado de perfil nunca actualizaban `auth.users.raw_user_meta_data`. |
| `thedynxmusic0808@gmail.com` | `google` (fila activa `74e9beb9-...`, `2026-12-30`) | `usuario` | `Juancito` | `exploradores` (`4afa01e2-...`) | `"8"` | `Xyro Omen` / `Xyro Omen` | Perfil completo en BD; `Display name` en Supabase Auth seguía con el nombre de Google porque no había sincronización al actualizar `apodo`. |

### 5.2 Causas raíz reales encontradas en código y correcciones aplicadas

1. **Regla incompleta de onboarding (`frontend/src/shared/auth/post-login.ts`):**
   - *Bug:* `obtenerRutaPostLogin()` solo comprobaba `!grupo_edad_id` y `!apodo`, ignorando `clave_avatar` / `url_avatar` faltantes y apodos por defecto (`"Semillero"`, `"invitado"`) o el correo crudo auto-asignado por `resolver-sesion.ts`.
   - *Solución:* Se añadieron `esApodoIncompleto(apodo, correo)` y `tieneAvatarSeleccionado(perfil)`. Ahora cualquier cuenta no administradora sin `grupo_edad_id` va a `/onboarding`, y cualquiera sin `apodo` válido o sin avatar seleccionado va a `/onboarding/customize`. En `frontend/src/routes/app.tsx` se reforzó un guard reactivo para que ninguna cuenta incompleta quede atrapada en `/app`, y en `use-customize-page.ts` se precarga el apodo/avatar válido existente cuando aplica.
2. **Condición de carrera por caché `["me"]` obsoleta (`staleTime: 2 min`):**
   - *Bug:* `auth.callback.tsx`, `use-login-page.ts` y `providers.tsx` consultaban `["me"]` sin `staleTime: 0` (o con `ensureQueryData`), pudiendo reutilizar el perfil en caché de una sesión anterior del mismo navegador y saltarse `/onboarding` para una cuenta nueva.
   - *Solución:* Se forzó `staleTime: 0` en los 3 flujos de evaluación post-login/bootstrap y se limpia `queryClient.removeQueries({ queryKey: ["me"] })` al cerrar sesión, cambiar de cuenta o entrar como invitado.
3. **Contaminación entre sesiones en `localStorage`:**
   - *Bug:* `onboarding_grupo_edad_id`, `onboarding_grupo_edad_codigo` y `semillas_google_nombre_sugerido` no se limpiaban al cerrar sesión ni al cambiar de cuenta en el mismo navegador.
   - *Solución:* Se centralizó `sessionStorageApi.clearOnboardingDraft()` (`frontend/src/shared/api/session.ts`) y se invocó en logout (`use-app-layout.ts`, `supabase.ts`), cambio de cuenta (`app.tsx`), inicio de invitado (`use-login-page.ts`), login por correo (`use-login-page.ts`) y callback OAuth (`auth.callback.tsx`).
4. **Sincronización no bloqueante de `Display name` en Supabase Auth (`backend/src/modules/users/sync-display-name.ts`, `users.routes.ts`):**
   - *Bug:* Al completar onboarding o editar el apodo en `/app/perfil`, `auth.users.raw_user_meta_data` no se actualizaba (`Display name: -` en cuentas por correo).
   - *Solución:* En `PATCH /perfil/actualizar` y `POST /perfil/vincular-cuenta`, el backend sincroniza `user_metadata` vía Supabase Auth Admin API haciendo merge con toda la metadata existente (`avatar_url`, `email_verified`, `iss`, `provider_id`, etc.), respaldando `provider_full_name` la primera vez en OAuth, escribiendo `{ full_name, name, display_name, apodo }`, eliminando explícitamente `edad` / `fecha_nacimiento` (`RS-03`) y capturando errores sin bloquear ni devolver `500`.
5. **Orígenes múltiples y previews (`backend/src/app.ts`, `frontend/src/features/auth/social-login.ts`):**
   - `CORS_BASE_DOMAIN` ahora acepta dominios base separados por coma (ej. `semillas.pages.dev,semillas-demo.pages.dev`) manteniendo compatibilidad total con un solo dominio.
   - `esFacebookPermitidoEnOrigen()` permite también subdominios preview `*.<VITE_PUBLIC_SITE_URL>`.
6. **Pulido visual y accesibilidad (`frontend/src/styles.css`, `app-perfil.css`, `profile-preferences-form.tsx`):**
   - Se eliminó el doble borde/anillo separado en las tarjetas seleccionadas de Onboarding Paso 1 (`.onboarding-age-card`) y en las opciones de avatar/franja de `/app/perfil?seccion=editar`, sustituyendo `:focus-within` con `outline-offset` por `:has(...:focus-visible)` para conservar accesibilidad con teclado `Tab` sin doble recuadro al hacer clic.
   - Se añadió `flex-wrap: wrap` a `.profile-form-actions` y textos accesibles `.sr-only` a los 4 interruptores faltantes en *Preferencias* (`RNF-07`).

### 5.3 Matriz de cumplimiento contra `documento_guia_RF_RNF_proyecto_semillas.pdf` (v1.1)

| Código | Requisito (PDF v1.1) | Estado | Archivo / Evidencia |
| --- | --- | --- | --- |
| `RF-01` | Acceso como invitado con progreso local | **Cumple** | `use-login-page.ts`, `auth.routes.ts` (`POST /autenticacion/invitado`), Dexie `db.ts` (`invitado:<id>`), `GuestSaveProgressBanner`. |
| `RF-02` | Inicio de sesión con Google (incl. cancelación, error y vinculación) | **Cumple** | `supabase.helpers.ts` (`iniciarSesionGoogleConCliente`, `vincularGoogleConCliente`), `auth.callback.tsx`, `app.perfil.tsx`, `auth-errors.utils.ts`. |
| `RF-03` | Inicio de sesión con Facebook (incl. cancelación y error) | **Pendiente externo** | Código listo y verificado (`iniciarSesionFacebookConCliente`, `social-login.ts`, `auth.callback.tsx`); en Meta for Developers la app sigue en modo Desarrollo (solo cuentas agregadas como Desarrollador/Evaluador pueden entrar hasta verificación comercial). |
| `RF-04` + `RS-03` | Onboarding asigna franja (`5–8`, `9–12`, `13–17`) y **NO almacena edad numérica ni fecha de nacimiento** | **Cumple** | `use-onboarding-page.ts`, `use-customize-page.ts` (solo envía `apodo`, `clave_avatar`, `url_avatar`, `grupo_edad_id`), `users.schemas.ts` (`.strict()`), `sync-display-name.ts` (elimina `edad`/`fecha_nacimiento`), cubierto por tests unitarios. |
| `RF-05` | Crear y editar perfil (`apodo`, `avatar`, `franja`) desde onboarding y `/app/perfil` | **Cumple** | `onboarding.index.tsx`, `onboarding.customize.tsx`, `app.perfil.tsx`, `profile-edit-form.tsx`, `PATCH /perfil/actualizar`. |
| `RF-06` | Migración idempotente del progreso invitado al registrarse o entrar en cuenta existente | **Cumple** | `migracion-invitado.ts`, `guest-migration.ts`, `usuario.repository.ts` (`vincularCuenta` transaccional + `fusionarDatosPerfilExistente`), `procesar-sync-push.ts` (idempotencia por `id_evento_cliente`). |
| `RF-07` | Tres roles (`administrador`, `usuario`, `invitado`) con control de acceso | **Cumple** *(con nota de dato histórico)* | `auth.middleware.ts`, `role.middleware.ts`, `admin-access.ts`, `post-login.ts`. Nota: el registro histórico de `evelinparra663@gmail.com` (oct 2026) conservó `rol = 'invitado'` previo al fix SG-29. |
| `RS-01` / `RS-02` | Verificación JWT en cada petición protegida + autorización por rol | **Cumple** | `backend/src/shared/middleware/auth.middleware.ts` (`getUser()` por petición), `role.middleware.ts`. |
| `RS-06` | Validación y saneamiento de entradas (`apodo`, correo, contraseña) | **Cumple** | `auth.schemas.ts` (Zod + checklist fuerte), `users.schemas.ts` (Zod `.strict()`), `profile-edit-form.tsx` (2–20 caracteres), React escapando texto por defecto sin `dangerouslySetInnerHTML` en auth/perfil. |
| `RS-07` | Propiedad e idempotencia en `sync` | **Cumple** | `sync.repository.ts`, `procesar-sync-push.ts`, `usuario.repository.ts` (`onConflictDoNothing` + `calcularXpEventoFusionado`). |
| `RS-10` | Secretos fuera del repositorio (`.env.example` limpio) | **Cumple** | `frontend/.env.example` y `backend/.env.example` contienen solo placeholders; `.env`, `.dev.vars` y respaldos están ignorados por Git. |
| `RNF-06` | Interfaz en español en `auth`, `onboarding` y `perfil` | **Cumple** | Auditoría completa sin textos visibles residuales en inglés en componentes de `auth`, `onboarding` y `perfil`; errores de Supabase traducidos en `auth-errors.utils.ts`. *(La plantilla del correo de confirmación depende de Supabase Dashboard)*. |
| `RNF-07` | Accesibilidad (labels, `aria-*`, contraste, foco por teclado) | **Cumple** | Labels asociados, `role="alert"`, `aria-invalid`, `aria-live`, `:focus-visible` limpio en tarjetas/inputs, opción de alto contraste y tamaño de texto, y `.sr-only` añadido en los 4 switches faltantes de `profile-preferences-form.tsx`. |
| `Sec. 5` | Convenciones de nombres (`camelCase`, `PascalCase`, `kebab-case`, `snake_case`, dominio en español) | **Parcial** | El código nuevo/corregido respeta dominio en español y convenciones (`sync-display-name.ts`, `post-login.ts`, SQL `snake_case`); persisten nombres heredados en inglés en algunos componentes antiguos (`AvatarSelector.tsx`, `NicknameField.tsx`, `ProfileEditForm`) fuera del alcance de renombre masivo. |
| `Sec. 9` | Paleta de marca (`#2E9E5B`, `#F4B740`, `#EE6C4D`, `#123B2C`, `#F7F4EC`) | **Parcial** *(solo diagnóstico)* | `/login` usa Verde Brote `#2E9E5B` y Crema `#F7F4EC`; sin embargo, botones primarios, tabs activos y acentos en `onboarding` y `/app/perfil` usan morado (`#6c3aed` / `#7e57c2` / `#744ac4`). No se rediseñó sin aprobación de producto; queda registrado para decisión del equipo. |

### 5.4 Pasos pendientes fuera del código (configuración externa)

1. **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs:** confirmar que estén registradas exactamente:
   - `http://localhost:5173/auth/callback`
   - `http://localhost:5173/restablecer-contrasena`
   - `https://semillas-demo.pages.dev/auth/callback`
   - `https://semillas-demo.pages.dev/restablecer-contrasena`
   - `https://*.semillas-demo.pages.dev/auth/callback`
   - `https://semillas.pages.dev/auth/callback`
   - `https://semillas.pages.dev/restablecer-contrasena`
   - `https://*.semillas.pages.dev/auth/callback`
2. **Supabase Dashboard → Authentication → Email Templates:** traducir al español los asuntos y cuerpos de *Confirm signup* y *Reset password* (para completar `RNF-06` en el correo saliente).
3. **Meta for Developers (`app_semillas`):** agregar en *Roles de la app → Evaluadores* a los testers que probarán Facebook Login mientras la app siga en modo Desarrollo (o completar verificación comercial si el responsable del proyecto desea pasarla a modo Público/Live).
4. **Decisión de diseño (`Sec. 9`):** definir con el equipo si se unifican los acentos morados (`#6c3aed` / `#7e57c2`) de `onboarding` y `/app/perfil` hacia la paleta oficial del PDF (Verde Brote `#2E9E5B`, Dorado Semilla `#F4B740`, Verde Profundo `#123B2C`, Crema `#F7F4EC`).
5. **Dato histórico opcional (coordinar con DBA / responsable de `Semilla`):** si se desea normalizar la cuenta legacy `evelinparra663@gmail.com` creada en oct 2026 (`proveedor = 'google'`, `rol = 'invitado'`), el responsable puede actualizar su `rol` a `'usuario'` cuando considere oportuno (no modificado por esta auditoría).

---

## 6. Diagnóstico y corrección de completitud de temas (`83%` y `0%`) y errores CSP en `semillas-demo.pages.dev` (30 dic 2026)

### 6.1 Causa raíz exacta (verificada con `SELECT` y `EXPLAIN` de solo lectura en `Semilla`)

1. **Bug crítico en Drizzle `sql\`...\`` con objetos `Date` crudos (`ERR_INVALID_ARG_TYPE` → HTTP 500 en `tema_completado` y `/sync/push`):**
   - En `backend/src/modules/progress/progress.repository.ts` (líneas 25 y 179) y `backend/src/modules/sync/sync.repository.ts` (líneas 352, 413 y 522), se interpolaba un `Date` de JavaScript (`${ahora}`) dentro de plantillas `sql\`coalesce(..., ${ahora})\``.
   - Drizzle solo convierte `Date` a string ISO en columnas tipadas de `.values()`/`.set()`, **no** dentro de `sql\`...\``. Al llegar el objeto `Date` crudo a `postgres.js`, PostgreSQL/driver abortaba siempre con:
     `TypeError [ERR_INVALID_ARG_TYPE]: The "string" argument must be of type string or an instance of Buffer or ArrayBuffer. Received an instance of Date`.
   - **Por qué *"El Amor de Dios"* quedó atascado en `83%` (`Michael`, invitado):** los pasos 1–5 (`bloque_completado`, 5/6 = `83%`) no ejecutaban la rama `porcentaje >= 100`. Al llegar al paso 6 (**Recompensar**), `POST /progreso/eventos` (`tema_completado`) insertaba en `evento_progreso` (+150 XP) y luego **fallaba con HTTP 500** dentro de `actualizarProgresoTema100()`, congelando `progreso_tema_usuario` en `estado = 'en_progreso'`, `porcentaje = 83.00`, `completado_en = null` y abortando la evaluación de insignias.
   - **Por qué *"Jesús enseña con parábolas"* quedó en `0%`:**
     - Diagnóstico de datos en `Semilla` (solo lectura): de los 7 temas publicados, **2 temas tienen `0` filas en `paso_tema`** (*"Jesús enseña con parábolas"* `fc54e07e-...` y *"Los frutos del Espíritu"* `94744a93-...`), con sus 4 actividades sin `paso_id` (`null`).
     - En consecuencia, los pasos 1–5 no generaban eventos `bloque_completado`, los eventos `actividad_completada` no creaban filas en `progreso_actividad_usuario`/`progreso_tema_usuario`, y al finalizar en Recompensar (`tema_completado`), `actualizarProgresoTema100()` fallaba con el mismo HTTP 500, dejando **cero filas** en `progreso_tema_usuario` (`0%`).
2. **Error silencioso en frontend (`frontend/src/features/progress/progress.api.ts`):**
   - `enviarEventosProgreso()` capturaba cualquier excepción HTTP 500 en un `catch` y devolvía `{ procesados: 0, error: ... }` sin relanzar el error. Eso impedía el fallback a IndexedDB/Dexie y hacía que `useRecompensarPage` marcara `isSuccess: true` ("Progreso guardado") aun cuando el backend devolvía 500.
3. **Invalidación incorrecta de caché y falta de filtro por franja en fases CRECER:**
   - `use-recompensar-page.ts` invalidaba `["gamificacion"]` en lugar de `["gamification"]` (usado por `app.tsx` y `app.perfil.tsx`), no esperaba la invalidación ni invalidaba `["temas"]`.
   - `use-crecer-fase.ts` no enviaba `grupo_edad_id` a `obtenerPasos()` / `obtenerActividades()`, mezclando actividades de las 3 franjas, y omitía `tema_iniciado` cuando un tema no tenía filas en `paso_tema`.
   - En `/sync/push` (`sync.repository.ts`), `validarTemaCompletable()` contaba las actividades de **todas** las franjas (ej. 7 en *El Amor de Dios*) en lugar de filtrar por el `grupo_edad_id` del usuario.
4. **Errores CSP en `semillas-demo.pages.dev`:**
   - **`script-src 'self'` bloqueando `eval` en `index-*.js`:** en `frontend/src/main.tsx`, `z.config({ jitless: true })` estaba después de los `import` estáticos (hoisted). Al importarse rutas y esquemas Zod (`z.object(...)`) antes de ejecutar la línea 18, Zod v4 disparaba su chequeo JIT `Function("")`.
   - **`script-src-elem` inline (`sandbox eval code:1059:689`):** `frontend/dist/index.html` no contiene ningún `<script>` inline; ese aviso proviene de una extensión instalada en el navegador Firefox (se mantiene `script-src 'self'` estricto sin abrir `'unsafe-inline'` ni `'unsafe-eval'`).
   - **Hallazgo adicional en `_headers`:** faltaba `media-src` explícito (heredando `default-src 'self'`), lo que podía bloquear audios/videos firmados de Supabase Storage; se agregó `media-src 'self' data: blob: https:;`.

### 6.2 Correcciones aplicadas

- **`backend/src/modules/progress/progress.repository.ts` y `backend/src/modules/sync/sync.repository.ts`:** sustituidos todos los `${ahora}` en `sql\`coalesce(..., ...)\`` por `${ahoraIso}::timestamptz` (verificado con `EXPLAIN` real sobre Postgres), añadido upsert de `progreso_actividad_usuario` y `progreso_tema_usuario` en `actividad_completada` y `tema_iniciado`, recuperación automática de `100%` + logros al reintentar `tema_completado` idempotente, y filtrado por `grupo_edad_id` del usuario en `validarTemaCompletable()`.
- **`backend/src/shared/serializers/progreso.serializer.ts` y `backend/src/modules/sync/sync.serializer.ts`:** coerción numérica explícita (`Number(fila.porcentaje)`, `Number(fila.mejor_puntaje)`) para campos `numeric` de PostgreSQL.
- **`frontend/src/shared/config/zod-init.ts` y `frontend/src/main.tsx`:** `z.config({ jitless: true })` importado como línea 1 antes de cualquier esquema Zod, eliminando el bloqueo CSP de `Function("")` en producción.
- **`frontend/public/_headers`:** añadido `media-src 'self' data: blob: https:;` manteniendo `script-src 'self'` estricto y `connect-src` habilitado para `api-semillas-demo`, `api.semillas.org` y `*.supabase.co`.
- **`frontend/src/features/progress/progress.api.ts`, `use-recompensar-page.ts`, `use-crecer-fase.ts`, `use-temas-page.ts`, `temas-favorites.utils.ts`:** propagación real de errores HTTP en `enviarEventosProgreso()`, normalización numérica de porcentajes y estado `"completado"` → `100%` (`"completada"`), invalidación completa (`["progress"]`, `["gamification"]`, `["temas"]`, `["sync"]`), envío de `grupo_edad_id` en fases CRECER y emisión de `tema_iniciado` incluso en temas sin filas en `paso_tema`.

### 6.3 Hallazgos reportados fuera del alcance de edición (solo diagnóstico)

- **Datos en BD `PRODUCTION` (M6 CMS / contenido):** los temas publicados *"Jesús enseña con parábolas"* (`fc54e07e-...`) y *"Los frutos del Espíritu"* (`94744a93-...`) tienen `0` registros en `paso_tema` y sus actividades tienen `paso_id = null`. Con el fix actual ya pueden completarse al `100%` y sumar XP, pero conviene cargar sus 6 pasos CRECER desde el CMS para que muestren textos/versículos en cada fase.
- **M10 Social/Clubes (`backend/src/modules/clubs/clubs.repository.ts`, líneas 468–469):** `calcularProgresoReto` interpola `reto.fechaInicio` y `reto.fechaFin` dentro de `sql\`...\``; si llegan como instancias `Date`, pueden disparar el mismo `ERR_INVALID_ARG_TYPE` (no modificado aquí por pertenecer a M10; reportar al grupo de Clubes).

### 6.4 Comandos exactos para redesplegar Demo en Cloudflare (Worker + Pages)

```bash
# 1. Redesplegar Worker API demo (CORS_BASE_DOMAIN = semillas-demo.pages.dev)
bunx wrangler deploy -c backend/.tmp/wrangler.demo.toml

# 2. Compilar Frontend apuntando al Worker demo (sin alterar frontend/.env local)
VITE_API_URL=https://api-semillas-demo.antonyjaviersolorzano.workers.dev \
VITE_PUBLIC_SITE_URL=https://semillas-demo.pages.dev \
bun run --cwd frontend build

# 3. Publicar al dominio principal https://semillas-demo.pages.dev
# (la rama de producción configurada del proyecto semillas-demo es Rama_Anthony)
bunx wrangler pages deploy frontend/dist --project-name=semillas-demo --branch=Rama_Anthony
```
