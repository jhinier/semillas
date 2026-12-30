import { z } from "zod";

// Debe importarse como primer módulo en main.tsx antes de que cualquier ruta o esquema
// evalúe z.object(...), evitando que Zod v4 ejecute Function("") bajo CSP (script-src 'self').
z.config({ jitless: true });
