import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PasswordStrengthChecklist } from "./password-strength-checklist";

describe("PasswordStrengthChecklist (SG-28)", () => {
  it("muestra 0/4 cumplidos cuando la contraseña está vacía", () => {
    const html = renderToStaticMarkup(<PasswordStrengthChecklist password="" />);
    expect(html).toContain("0/4 cumplidos");
    expect(html).toContain("Mínimo 8 caracteres");
    expect(html).toContain("Al menos una letra mayúscula");
    expect(html).toContain("Al menos una letra minúscula");
    expect(html).toContain("Al menos un carácter especial");
    expect(html).not.toContain("Contraseña segura");
  });

  it("marca en verde y muestra Contraseña segura cuando cumple todos los requisitos", () => {
    const html = renderToStaticMarkup(<PasswordStrengthChecklist password="Semilla2026!" />);
    expect(html).toContain("Contraseña segura");
    expect(html).toContain('data-testid="password-rule-longitud" data-met="true"');
    expect(html).toContain('data-testid="password-rule-mayuscula" data-met="true"');
    expect(html).toContain('data-testid="password-rule-minuscula" data-met="true"');
    expect(html).toContain('data-testid="password-rule-especial" data-met="true"');
  });
});
