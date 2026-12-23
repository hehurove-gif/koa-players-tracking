import { describe, expect, it } from "vitest";
import { DEFAULTS, detectColumns, loyalty, personKey, toAttendees } from "../public/loyalty.js";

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

describe("fidelidad", () => {
  const events = [{ id: 1, date: "2026-10-01" }, { id: 2, date: "2026-11-05" }, { id: 3, date: "2026-11-12" }];
  const row = (event_id: number, tag: string, referrer = "", attended = 1) => ({ event_id, person: personKey(tag), tag, referrer, attended });
  const rows = [row(1, "Ana", "SunE"), row(2, "Ana", "manlar"), row(3, "Ana", "SunE"), row(3, "Beto", "Ninguno/redes sociales"), row(3, "SunE", "SunE"), row(2, "Caro", "", 0)];
  const get = (r: ReturnType<typeof loyalty>, tag: string) => r.people.find((p) => p.tag === tag)!;
  const friend = (r: ReturnType<typeof loyalty>, tag: string) => r.community.find((c) => c.tag === tag)!;

  it("quien vuelve suma más que quien apenas llega, y ambos suman", () => {
    const r = loyalty(events, rows, []);
    expect(get(r, "Ana").points).toBe(10 + 15 + 15);
    expect(get(r, "Beto").points).toBe(10);
    expect(get(r, "Ana").streak).toBe(3);
    expect(r.people[0]!.tag).toBe("Ana");
    expect(get(r, "Caro")).toBeUndefined();
  });
  it("cada voto suma al elegido y el primer invitador gana cuando su invitado vuelve", () => {
    const r = loyalty(events, rows, []);
    expect(friend(r, "SunE")).toMatchObject({ votes: 2, invited: 1, returns: 2, points: 2 * 5 + 2 * 3 });
    expect(friend(r, "manlar")).toMatchObject({ votes: 1, invited: 0, points: 5 });
    expect(r.community.length).toBe(2); // "Ninguno" y elegirse a uno mismo no cuentan
  });
  it("el periodo solo limita lo que se suma: el historial decide quién es nuevo", () => {
    const r = loyalty(events, rows, [], DEFAULTS, { from: "2026-11-01", to: "2026-11-31" });
    expect(r.total).toBe(2);
    expect(get(r, "Ana").points).toBe(30);
    expect(friend(r, "SunE")).toMatchObject({ votes: 1, returns: 2 });
  });
  it("une nombres sin contar doble y aplica los valores configurados", () => {
    const two = [row(1, "Noisycoon"), row(2, "Noisy"), row(2, "Noisycoon"), row(3, "Dani", "noisy")];
    const r = loyalty(events, two, [{ alias: "noisy", person: "noisycoon" }], { attend: 1, back: 2, vote: 7, invite: 0 });
    expect(r.people.find((p) => p.person === "noisycoon")).toMatchObject({ n: 2, points: 4 });
    expect(r.community[0]).toMatchObject({ person: "noisycoon", votes: 1, points: 7 });
  });
});
