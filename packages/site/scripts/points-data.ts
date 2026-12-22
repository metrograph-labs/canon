/**
 * The points of the site at the build (roadmap C69, C75). The ledger of the closed targets gives them: the build reads
 * nothing from GitHub. This module reads the root entry of the ontology, which uses Node.js. Thus it is in the folder
 * `scripts/`, not in the source of the page. Only the build and the tests import it.
 */
import { closedByTeam, type ClosedTarget } from "@mark1russell7/canon-ontology";
import { teamLogins } from "@mark1russell7/canon-ontology/live";
import type { PersonPoints, PointKind, Points } from "../src/points.ts";

/**
 * This function gives the closed targets that count. A target of a target kind counts only while the site derives the
 * kind, so a refused kind gives no points.
 */
export function countedTargets(closed: readonly ClosedTarget[], kinds: readonly PointKind[]): readonly ClosedTarget[] {
  return closed.filter((one) => one.targetKind === undefined || kinds.some((kind) => one.target.startsWith(kind.prefix)));
}

/**
 * This function gives the points of the closed targets. The person who closed a target gets one point. A target that
 * the team closed counts for the team, and gives no point.
 *
 * When another person closes a target of a target kind, the proposer of the kind also gets one point (roadmap C110). A
 * proposer of the team gets no point.
 */
export function pointsOf(closed: readonly ClosedTarget[], kinds: readonly PointKind[], owners: readonly string[] = [], team: readonly string[] = teamLogins()): Points {
  const counted = countedTargets(closed, kinds);
  // GitHub logins ignore case, so the counts go by the login in lower case. A person keeps the first form of the login.
  const counts = new Map<string, PersonPoints>();
  const add = (login: string): void => {
    const old = counts.get(login.toLowerCase());
    counts.set(login.toLowerCase(), { login: old?.login ?? login, points: (old?.points ?? 0) + 1 });
  };
  let teamCount = 0;
  let proposed = 0;
  for (const one of counted) {
    if (closedByTeam(one, team)) teamCount += 1;
    else add(one.author);
    const proposer = kinds.find((kind) => one.target.startsWith(kind.prefix))?.proposer;
    if (proposer === undefined || proposer.toLowerCase() === one.author.toLowerCase() || team.some((login) => login.toLowerCase() === proposer.toLowerCase())) continue;
    proposed += 1;
    add(proposer);
  }
  const people = [...counts.values()].sort((a, b) => b.points - a.points || (a.login < b.login ? -1 : a.login > b.login ? 1 : 0));
  return { people, closed: counted.length, team: teamCount, proposed, owners };
}
