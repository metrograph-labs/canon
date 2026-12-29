/**
 * The store of the records and the rows (docs/STORAGE.md, "The store of the pages"): the switch, the bytes of each store
 * and the read of a page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RUNS_FILE as RUNS_FILE_OF_GATE, siteRead, type SiteSizes } from "@canon/gates";
import { buildTargetIndex, readOntology, targetsOf } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { kindDataOf, siteRecordsOf } from "../scripts/kind-data.ts";
import { siteDataOf } from "../scripts/site-data.ts";
import { storedFile, storeOf } from "../scripts/site-store.ts";
import { canonOf } from "./model.ts";
import { RUNS_FILE } from "./runs-file.ts";
import { buildScene } from "./scene.ts";
import { POINTS_FILE, type SiteStore, SPACES_FILE, storedPath, textOfStored } from "./site-files.ts";

const ontology = readOntology(fileURLToPath(new URL("../../../", import.meta.url)));
const kinds = kindDataOf(ontology);
const canon = canonOf(siteRecordsOf(ontology, kinds));
const data = siteDataOf(canon, buildScene(canon), kinds.kinds, storeOf({}));

/** This function gives the bytes of a file of a store. */
function bytesOf(path: string, text: string, store: SiteStore): Uint8Array<ArrayBuffer> {
  const { source } = storedFile(path, text, store);
  return typeof source === "string" ? new TextEncoder().encode(source) : new Uint8Array(source);
}

/** The files that a page reads on demand: the records, the rows, the boxes and the relations. */
const onDemand = [...data.files].filter(([path]) => /^data\/(?:records|rows|boxes|relations)\//.test(path));

/** The count of bytes of each file in the store of the site. The tests share it, because the compression of all files takes the most time. */
const storedBytes = new Map([...data.files].map(([path, text]) => [path, bytesOf(path, text, data.summary.store).length]));

/** The count of bytes of the target index of the site, made one time for the same reason. */
const indexBytes = [...buildTargetIndex(ontology).values()].reduce((sum, source) => sum + Buffer.byteLength(source), 0);

describe("the store of the pages", () => {
  it("is compact by default, and refuses a name that the page cannot read", () => {
    expect([storeOf({}), storeOf({ SITE_STORE: "" }), storeOf({ SITE_STORE: "compact" }), storeOf({ SITE_STORE: "plain" })]).toEqual(["compact", "compact", "compact", "plain"]);
    expect(() => storeOf({ SITE_STORE: "bucket" })).toThrow("SITE_STORE is compact or plain, not bucket.");
    expect(data.summary.store).toBe("compact");
  });

  it("packs only the files that a page reads on demand: each file that another reader gets keeps its address", () => {
    expect(onDemand.length).toBeGreaterThan(1);
    for (const [path] of onDemand) expect(storedPath(path, data.summary.store)).toBe(`${path}.gz`);
    for (const path of [POINTS_FILE, SPACES_FILE, "data/targets/index.json", "data/targets/targets/00000.json", "runs.json"]) expect(storedPath(path, "compact")).toBe(path);
    for (const path of data.files.keys()) expect(storedPath(path, "plain")).toBe(path);
  });

  it("holds the files that a page reads on demand in less than one quarter of their JSON, so the site has room for more targets", () => {
    let plain = 0;
    let stored = 0;
    for (const [path, text] of onDemand) {
      plain += Buffer.byteLength(text);
      stored += storedBytes.get(path) ?? Number.NaN;
    }
    expect(stored / plain).toBeLessThan(0.25);
  });

  it("keeps the real site under the law of its size, so the gate of the store does not read a law that is too low", () => {
    const file = JSON.parse(readFileSync(fileURLToPath(new URL("../../gates/data/site-size.json", import.meta.url)), "utf8")) as SiteSizes;
    const read = siteRead(file.sizes, targetsOf(ontology).length);
    if (read.tag === "err") throw new Error(read.error);
    let bytes = indexBytes;
    for (const count of storedBytes.values()) bytes += count;
    expect(bytes).toBeLessThan(read.value.size.high);
  });

  it("writes the runs to the file that the gate of the size leaves out", () => {
    expect(RUNS_FILE_OF_GATE).toBe(RUNS_FILE);
  });

  it("gives a page the same text from each store, and also when the server unpacks the file", async () => {
    const text = JSON.stringify({ records: { "problem.é": { title: "∑ 🎲" } } });
    const path = "data/records/1/0.json";
    for (const store of ["compact", "plain"] as const) expect(await textOfStored(bytesOf(path, text, store)), store).toBe(text);
    expect(await textOfStored(new TextEncoder().encode(text))).toBe(text);
    expect(await textOfStored(new Uint8Array())).toBe("");
    // The same text gives the same bytes, so a build with no change gives the same site.
    expect(bytesOf(path, text, "compact")).toEqual(bytesOf(path, text, "compact"));
  });

  it("refuses a file that was cut", async () => {
    const [path, text] = onDemand[0] ?? ["", ""];
    const whole = bytesOf(path, text, "compact");
    await expect(textOfStored(whole.slice(0, whole.length - 20))).rejects.toThrow();
  });
});
