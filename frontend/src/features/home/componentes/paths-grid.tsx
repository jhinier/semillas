import * as React from "react";
import { SendaCard } from "./senda-card";

export interface PathsGridProps {
  sendaPadreImg: string;
  sendaHijoImg: string;
  sendaEspirituImg: string;
  sendas?: Array<{
    codigo: string;
    nombre: string;
    descripcion?: string | null;
  }>;
}

export const PathsGrid: React.FC<PathsGridProps> = ({
  sendaPadreImg,
  sendaHijoImg,
  sendaEspirituImg,
  sendas,
}) => {
  const padre = sendas?.find((s) => s.codigo === "padre");
  const hijo = sendas?.find((s) => s.codigo === "hijo");
  const espiritu = sendas?.find((s) => s.codigo === "espiritu");

  return (
    <section className="home-paths" aria-labelledby="home-paths-title">
      <div className="home-section-head">
        <h2 id="home-paths-title" className="home-section-head__title">Elige tu senda</h2>
        <span className="home-section-head__note">Explora una ruta para seguir aprendiendo</span>
      </div>

      <div className="paths-grid">
        <SendaCard
          variante="padre"
          imagenUrl={sendaPadreImg}
          label="Senda del"
          titulo="Padre"
          descripcion={padre?.descripcion || "Dios es nuestro Padre amoroso."}
          hash="padre"
        />
        <SendaCard
          variante="hijo"
          imagenUrl={sendaHijoImg}
          label="Senda del"
          titulo="Hijo"
          descripcion={hijo?.descripcion || "Jesús es nuestro Salvador y amigo."}
          hash="hijo"
        />
        <SendaCard
          variante="espiritu"
          imagenUrl={sendaEspirituImg}
          label="Senda del"
          titulo="Espíritu Santo"
          descripcion={espiritu?.descripcion || "El Espíritu Santo nos guía y fortalece."}
          hash="espiritu"
        />
      </div>
    </section>
  );
};
