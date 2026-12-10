import { describe, expect, it } from "vitest";
import { normalizarCelularRecuperacao, payloadRecuperacao } from "./password-recovery-service";

describe("recuperação por canal", () => {
  it.each(["27999991234", "(27) 99999-1234", "+55 27 99999-1234"])("normaliza %s", (phone) => {
    expect(normalizarCelularRecuperacao(phone)).toBe("27999991234");
  });
  it.each(["2733331234", "abc27999991234", ""])("recusa %s", (phone) => {
    expect(normalizarCelularRecuperacao(phone)).toBeNull();
  });
  it("envia somente o identificador do canal escolhido", () => {
    expect(payloadRecuperacao({canal:"EMAIL",valor:"teste@example.com"})).toEqual({canal:"EMAIL",email:"teste@example.com"});
    expect(payloadRecuperacao({canal:"WHATSAPP",valor:"27999991234"})).toEqual({canal:"WHATSAPP",telefone:"27999991234"});
  });
});
