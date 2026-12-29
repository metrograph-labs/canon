// The CPU profile of a step of a rung (roadmap C115). The law of a step tells that its time grows too fast, and the
// profile tells which function makes it grow. The driver starts the step one more time with the profiler of V8. The
// functions with the most time of their own go to the artifact of the rung, so two rungs show the function that grows.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The flags of Node.js that write the profile of a step into the folder `folder`. One sample is for 2 ms, so a step of 30 minutes has less than one million samples. */
export function profileFlags(folder: string): readonly string[] {
  return ["--cpu-prof", "--cpu-prof-interval=2000", `--cpu-prof-dir=${folder}`];
}

/** The part of a file of `--cpu-prof` that the driver reads. */
export interface CpuProfile {
  readonly nodes: readonly { readonly id: number; readonly callFrame: { readonly functionName: string; readonly url: string } }[];
  /** The node of each sample. */
  readonly samples: readonly number[];
  /** The time before each sample, in microseconds. */
  readonly timeDeltas: readonly number[];
}

/** The time of a function: its name, its file and the time in its own code, with no time of the functions that it calls. */
export interface OwnTime {
  readonly name: string;
  readonly file: string;
  readonly ms: number;
}

/** The count of the functions in the file of a profile. */
export const PROFILE_FUNCTIONS = 25;

/**
 * This function gives the last two parts of the path of a script. The bundler puts a new number and hash into the name
 * of the config of each build, so the function removes them. Then a function has one name at each rung.
 */
export function profileFile(url: string): string {
  return url.split("/").slice(-2).join("/").replace(/\.timestamp-[\w-]+(?=\.)/, "");
}

/** This function gives the functions with the most time of their own, the largest first. The threads of a step each have a profile, and their times add up. */
export function ownTimes(profiles: readonly CpuProfile[], most: number = PROFILE_FUNCTIONS): readonly OwnTime[] {
  const times = new Map<string, OwnTime>();
  for (const { nodes, samples, timeDeltas } of profiles) {
    const frames = new Map(nodes.map((node) => [node.id, node.callFrame]));
    for (const [at, id] of samples.entries()) {
      const frame = frames.get(id);
      if (frame === undefined) continue;
      const name = frame.functionName === "" ? "(anonymous)" : frame.functionName;
      const file = profileFile(frame.url);
      const key = `${name} ${file}`;
      times.set(key, { name, file, ms: (times.get(key)?.ms ?? 0) + (timeDeltas[at] ?? 0) / 1000 });
    }
  }
  return [...times.values()].filter((time) => time.name !== "(idle)").sort((a, b) => b.ms - a.ms).slice(0, most);
}

/** The profiles of a folder, and the names of the files that are no profile. */
export interface ReadProfiles {
  readonly profiles: readonly CpuProfile[];
  readonly broken: readonly string[];
}

/** This function reads the profiles of a folder. A step that stops can leave a file with half of a profile, so a broken file gives its name and no error. */
export function readProfiles(folder: string): ReadProfiles {
  const profiles: CpuProfile[] = [];
  const broken: string[] = [];
  for (const name of readdirSync(folder).filter((file) => file.endsWith(".cpuprofile")).sort()) {
    try {
      profiles.push(JSON.parse(readFileSync(join(folder, name), "utf8")) as CpuProfile);
    } catch {
      broken.push(name);
    }
  }
  return { profiles, broken };
}

/** This function gives the text of the profiles for the log: the table of the functions and each broken file. A sentence tells when no profile has a time. */
export function profileText({ profiles, broken }: ReadProfiles): string {
  const times = ownTimes(profiles);
  return [
    times.length === 0 ? "The profile has no time of a function, so the rung has no profile file." : profileTable(times),
    ...broken.map((name) => `The file ${name} is not a full profile.`),
  ].join("\n\n");
}

/** This function gives the table of the functions as Markdown text. */
export function profileTable(times: readonly OwnTime[]): string {
  return ["| Function | File | Own time |", "| --- | --- | --- |", ...times.map((time) => `| \`${time.name}\` | \`${time.file}\` | ${(time.ms / 1000).toFixed(2)} s |`)].join("\n");
}
