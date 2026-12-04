import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { layout } from "ireko";
import { describe, expect, it } from "vitest";
import { AGENTS_PAGE, canonOf, detailOf, factsOf, factsText, filterTargets, GAP_WORDS, gapWords, graphInput, NO_HOME, partialResultsOf, relatedBoxes, shortName, targetCounts, targetPrompt } from "./model.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const records = readOntology(root).records.map((loaded) => loaded.record);
const canon = canonOf(records);

describe("the records of the page", () => {
  it("holds each record of the ontology, with each target in the order of the target query", () => {
    expect(canon.byId.size).toBe(records.length);
    expect(canon.targets.length).toBe(records.filter((record) => record.kind === "target").length);
    const claimable = canon.targets.map((target) => target.attrs.claimable);
    expect(claimable).toEqual([...claimable].sort((a, b) => Number(b) - Number(a)));
  });

  it("indexes each relation at its end", () => {
    const edges = records.flatMap((record) => record.edges ?? []);
    expect([...canon.incoming.values()].reduce((sum, list) => sum + list.length, 0)).toBe(edges.length);
  });
});

describe("the map of homes", () => {
  const input = graphInput(canon);
  const ids = (node: { id: string; children?: readonly { id: string }[] }): string[] => [node.id, ...(node.children ?? []).flatMap((child) => ids(child as never))];
  const all = ids(input.root as never);

  it("puts each area in exactly one box, and each package that covers an area in that area", () => {
    const areas = canon.ofKind.get("area") ?? [];
    for (const area of areas) expect(all.filter((id) => id === area.id)).toHaveLength(1);
    const covering = (canon.ofKind.get("package") ?? []).filter((record) => (record.edges ?? []).some((edge) => edge.type === "covers"));
    for (const record of covering) expect(all).toContain(record.id);
  });

  it("puts an area in the box of its home repository, else in the box with no home", () => {
    for (const home of input.root.children ?? []) {
      for (const area of home.children ?? []) {
        if (home.id === NO_HOME) expect(canon.incoming.get(area.id)?.some((edge) => edge.type === "home-of") ?? false).toBe(false);
        else expect(canon.byId.get(home.id)?.edges?.some((edge) => edge.type === "home-of" && edge.to === area.id)).toBe(true);
      }
    }
  });

  it("is a layout that ireko places with no issue of an error", () => {
    const placed = layout(input);
    expect(placed.nodes.length).toBeGreaterThan(canon.ofKind.get("area")?.length ?? 0);
    expect(placed.issues.filter((issue) => issue.severity === "error")).toEqual([]);
  });
});

