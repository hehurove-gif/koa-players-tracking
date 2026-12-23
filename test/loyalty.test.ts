import { describe, expect, it } from "vitest";
import { detectColumns, personKey, toAttendees } from "../public/loyalty.js";

describe("export de asistentes", () => {
  it("reconoce a la misma persona con otras mayúsculas, acentos o espacios", () => {
    expect(personKey("  Ñandú   GG ")).toBe(personKey("nandu gg"));
    expect(personKey("ネス")).not.toBe("");
  });
  it("adivina las columnas del gamertag y de referido", () => {
    expect(detectColumns(["Id", "Short GamerTag", "GamerTag", "¿Vienes referido de alguien?"])).toEqual({ tag: "GamerTag", referrer: "¿Vienes referido de alguien?" });
    expect(detectColumns(["Email"])).toEqual({ tag: "", referrer: "" });
  });
  it("solo saca tag y referido, sin vacíos ni repetidos", () => {
    const rows = [{ GamerTag: "Ana", Email: "a@x.mx", Ref: "" }, { GamerTag: "ANA ", Ref: "SunE" }, { GamerTag: "  " }];
    expect(toAttendees(rows, { tag: "GamerTag", referrer: "Ref" })).toEqual([{ tag: "ANA", referrer: "SunE" }]);
  });
});
