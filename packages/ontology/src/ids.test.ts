import { random } from "@mark1russell7/rigor-generators";
import { kebabCase } from "@mark1russell7/text/case";
import { describe, expect, it } from "vitest";
import { findRoot } from "./cli.ts";
import { idPart, npmPackageId, repositoryId } from "./ids.ts";
import { readOntology } from "./load.ts";

const { records } = readOntology(findRoot(import.meta.dirname) ?? ".");

describe("idPart", () => {
  it("gives the name in kebab case", () => {
    expect(["greatCircleKm", "HTMLParser", "@mark1russell7/text", "Node.js 22", "__proto__"].map(idPart)).toEqual(["great-circle-km", "html-parser", "mark1russell7-text", "node-js-22", "proto"]);
    expect(["", "---", "日本"].map(idPart)).toEqual(["", "", ""]);
  });

  it("gives only characters of ASCII for each seeded name, and the kebab case of the home for a name in ASCII", () => {
    const rng = random("canon-id-parts");
    const parts = ["Http", "URL", "parse", "v2", "π", "É", "ß", "_", ".", "/", " ", "9", "Aß"];
    for (let i = 0; i < 1000; i++) {
      const name = Array.from({ length: rng.int(0, 6) }, () => rng.pick(parts)).join("");
      const id = idPart(name);
      expect(id).toMatch(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/u);
      expect(idPart(id)).toBe(id);
      if (/^[ -~]*$/u.test(name)) expect(id).toBe(kebabCase(name));
    }
  });

  it("gives the id of each repository and of each npm package of canon from its name", () => {
    const ofKind = (kind: string): readonly (typeof records)[number]["record"][] => records.map(({ record }) => record).filter((record) => record.kind === kind);
    const repositories = ofKind("repository");
    expect(repositories.length).toBeGreaterThan(30);
    expect(repositories.map((record) => repositoryId(String(record.attrs["owner"]), String(record.attrs["name"])))).toEqual(repositories.map((record) => record.id));
    const packages = ofKind("package").filter((record) => record.id.startsWith("package.npm."));
    expect(packages.length).toBeGreaterThan(30);
    expect(packages.map((record) => npmPackageId(String(record.attrs["name"])))).toEqual(packages.map((record) => record.id));
  });
});
