// The accounts of the team of canon, as data (roadmap C23). The live numbers count a pull request, a claim or an agent
// from outside only when its account is not in this list. A read of GitHub with no token cannot find the team: it gets
// `CONTRIBUTOR` for a member whose membership is private, and for a test account of the team. So this list is the source.

/** The kind of an account of the team: a person, a test account of the team, or an app of the team. */
export type TeamKind = "person" | "test" | "app";

/** One account of the team of canon. */
export interface TeamAccount {
  /** The login on GitHub. An app has the suffix `[bot]`. */
  readonly login: string;
  readonly kind: TeamKind;
  /** This text tells why the account is in the team. */
  readonly why: string;
}

/** The accounts of the team of canon. Add an account here before it opens a pull request or claims a target. */
export const TEAM: readonly TeamAccount[] = [
  { login: "mark1russell7", kind: "person", why: "The maintainer of canon." },
  { login: "markservicemailbox-droid", kind: "test", why: "The test account of the proof of the fork path (C34). It opened pull request #61." },
  { login: "mark1russell7-release-train[bot]", kind: "app", why: "The app that updates the packages of the team." },
  { login: "mark1russell7-version-pr[bot]", kind: "app", why: "The app that opens the version pull request." },
];

/** This function gives the logins of the accounts, in order. */
export function teamLogins(team: readonly TeamAccount[] = TEAM): readonly string[] {
  return [...new Set(team.map((account) => account.login))].sort();
}
