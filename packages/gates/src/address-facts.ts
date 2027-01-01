// The facts of a wrong address of a host. Some machines of GitHub give a loopback address for the host of its API, and
// the new lookups of the client do not always repair it. These facts tell which part of the machine gives the wrong address.
import { lookup, resolve4 } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { errorMessage } from "@mark1russell7/text";

/** The readers of the facts. Tests replace them. */
export interface AddressReaders {
  /** The addresses from the operating system, which reads the hosts file first. */
  readonly system: (host: string) => Promise<readonly string[]>;
  /** The addresses from the name server, with no hosts file. */
  readonly server: (host: string) => Promise<readonly string[]>;
  /** The text of the hosts file. */
  readonly hosts: () => string;
}

/** The readers of this machine. */
export const MACHINE_READERS: AddressReaders = {
  system: async (host) => (await lookup(host, { all: true })).map(({ address }) => address),
  server: (host) => resolve4(host),
  hosts: () => readFileSync("/etc/hosts", "utf8"),
};

/** This function gives one line with the addresses of `host` from the system, from the name server and from the hosts file. It does not throw. */
export async function addressFacts(host: string, readers: AddressReaders = MACHINE_READERS): Promise<string> {
  const told = async (read: () => Promise<readonly string[]>): Promise<string> => {
    try {
      const found = await read();
      return found.length === 0 ? "none" : found.join(" ");
    } catch (error) {
      return `no answer (${errorMessage(error)})`;
    }
  };
  const inHosts = (): Promise<readonly string[]> => Promise.resolve().then(() => readers.hosts().split("\n").filter((line) => !line.trimStart().startsWith("#") && line.split(/\s+/).includes(host)).map((line) => line.trim().split(/\s+/)[0] ?? ""));
  const [system, server, hosts] = await Promise.all([told(() => readers.system(host)), told(() => readers.server(host)), told(inHosts)]);
  return `The addresses of ${host}: system ${system}, name server ${server}, hosts file ${hosts}.`;
}
