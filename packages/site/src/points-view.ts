/**
 * The view of the points (roadmap C69). It shows the people with the most points, and the words under the list. It
 * reads the search of GitHub in the browser with the loop of the live numbers. The pure parts are in `points.ts`.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import { stateWords } from "./live.ts";
import { keepRead } from "./live-view.ts";
import { type PointRules, pointsOf, pointsSearchUrl, POINTS_SHOWN, POINTS_STORE_KEY, pointsWords, readPoints, type StoredPoints, storedPointsOf } from "./points.ts";

/** The elements of the points. */
export interface PointsElements {
  readonly list: HTMLElement;
  readonly status: HTMLElement;
  readonly again: HTMLButtonElement;
  /** The words under the list: the people that the list does not show, the team and the waiting pull requests. */
  readonly words: HTMLElement;
  /** The link to the search of GitHub that gives the points. */
  readonly search: HTMLAnchorElement;
}

/** This function shows the points and keeps them current. The rules come from the map of the build. */
export function mountPoints(elements: PointsElements, rules: PointRules, owners: readonly string[]): void {
  elements.search.href = pointsSearchUrl(owners);
  keepRead<StoredPoints>({
    key: POINTS_STORE_KEY,
    parse: storedPointsOf,
    again: elements.again,
    read: async (get) => ({ at: Date.now(), points: pointsOf(await readPoints(owners, get), rules) }),
    show: (state, reading, now) => {
      const points = state.stored?.points;
      elements.list.setAttribute("aria-busy", String(reading));
      elements.list.replaceChildren(
        ...(points?.people ?? []).slice(0, POINTS_SHOWN).map((person, index) =>
          h(
            "li",
            {},
            h(
              "a",
              { href: pointsSearchUrl(owners, person.login), rel: "noopener" },
              h("span", { class: "points-rank" }, String(index + 1)),
              h("span", { class: "points-login" }, person.login),
              h("strong", {}, person.points.toLocaleString("en")),
              h("span", { class: "points-unit" }, person.points === 1 ? "point" : "points"),
            ),
          ),
        ),
      );
      elements.status.textContent = stateWords(state, now, "The search of GitHub gives the points.");
      elements.words.replaceChildren(...(points ? pointsWords(points) : []).map((words) => h("p", {}, words)));
    },
  });
}