describe("the details of a record", () => {
  it("gives each relation of a package in both directions, with its title", () => {
    const record = (canon.ofKind.get("package") ?? []).find((pkg) => (pkg.edges ?? []).length > 0);
    expect(record).toBeDefined();
    const detail = detailOf(canon, record?.id ?? "");
    expect(detail?.relations.filter((relation) => relation.words === "part-of")).toHaveLength((record?.edges ?? []).filter((edge) => edge.type === "part-of").length);
    const area = record?.edges?.find((edge) => edge.type === "covers")?.to ?? "";
    expect(detailOf(canon, area)?.relations.some((relation) => relation.words === "is covered by" && relation.id === record?.id)).toBe(true);
  });

  it("lists the partial results of a target, and gives the reverse of about with the kind of its record", () => {
    const withPartial = canon.targets.filter((target) => (target.attrs.partial ?? []).length > 0);
    expect(withPartial.length, "the records have a target with a partial result").toBeGreaterThan(0);
    for (const target of withPartial) {
      const results = partialResultsOf(canon, target);
      expect(results.map((result) => result.id)).toEqual(target.attrs.partial);
      for (const result of results) expect([canon.byId.get(result.id)?.kind, result.summary.length > 0]).toEqual(["result", true]);
      const problem = target.edges?.find((edge) => edge.type === "about")?.to ?? "";
      const words = new Map(detailOf(canon, problem)?.relations.map((relation) => [relation.id, relation.words]));
      expect(words.get(target.id)).toBe("has the target");
      for (const result of results) expect(words.get(result.id)).toBe("has the result");
    }
    const whole = canon.targets.find((target) => target.attrs.partial === undefined);
    expect(whole === undefined ? [] : partialResultsOf(canon, whole)).toEqual([]);
  });

  it("gives a link only for an https address", () => {
    for (const record of records) for (const fact of detailOf(canon, record.id)?.facts ?? []) if (fact.url) expect(fact.url).toMatch(/^https:\/\//);
  });

  it("gives undefined for an id with no record, and marks only the boxes of the map", () => {
    expect(detailOf(canon, "area.no-such-area")).toBeUndefined();
    const area = canon.ofKind.get("area")?.[0]?.id ?? "";
    expect(relatedBoxes(canon, area, new Set([area]))).toEqual([area]);
    expect(relatedBoxes(canon, "area.no-such-area", new Set())).toEqual([]);
  });

  it("gives a package its name without its scope", () => {
    const scoped = (canon.ofKind.get("package") ?? []).find((record) => String((record.attrs as { name?: string }).name).startsWith("@"));
    if (scoped) expect(shortName(canon, scoped.id)).not.toContain("@");
  });
});

describe("the list of the targets", () => {
  it("filters by gap, size, claim and words, and keeps the order", () => {
    const counts = targetCounts(canon.targets);
    for (const [gap, n] of counts.byGap) expect(filterTargets(canon.targets, { gap })).toHaveLength(n);
    for (const [size, n] of counts.bySize) expect(filterTargets(canon.targets, { size })).toHaveLength(n);
    expect(filterTargets(canon.targets, { claimable: true })).toHaveLength(counts.claimable);
    expect(filterTargets(canon.targets, {})).toEqual(canon.targets);
    const first = canon.targets[0];
    if (first) expect(filterTargets(canon.targets, { words: first.id.toUpperCase() })).toContain(first);
    expect(filterTargets(canon.targets, { words: "no-such-word-in-any-target" })).toEqual([]);
  });

  it("gives the facts of the row of each target: the work, the checks, the why after the words of its gap, and the partial results", () => {
    for (const target of canon.targets) {
      const facts = factsOf(canon, target);
      expect(facts).toMatchObject({ id: target.id, title: target.attrs.title, size: target.attrs.size, home: target.attrs.home });
      expect(facts.work).toBe(target.attrs.acceptance.text);
      expect(facts.checks).toEqual(target.attrs.acceptance.checks);
      expect(facts.why).toBe(`${gapWords(target.attrs.gap)}. ${target.attrs.why}`);
      const partial = partialResultsOf(canon, target);
      if (partial.length === 0) expect(facts.partial).toBe("");
      else expect(facts.partial).toBe(`Partial results: ${partial.map((result) => `${result.name}: ${result.summary}`).join(" · ")}`);
    }
  });

  it("searches the rows by the id, the title and the home of a target", () => {
    expect(factsText({ id: "target.a", title: "The title", home: "@scope/home" })).toBe("target.a The title @scope/home");
  });

  it("has words for each gap of the targets", () => {
    for (const target of canon.targets) expect(GAP_WORDS[target.attrs.gap]).toBeTruthy();
  });

  it("has words for each gap of the ontology, also a gap with no live target", () => {
    // The ontology has the gaps only as a type, so the test reads the type from the source. A new gap with no words here
    // fails at its own pull request, also before it has a target. Roadmap C107 makes it a type error.
    const source = readFileSync(new URL("../../ontology/src/targets.ts", import.meta.url), "utf8");
    const union = /export type Gap =([^;]+);/.exec(source)?.[1] ?? "";
    const gaps = [...union.matchAll(/"([a-z-]+)"/g)].map((match) => match[1] ?? "");
    expect(gaps).toContain("proposed");
    expect(gaps.filter((gap) => !Object.hasOwn(GAP_WORDS, gap))).toEqual([]);
  });

  it("gives words for a gap with no words of its own, so a new gap of the ontology does not stop the site", () => {
    expect(gapWords("find-copy")).toBe("Find copies");
    expect(gapWords("a-new-gap")).toBe("Close the gap a-new-gap");
    // A name of the prototype of an object is no gap.
    expect(gapWords("constructor")).toBe("Close the gap constructor");
  });

  it("gives the instruction for an agent with the agent page and the id of the target", () => {
    const first = canon.targets.find((target) => target.attrs.claimable);
    expect(first).toBeDefined();
    if (first) expect(targetPrompt(first)).toBe(`Read ${AGENTS_PAGE} and close the target ${first.id}.`);
    expect(AGENTS_PAGE).toBe("https://github.com/metrograph-labs/canon/blob/main/AGENTS.md");
  });
});
