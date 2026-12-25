import { describe, expect, it } from "vitest";
import { pathOfId } from "./ids.ts";
import type { EntityRecord } from "./types.ts";
import { isEmptyPlan, planWrite, recordText } from "./write.ts";

const record = (id: string, source?: string): EntityRecord => ({
  id,
  kind: "repository",
  attrs: { owner: "acme", name: id.split(".")[2] ?? "", url: "https://github.com/acme/x", exists: true },
  ...(source === undefined ? {} : { envelope: { source_ids: [source] } }),
});

const owns = (entry: EntityRecord): boolean => entry.envelope?.source_ids?.includes("source.import") === true;
const loaded = (entry: EntityRecord) => ({ path: pathOfId(entry.id), record: entry });
const root = "a folder that does not exist";

describe("planWrite", () => {
  it("writes each new record and removes each old record of the program with no new record", () => {
    const plan = planWrite(root, [record("repository.acme.new", "source.import")], [loaded(record("repository.acme.old", "source.import"))], owns);
    expect([...plan.write.keys()]).toEqual([pathOfId("repository.acme.new")]);
    expect(plan.write.get(pathOfId("repository.acme.new"))).toBe(recordText(record("repository.acme.new", "source.import")));
    expect(plan.remove).toEqual([pathOfId("repository.acme.old")]);
    expect(plan.keep).toEqual([]);
  });

  it("never writes over or removes a record that a person wrote, and tells it", () => {
    const person = record("repository.acme.tool");
    const plan = planWrite(root, [record("repository.acme.tool", "source.import")], [loaded(person), loaded(record("repository.acme.note"))], owns);
    expect(plan.write.size).toBe(0);
    expect(plan.remove).toEqual([]);
    expect(plan.keep).toEqual([pathOfId("repository.acme.tool")]);
    expect(isEmptyPlan(plan)).toBe(true);
  });

  it("removes a file of the program that it knows only by its path, and keeps the file of a new record", () => {
    const old = pathOfId("repository.acme.old");
    const plan = planWrite(root, [record("repository.acme.new", "source.import")], [], owns, [old, pathOfId("repository.acme.new")]);
    expect([...plan.write.keys()]).toEqual([pathOfId("repository.acme.new")]);
    expect(plan.remove).toEqual([old]);
  });
});
