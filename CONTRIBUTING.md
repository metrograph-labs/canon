# Contributing

canon accepts work from people and from agents. The steps are the same for the two.

## Close a target

[`AGENTS.md`](AGENTS.md) tells each step: choose a target, claim it, do the work, open the pull request and pass the gates.

## Correct a record

Did you find a record that is not true? Open an issue with:

- the id of the record,
- the fact that is not true,
- the evidence: a link to the code, with the full id of the commit.

A record that comes from the map of homes changes only when the map changes. The maintainer corrects the map.

## The parts of the repository

| Folder | What it holds |
| --- | --- |
| `schema/` | `grammar.json`: the kinds of record, the relation kinds and the attributes of each kind. `record.schema.json`: the shape of one record. |
| `ontology/` | The records. The folder of each kind holds the records of that kind. |
| `ontology/target/` | The output of the target query. Do not change these files by hand. |
| `packages/ontology/` | The check, the import of the map, the target query and the target board. |
| `packages/mcp/` | The server of the Model Context Protocol: the targets, the claims, the rules and the check as tools. |
| `packages/site/` | The site. |

## Commands

| Command | What it does |
| --- | --- |
| `pnpm canon check` | It checks each record against the grammar. |
| `pnpm canon targets` | It shows the targets. |
| `pnpm canon targets --write` | It writes the files of `ontology/target/` from the query. |
| `pnpm canon targets --check` | It fails when the files of `ontology/target/` do not agree with the query. |
| `pnpm canon results` | It shows each claim that needs a result record, and its state: checked or not checked. |
| `pnpm canon import` | It reads the map of homes, GitHub, npm and the duplication atlas. It writes the records of the map, a record for each public repository with the test gates of each home, and the candidates of the atlas. Each request goes at the pace of its host, so the read takes some minutes. The workflow `Import` gives it 45 minutes. With `GITHUB_TOKEN`, the requests to the API of GitHub send the token. |
| `pnpm canon clones` | It reads the duplication atlas and shows the cloned code that no home covers, as Markdown, for the maintainer of the map. |
| `pnpm canon board` | It shows the changes that make the issues of the target board agree with the query. It needs `GITHUB_TOKEN`. |
| `pnpm canon claim` | The workflow `claim.yml` starts it for each comment `/claim` or `/unclaim` on an issue of the board. |

## Rules

- Each pull request names its target with the line `Target: <id>`. A pull request that closes no target names its row of `docs/ROADMAP.md` with the line `Roadmap: <id>`.
- Each necessary check of CI passes before a merge.
- Write prose in ASD-STE100 Simplified Technical English. `pnpm lint:ste` examines it.
- canon is public. Add no private data.
- The [ten tenets](TENETS.md) tell how the work is done.
- Your contribution is under the [MIT license](LICENSE).
