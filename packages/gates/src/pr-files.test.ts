import type { RestAnswer, RestClient, RestRequest } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { FILES_MOST, readChangedFiles } from "./pr-files.ts";

const signal = new AbortController().signal;

/** A fake REST client that answers each page of the list of files with `pages[page - 1]`. */
function client(pages: readonly unknown[], status = 200): Pick<RestClient, "request"> & { readonly sent: RestRequest[] } {
  const sent: RestRequest[] = [];
  return {
    sent,
    request(request) {
      sent.push(request);
      const page = Number(request.query?.["page"] ?? "1");
      const answer: RestAnswer = { status, body: pages[page - 1] ?? [], cached: false };
      return Promise.resolve(answer);
    },
  };
}

const file = (filename: string, previous?: string): Record<string, unknown> => ({ filename, ...(previous === undefined ? {} : { previous_filename: previous }) });

describe("readChangedFiles", () => {
  it("reads each page of the files, with the old path of a renamed file", async () => {
    const first = Array.from({ length: 100 }, (_, i) => file(`docs/${String(i)}.md`));
    const api = client([first, [file("ontology/target/a.json", "ontology/count/2026-12-01.json")]]);
    const read = await readChangedFiles(api, "acme/canon", 7, 101, signal);
    expect(read.ok).toBe(true);
    expect(read.ok ? read.paths.slice(-2) : []).toEqual(["ontology/target/a.json", "ontology/count/2026-12-01.json"]);
    expect(api.sent.map((request) => request.path)).toEqual(["/repos/acme/canon/pulls/7/files", "/repos/acme/canon/pulls/7/files"]);
  });

  it("fails for a refusal, a list that is shorter than the count of the event, a file with no path and too many files", async () => {
    expect(await readChangedFiles(client([], 403), "acme/canon", 7, 1, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("403") as unknown });
    expect(await readChangedFiles(client([[file("a")]]), "acme/canon", 7, 2, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("1 of the 2") as unknown });
    expect(await readChangedFiles(client([[{ sha: "x" }]]), "acme/canon", 7, 1, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("no path") as unknown });
    expect(await readChangedFiles(client([]), "acme/canon", 7, FILES_MOST + 1, signal)).toMatchObject({ ok: false });
  });
});
