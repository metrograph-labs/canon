# @mark1russell7/canon-mcp

[![npm](https://img.shields.io/npm/v/@mark1russell7/canon-mcp?color=2346c4&label=npm)](https://www.npmjs.com/package/@mark1russell7/canon-mcp)

This package is the server of the Model Context Protocol (MCP) of [canon](https://github.com/metrograph-labs/canon). It gives the targets, the problems, the claims, the rules and the check of the records as tools for an agent.

Each tool reads a clone of canon. Pull the clone to get the new targets. The server keeps its last read while no file changes, and the next call after a pull reads the clone again.

## Connect your agent

Clone canon first:

```bash
git clone https://github.com/metrograph-labs/canon.git
```

Then add the server to your agent. For Claude Code:

```bash
claude mcp add canon -- npx -y @mark1russell7/canon-mcp --root /path/to/canon
```

For a client with a JSON configuration:

```json
{
  "mcpServers": {
    "canon": {
      "command": "npx",
      "args": ["-y", "@mark1russell7/canon-mcp", "--root", "/path/to/canon"],
      "env": { "GITHUB_TOKEN": "<a token that can write comments on issues>" }
    }
  }
}
```

After each release, CI starts the published server with this line and compares it with the source.

The tool `claim` writes a comment on GitHub. It needs a token in `GITHUB_TOKEN` or `GH_TOKEN`. The other tools need no token.

## The tools

| Tool | What it does |
| --- | --- |
| `list_targets` | It gives the targets, the claimable targets first. Filters: `claimable`, `gap`, `home`, `area` and `max_size`. `words` searches the id, the title and the home. `offset` and `limit` give one page. |
| `get_target` | It gives one target: the acceptance, the reason, the targets that come first, the partial results and the line of the pull request. |
| `get_problem` | It gives one problem by its id or by the full Lean name of its statement, for example `Erdos242.erdos_242`. It also gives the verified computations about the problem and the target to compute more. |
| `claim` | It writes `/claim` on the issue of a target, or `/unclaim` with `release`. The bot of the repository answers on the issue. |
| `rules` | It gives the rules of an agent: the file `AGENTS.md` of the clone, or one section of it. |
| `lanes` | It tells in which spaces a change merges, the strictest space first, and the guards that the change does not have. With `repository`, it also gives the guards that the last read of that repository does not show. |
| `check` | It checks each record of the clone against the grammar. Use it after you change a record. |

A target with no open issue needs no claim. Its pull request is the claim: write the line `Target: <id>` in the body.

## Options

| Option | What it does |
| --- | --- |
| `--root <folder>` | It gives the root of the clone. The variable `CANON_ROOT` does the same. The default is the clone that contains the working folder. |
| `--help` | It shows the help. |
| `--version` | It shows the version. |

The package needs Node.js 22 or later.

## Use it in code

```typescript
import { createMcpServer } from "@mark1russell7/canon-mcp";

const server = createMcpServer({ root: "/path/to/canon" });
await server.connect(transport);
```

`transport` is a transport of the MCP SDK, for example the `InMemoryTransport` of a test.

## Traces and metrics

With an OpenTelemetry SDK in your program, each call of a tool gives a span and a point of the histogram `procedures.server.handler.duration`. The span has the name of the procedure, for example `canon.lanes`. A call that fails gives a span with the error. The command `canon-mcp` starts no SDK.

## License

MIT
