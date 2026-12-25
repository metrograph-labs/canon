// The JSON of a large list, written in groups, so no text grows with the count of all items.
import type { Printer } from "@mark1russell7/text/print";

/** The count of the items in one write. */
export const JSON_GROUP = 500;

/**
 * This function writes the JSON of a list in groups. The bytes are the bytes of `printer.json(list)`. One text of all
 * targets is not possible for a large ontology: V8 refuses a text of 2^29 characters.
 */
export function writeJsonList(printer: Pick<Printer, "json" | "line">, list: readonly unknown[], group: number = JSON_GROUP): void {
  if (list.length === 0) {
    printer.json(list);
    return;
  }
  printer.line("[");
  for (let start = 0; start < list.length; start += group) {
    const end = start + group;
    // The text of the group has the two lines of its brackets. The list has these lines one time.
    const items = JSON.stringify(list.slice(start, end), null, 2).slice(2, -2);
    printer.line(end < list.length ? `${items},` : items);
  }
  printer.line("]");
}
