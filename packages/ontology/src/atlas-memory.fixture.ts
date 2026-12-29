// The memory gate of the read of the atlas. A test starts this program with a stated heap and an atlas near the size limit.
import { ATLAS_LIMIT, ATLAS_SCHEMA, readAtlas } from "./atlas.ts";
import { cloneFacts } from "./fact-sources.ts";
import type { EntityRecord } from "./types.ts";

const extra = Number(process.argv[2] ?? 0);

/** This function gives the JSON of one class. Its two copies are in two files of one repository. */
function classText(index: number): string {
  const member = (folder: string): string => `{"repo":"app","owner":"acme","file":"packages/${folder}${String(index)}/src/module.ts","line":${String(index + 1)},"name":"fn${String(index)}","test":false,"exported":true}`;
  return `{"id":"${String(index)}","kind":"exact","nodes":300,"homes":[],"members":[${member("a")},${member("b")}]}`;
}

const head = `{"schema":"${ATLAS_SCHEMA}","repos":[{"repo":"app","owner":"acme","commit":"${"a".repeat(40)}"}],"homed":[],"classes":[`;
const parts: string[] = [];
let size = head.length + 2;
for (let next = classText(0); size + next.length + 1 <= ATLAS_LIMIT; next = classText(parts.length)) {
  parts.push(next);
  size += next.length + 1;
}
const classes = parts.length;
const text = Buffer.from(`${head}${parts.join(",")}]}${" ".repeat(ATLAS_LIMIT - size + 1 + extra)}`).toString("latin1");
parts.length = 0;
const read = readAtlas({ text } as Parameters<typeof readAtlas>[0]);
const records: readonly EntityRecord[] = [{ id: "repository.acme.app", kind: "repository", attrs: { owner: "acme", name: "app", url: "https://github.com/acme/app", exists: true } }];
// The join of the rows has its own test. Here a part of the classes shows that the read is usable.
const rows = "atlas" in read ? cloneFacts({ ...read.atlas, classes: read.atlas.classes.slice(0, 20) }, records).length : 0;
process.stdout.write(JSON.stringify({ characters: text.length, classes, read: "atlas" in read ? read.atlas.classes.length : read.error, rows }));
