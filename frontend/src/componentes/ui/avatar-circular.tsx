// frontend/src/componentes/ui/avatar-circular.tsx
import * as React from "react";
import { unirClases } from "@/lib/utilidades";
import { obtenerAvatarRespaldo, resolverAvatar } from "@/shared/constants/avatares";

export interface PropiedadesAvatarCircular {
  src: string;
  alt: string;
  tamano?: "xs" | "sm" | "md" | "lg";
  clase?: string;
}

const TAMANOS = {
  xs: "h-8 w-8",
  sm: "h-10 w-10",
  md: "h-12 w-12",
  lg: "h-16 w-16",
};

export function AvatarCircular({ src, alt, tamano = "md", clase }: PropiedadesAvatarCircular) {
  const resuelto = resolverAvatar(src, alt);
  const respaldo = obtenerAvatarRespaldo(alt);
  const [falloCarga, setFalloCarga] = React.useState(false);

  React.useEffect(() => {
    setFalloCarga(false);
  }, [src]);

  return (
    <div className={unirClases(
      "flex-shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-slate-100 shadow-sm",
      TAMANOS[tamano],
      clase,
    )}>
      <img
        src={falloCarga ? respaldo : resuelto}
        alt={alt}
        onError={() => {
          if (!falloCarga) setFalloCarga(true);
        }}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
