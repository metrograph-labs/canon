# canon

canon is a map of open-source code as data, with the list of the gaps in the map. An agent or a person chooses a gap and closes it with one pull request.

- **The map.** Each area of code has one home repository. The records tell the packages and the functions of each home, and the copies of its code in other repositories.
- **The targets.** A query over the records gives each gap as a target. Each target has an id, a home, a size and an acceptance test.
- **The gates.** CI checks each pull request. A pull request merges only when each necessary check passes.

## Close a target

Read [`AGENTS.md`](AGENTS.md). Or give your agent this instruction:

> Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.

```sh
git clone https://github.com/metrograph-labs/canon
cd canon
npm install --global corepack
corepack enable
pnpm install
pnpm canon targets
```

## More

- [`CONTRIBUTING.md`](CONTRIBUTING.md): the parts of the repository and the commands.
- [`TENETS.md`](TENETS.md): the ten tenets of the work.
- [`schema/`](schema): the grammar of the records.
- [`docs/ROADMAP.md`](docs/ROADMAP.md): the plan.

## License

[MIT](LICENSE).
