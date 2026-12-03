import type { Exchange, Reply, Transport } from "polite-crawler/api";
import { describe, expect, it } from "vitest";
import { politeFetch } from "./polite.ts";

const TOKEN = "ghp_secret0123456789abcdef";

const reply = (status: number, body = ""): Reply => ({ status, statusText: "", headers: {}, body });

/** A fake transport: it gives the reply of each URL, and keeps each exchange and the most requests of a host at one time. */
function fakeTransport(replies: Readonly<Record<string, Reply | Error>>) {
  const sent: Exchange[] = [];
  const active = new Map<string, number>();
  const most = new Map<string, number>();
  const transport: Transport = async (exchange) => {
    const host = new URL(exchange.url).host;
    sent.push(exchange);
    active.set(host, (active.get(host) ?? 0) + 1);
    most.set(host, Math.max(most.get(host) ?? 0, active.get(host) ?? 0));
    await new Promise((resolve) => setTimeout(resolve, 5));
    active.set(host, (active.get(host) ?? 1) - 1);
    const answer = replies[exchange.url];
    if (answer === undefined) throw new Error(`no reply for ${exchange.url}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { transport, sent, most };
}

describe("politeFetch", () => {
  it("gives the text of each answer 2xx, HTTP <status> for another status, and the text of an error", async () => {
    const { transport } = fakeTransport({
      "https://api.github.com/users/a/repos": reply(200, "[]"),
      "https://registry.npmjs.org/b/latest": reply(404),
      "https://pages.example/atlas.json": new Error("the connection closed"),
    });
    const answers = await politeFetch({ transport })(["https://api.github.com/users/a/repos", "https://registry.npmjs.org/b/latest", "https://pages.example/atlas.json"]);
    expect(Object.fromEntries(answers)).toEqual({
      "https://api.github.com/users/a/repos": { text: "[]" },
      "https://registry.npmjs.org/b/latest": { error: "HTTP 404" },
      "https://pages.example/atlas.json": { error: expect.stringContaining("the connection closed") },
    });
  });

  it("sends the token only to the API of GitHub, and removes it from the text of an error", async () => {
    const { transport, sent } = fakeTransport({
      "https://api.github.com/users/a/repos": reply(200, "[]"),
      "https://api.github.com/users/b/repos": new Error(`the server refused the token ${TOKEN}`),
      "https://registry.npmjs.org/c/latest": reply(200, "{}"),
    });
    const answers = await politeFetch({ transport, githubToken: TOKEN })(["https://api.github.com/users/a/repos", "https://api.github.com/users/b/repos", "https://registry.npmjs.org/c/latest"]);
    const headersOf = (url: string): Readonly<Record<string, string>> | undefined => sent.find((exchange) => exchange.url === url)?.headers;
    expect(headersOf("https://api.github.com/users/a/repos")?.["authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(headersOf("https://registry.npmjs.org/c/latest")).toEqual({});
    expect(JSON.stringify([...answers])).not.toContain(TOKEN);
    expect(answers.get("https://api.github.com/users/b/repos")).toEqual({ error: expect.stringContaining("the server refused the token") });
  });

  it("sends no token when the token is empty, and one request of a host at a time", async () => {
    const urls = ["https://registry.npmjs.org/a/latest", "https://registry.npmjs.org/b/latest", "https://api.github.com/users/a/repos"];
    const { transport, sent, most } = fakeTransport(Object.fromEntries(urls.map((url) => [url, reply(200, url)])));
    const answers = await politeFetch({ transport, githubToken: "" })(urls);
    expect([...answers.keys()]).toEqual(urls);
    expect(sent.every((exchange) => exchange.headers["authorization"] === undefined)).toBe(true);
    expect(Object.fromEntries(most)).toEqual({ "registry.npmjs.org": 1, "api.github.com": 1 });
  });

  it("gives an empty map for no URL", async () => {
    expect((await politeFetch({ transport: fakeTransport({}).transport })([])).size).toBe(0);
  });
});
