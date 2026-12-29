import { describe, expect, it } from "vitest";
import { addressFacts, type AddressReaders } from "./address-facts.ts";

const HOST = "api.github.com";
const readers = (more: Partial<AddressReaders> = {}): AddressReaders => ({ system: async () => ["127.0.0.2"], server: async () => ["140.82.112.5", "140.82.112.6"], hosts: () => "127.0.0.1 localhost\n", ...more });

describe("the facts of a wrong address", () => {
  it("tells the address of each source, so a reader sees which one is wrong", async () => {
    expect(await addressFacts(HOST, readers())).toBe("The addresses of api.github.com: system 127.0.0.2, name server 140.82.112.5 140.82.112.6, hosts file none.");
  });

  it("finds the host in the hosts file, and leaves out a comment and a name that only contains the host", async () => {
    const hosts = (): string => `# 10.0.0.1 ${HOST}\n10.0.0.2 x${HOST}\n127.0.0.2\tother ${HOST}\n`;
    expect(await addressFacts(HOST, readers({ hosts }))).toContain("hosts file 127.0.0.2.");
  });

  it("does not throw when a source gives no answer", async () => {
    const fault = (): never => {
      throw new Error("no file");
    };
    expect(await addressFacts(HOST, { system: async () => fault(), server: async () => fault(), hosts: fault })).toBe("The addresses of api.github.com: system no answer (no file), name server no answer (no file), hosts file no answer (no file).");
  });
});
