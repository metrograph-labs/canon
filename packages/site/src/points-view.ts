/**
 * The view of the points (roadmap C69). It shows the people with the most points, and the words under the list. The build
 * counts the points from the ledger of the closed targets (roadmap C75). The pure parts are in `points.ts`.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import { type Points, POINTS_SHOWN, pointsSearchUrl, pointsWords } from "./points.ts";

/** The elements of the points. */
export interface PointsElements {
  readonly list: HTMLElement;
  /** The words under the list: the people that the list does not show, the team and the proposers. */
  readonly words: HTMLElement;
  /** The link to the search of GitHub with the pull requests that name a target. */
  readonly search: HTMLAnchorElement;
}

/** This function shows the points. The link of a person gives their pull requests that name a target. */
export function showPoints(elements: PointsElements, points: Points): void {
  elements.search.href = pointsSearchUrl(points.owners);
  elements.list.replaceChildren(
    ...points.people.slice(0, POINTS_SHOWN).map((person, index) =>
      h(
        "li",
        {},
        h(
          "a",
          { href: pointsSearchUrl(points.owners, person.login), rel: "noopener" },
          h("span", { class: "points-rank" }, String(index + 1)),
          h("span", { class: "points-login" }, person.login),
          h("strong", {}, person.points.toLocaleString("en")),
          h("span", { class: "points-unit" }, person.points === 1 ? "point" : "points"),
        ),
      ),
    ),
  );
  elements.words.replaceChildren(...pointsWords(points).map((words) => h("p", {}, words)));
}
