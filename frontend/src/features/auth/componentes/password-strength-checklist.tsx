import { CheckCircle2, Circle } from "lucide-react";
import { evaluarRequisitosContrasena } from "../schemas/auth.schemas";

export interface PasswordStrengthChecklistProps {
  password: string;
}

export function PasswordStrengthChecklist({ password }: PasswordStrengthChecklistProps) {
  const evaluacion = evaluarRequisitosContrasena(password);

  return (
    <div
      className="password-checklist"
      aria-live="polite"
      aria-label="Requisitos de seguridad de la contraseña"
    >
      <div className="password-checklist__header">
        <span className="password-checklist__title">Seguridad de la contraseña</span>
        <span
          className={`password-checklist__badge ${
            evaluacion.esValida ? "is-complete" : ""
          }`}
        >
          {evaluacion.esValida
            ? "Contraseña segura"
            : `${evaluacion.cumplidos}/${evaluacion.total} cumplidos`}
        </span>
      </div>

      <ul className="password-checklist__list" role="list">
        {evaluacion.requisitos.map((requisito) => (
          <li
            key={requisito.id}
            data-testid={`password-rule-${requisito.id}`}
            data-met={requisito.cumplido ? "true" : "false"}
            className={`password-checklist__item ${
              requisito.cumplido ? "is-met" : "is-pending"
            }`}
          >
            {requisito.cumplido ? (
              <CheckCircle2
                size={16}
                className="password-checklist__icon password-checklist__icon--met"
                aria-hidden="true"
              />
            ) : (
              <Circle
                size={16}
                className="password-checklist__icon password-checklist__icon--pending"
                aria-hidden="true"
              />
            )}
            <span>{requisito.etiqueta}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
