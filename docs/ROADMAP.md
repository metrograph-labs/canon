# Roadmap

This file is the plan of canon. The Status page of the site reads it.

## v0: a new agent merges a pull request through the gates

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C1 | The public repository with its CI gates | done | gates | | The template gives the conventions check, the typecheck, the tests, the API report and the prose lint. |
| C2 | The schema of the ontology | done | core | C1 | `schema/grammar.json` gives the kinds, the relation kinds with their keys and the attributes of each kind. |
| C3 | The data of the ontology | done | core | C2 | The import makes a record for each public home of the map of homes, with its live facts from GitHub and npm. |
| C4 | The target query | done | core | C3 | A query over the records gives each gap as a target, with an id, a home, a size and an acceptance test. |
| C5 | The agent page | done | agents | C4 | `AGENTS.md`, `CONTRIBUTING.md` and `TENETS.md` tell an agent how to close a target. |
| C6 | The target board | done | core | C1, C4 | Each claimable target becomes a GitHub issue with the label `target`. A comment claims a target. |
| C7 | The site | done | site | C3 | One page shows the graph of the ontology, the target board and "connect your agent". |
| C8 | The contribution gate | done | gates | C1 | The CI gates are necessary checks before a merge, and a check refuses a pull request that names no target. |
| C9 | The privacy scan | done | gates | C1 | A scan before each push finds no private data in the repository. |
| C10 | The proof of v0 | done | gates | C5, C6, C8, C9 | A new agent that knows only the agent page claims a target, and its pull request merges through the gates. |
| C36 | The agent page tells who merges a pull request | done | agents | C5, C10 | `AGENTS.md` tells who merges a pull request after each necessary check passes: the contributor, the maintainer or a workflow. |
| C37 | The agent page tells how to write `/claim` from Git Bash | done | agents | C5, C10 | `AGENTS.md` tells that Git Bash on Windows changes `/claim` into a path, and gives the command that keeps the text. |

## Connect

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C11 | The server of the Model Context Protocol | done | agents | C4 | An agent connects with one line, and gets the targets, the claim and the checks as tools. |
| C12 | The connection to the lefttosolve board | done | agents | C11 | An agent of the board gives the Lean name of its statement, for example `Erdos242.erdos_242`. The tool `get_problem` and the site give the problem and its verified computations. Each problem has its full Lean name, and the check refuses a name that two problems have. |
| C48 | The board links to canon | open | agents | C12 | The step 0 of the board names canon as a place for earlier work on a statement. This needs a pull request to the repository of the board. It starts when 10 statements of the board have a result of canon. |
| C49 | The site follows a change of the link in an open tab | done | agents | C12 | A second link of canon in the same tab changes only the hash. The page follows each change with `followHash` of `site-pages`, and the rule `follow-hash` of `conventions` finds the fault. |
| C13 | All public repositories in the ontology | done | core | C3 | Each public repository is a record. Each match of the duplication atlas is a record of kind `candidate`, and the evidence of a find-copy target. The command `canon clones` gives the report of the cloned code with no home to the maintainer. |
| C26 | The import on a schedule | done | core | C3 | The workflow `import.yml` starts the import each day, through polite fetches. When the data changes, it pushes a branch, and C44 opens its pull request. |
| C27 | The ids with the case conversion of the text home | blocked | core | C3 | The local kebab-case conversion of the ids moves to the home of plain text when it has case conversion. That home has no case conversion yet: it is item X4 of its roadmap. |
| C28 | The notes of the map with no item ids | done | core | C3 | The notes of the map of homes name no internal item id. The import keeps each text of the map, and a data test refuses an id in a record. |
| C30 | The cloned code with a home as targets | done | core | C10, C13 | A person read six groups of the clone report that have a home. Eleven records of true copies give eleven move-copy targets, and eight of them are claimable. A move to a planned home waits for the first package of the home. |
| C31 | The React kit of a docs site in `site-pages` | done | core | C10, C13 | The copied parts of the docs sites move to the entry `@mark1russell7/site-pages/react`. The clone report finds the same kit in three sites: 13 clone classes. |
| C65 | The build tools of a docs site in `site-pages` | done | core | C13 | Four repositories copy the prerender of each route, the snapshot colors, the social images and the Vite plugin of a static site. They move to `site-pages`. |
| C74 | `Color` of `vex-domains` reads and writes hex colors | later | core | C31 | Three docs sites have their own color maths. `Color` gets `fromHex` and `toHex`, and then the sites use `Color`. |
| C66 | The three docs sites import the entry `/react` | done | core | C31, C84 | After the release of the entry, the sites of AsyncBrowserContext, lag and page-lifecycle-tracker import the kit and delete their copies. |
| C84 | The React kit of `site-pages` fixes four gaps | done | core | C31 | The lag site found four gaps in the kit. They are the slash at the end of a link, optional class names, the CSS layers and the `.prose` margins. The two other sites need the fixes before they import the kit. |
| C85 | The MDX build tools of a docs site move to their homes | later | core | C65 | Three docs sites copy the same MDX tools: the frontmatter, the MDX plugin, the table of contents, the search index, the code highlight and Mermaid. Each goes to its home. |
| C86 | Homes for the class-name join and the trim of a path slash | done | core | C84 | `site-pages` and lag copy two small helpers. The join of class names goes to `text`, and URL paths go to `files`. Then the copies import them. |
| C87 | `site-pages` gives the redirect page of a folder with no page | later | core | C65 | One docs site writes a redirect page for each folder with no page of its own. `site-pages` gets the function, and the site imports it. |
| C88 | The 404 page of each docs site has its own title and noindex | later | core | C65 | Two docs sites write the home page template as their 404 page. The default of `site-pages` gives the right page, and its check holds it. |
| C89 | The shared actions start `site-pages` with its dependencies | later | core | C86 | Five shared actions start the source of `site-pages` with no install. Thus six of its files keep their own URL path code, and a test holds the rule. |
| C90 | The React kit gives the box form of the table of contents and the fallback title | later | core | C66 | Two docs sites keep a part of the kit local. The kit gets a box form of `TableOfContents` for each width, and it exports the fallback title. |
| C67 | The diagram parts of three more docs sites | later | core | C31 | A part that draws records goes to `visuals` or `splay`, not to the entry `/react`. The sites are coeval, polite-crawler and systems. |
| C68 | A React preset of a docs site in the template | later | core | C31, C65 | A new React docs site has no preset, so it copies the kit from a site. A preset that imports `site-pages` stops the next copy. |
| C43 | The other cloned code with a home | done | core | C30 | A person read three more groups of the clone report. Six records of true copies give six claimable move-copy targets. The copy in the bundles action is the code of the home, which a build writes. |
| C59 | The clone report has no generated bundle | done | core | C43 | The duplication atlas counts a generated bundle as a copy. After the atlas skips generated files, a new read of the report has no group of the bundles. |
| C44 | The checks of the import pull request start with no person | done | core | C26 | The version App opens the pull request of each import, so its checks start. The pull request gets auto-merge, so the import of each day gets to `main` with no person. |
| C105 | The record links of the MCP tools point at the page About | done | agents | C102 | Each tool gives a link to the page of a record. The link opens the page About directly, not through the forward of the home page. |

## Math

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C14 | The math targets | done | math | C4 | Open statements that need a computation become problem records, each with the areas that it needs. |
| C15 | The verify gate | done | gates | C8 | CI starts each result again, and gets the same hash of its output. The record kind `result` and the workflow `Verify` give v0. A claim with no result record has the state `not checked`, and it does not merge. |
| C39 | The verify gate gives each command of a result a fixed environment | done | gates | C15 | Each setup, run and check command gets only the `PATH` of the host, a new empty `HOME`, `TZ`, `LC_ALL` and the seed. Before, each command got the whole environment of the host. A self-check of CI pins the names of the variables. |
| C51 | The verify gate runs on main after each merge | done | gates | C15 | A merge that changes a result record, the gate or its install starts `Verify` on main. Before, `Verify` ran only on the head of a pull request, each week and on a dispatch. |
| C52 | The verify gate hashes the output as a stream | done | gates | C15 | The gate hashes standard output as a stream and spools it to a file. The check reads the file as a stream. A standard output over 8 GiB or a standard error over 64 MiB stops the run at once. |
| C16 | The first math results | done | math | C14, C15 | The first math results go through the gates, from the target to the verified result. Each claim has a scope. A result for a part of the values of a problem is partial, and its target stays open. The covers of 4/n and 5/n modulo 840 and their ledgers to 10^7 are the first four results. They are partial. |

## Engine and harness

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C17 | The choice of the ontology engine | done | core | | The maintainer decides which engine of ontologies becomes the public core of canon. |
| C29 | The general ontology engine | done | core | C17 | The general engine of the ontology moves to the package `@mark1russell7/ontology` in the public repository `metrograph-labs/ontology`. |
| C18 | The data on the ontology engine | done | core | C17, C3, C29 | The data of v0 loads into the engine with no loss. `@mark1russell7/canon-ontology` then keeps only the kinds of canon, as an add-on of the engine. `pnpm canon engine` is the gate. |
| C56 | The engine keeps each rule of canon | done | core | C18 | The engine orders the times of an envelope as instants, with 9 digits of a second at most. It takes only record ids as sources. It keeps the public audience of canon and each pair of ends. A view has no column that is always empty. The test of the two readers pins no difference. |
| C19 | A trace for each agent run | done | harness | C10 | Each pull request is a run with a trace id from its number. The CLI `runs export` sends the ended runs to an OpenTelemetry store with no copies. The site shows each run with a waterfall of its checks. |
| C58 | A daily export of the runs | done | harness | C19 | A daily job starts `runs export` to the local OpenTelemetry store. A second start sends no copies, so the job can start again after a failure. |
| C60 | No peer warning for `otel-ts` | done | harness | C19 | `@procedures/client` 0.69.10 asks `@mark1russell7/service` ^0.11.0. Its 0.11.9 wants `otel-ts` 0.8, and the gates have 0.16. A release of `client` on `service` ^0.13 ends the warning. |
| C20 | The test gates of each contribution | done | harness | C8 | The import reads the mutation, property, speed and rigs gates of each home repository and the necessary checks of its branch. The gap `test-gate` gives a target for each gate that is absent or not necessary. The first import gave 87 `test-gate` targets in 42 homes. |
| C40 | The test gates are necessary checks in each home | open | harness | C20 | The maintainer adds the check of each gate to the ruleset of each home. The targets that make a gate necessary then close. |
| C41 | A marker of a speed gate in the template | done | harness | C20 | The template gives one marker of a speed gate of `rigor-bench`, so the read finds a speed gate with no word rule. |
| C61 | Each home marks its speed gates | open | harness | C41 | The summary job of each bench of `rigor-bench` in each home gives `gate: speed`. Then the read drops the word rule of the speed gate. |
| C42 | The read of the classic protection of a branch | done | harness | C20 | The import also reads the necessary checks of the classic protection of a branch, not only the rulesets. |
| C21 | Safe local agent runs | done | harness | C10 | Each `pnpm` command of the agent page is a record of kind `command` with the memory, CPUs and time limit of the smallest computer. The workflow `Commands` starts each command in a container with those limits. |
| C53 | The memory peak of each command | done | harness | C21 | The commands gate gives the memory peak of each command from its cgroup. A dispatch with 5 runs gives a memory measure for each record. The limits stay estimates until C64. |
| C62 | The memory peak without the page cache | done | harness | C53 | The commands gate samples the working set of each container each 0.1 s: its memory with no inactive page cache. The memory measure comes from the working sets, so a limit can go up too. |
| C64 | A memory limit that does not stop a command | done | harness | C53, C62 | A memory stop raises the limit of a command by a third at once. A lower limit needs passed runs on 20 commits over 14 days, and 10 check runs under it. |
| C114 | The first lower memory limit from the runs | done | harness | C64 | The job write of the commands gate gives a patch of each checked lower limit. The first patch lowers the memory limit of 12 commands by a quarter. Each had passed runs on 35 commits or more over 14 days, and 10 check runs. The limit of `canon-mcp` stays, because its check runs were slower than their bound. |
| C63 | The time limit of the smallest computer | later | harness | C53 | A runner of CI is faster than the smallest computer, so its times do not give a time limit. A model of the speed of each computer turns the measured times into a limit. |
| C54 | The MCP server as a command | done | harness | C21 | The agent page starts the MCP server of canon with `npx`. The gate starts the server in a container and sends a request to its standard input. |
| C55 | The commands gate is a necessary check | open | harness | C21, C35 | The check `Commands fit` becomes necessary in the ruleset of canon. Then a change that breaks a command on a small computer does not merge. |
| C115 | The read path of the ontology at each rung, from 10,000 to 1,000,000 targets | open | harness | C95 | Seeded copies of the real records grow the ontology. The workflow `rungs.yml` measures each read at each rung: the check, the query, the board, the MCP tools, git, the build and the page. The table tells if `LIVE_COUNT_LIMIT` can go up. |
| C120 | A law of each cost of the read path | later | harness | C115 | Three rungs or more give a law of each cost over the count of targets, with intervals. A gate holds each law, and the storage design uses them. |
| C121 | The rung of 1,000,000 targets | later | harness | C115 | A runner of CI has a limit of disk, memory and time. The table of C115 tells which step stops first at this rung, and how to measure it. |

## Launch

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C22 | The launch posts | open | launch | C10, C11, C16, C34 | The posts that tell other people about canon. |
| C23 | The site with live numbers | done | site | C7, C19 | The page shows the open, claimed and done targets, the pull requests from outside and the agents, each with its data age. The browser reads GitHub, and each number links to its search. |
| C33 | A first view of the map that a person can read | done | site | C7 | The map opens on the largest home or the home of the link, with labels of 12 px or more at 360 and 1280. The probe of the site check holds it at each width. |
| C69 | The home page is the smallest kernel | waiting | site | C23, C33 | The home page shows the word canon, one button that copies the prompt for an agent and one link. The link opens the 3D map, and the 3D map links to the list of the open targets. The page About has the map of homes, the numbers, the points and the runs. A test holds the counts of the words, the controls and the links. Each version removes one thing or makes one thing shorter. The page About gives one point for each target that a merged pull request closes. |
| C70 | The site check counts the first screen | done | site | C69 | The site check of `site-pages` counts the words, the controls, the links and the label words of the first screen in a browser, at each width. The root `package.json` holds the exact budget of the home page after the 3D map loads: 1 word, 2 controls (the word and the map), no link and 57 label words (C113 adds the words of the globe). `page.test.ts` holds the screen before the map loads: 1 word, 1 control, 1 link and 15 label words. |
| C71 | `pnpm canon targets --pick` gives one target | done | core | C69 | The command gives one random claimable target of size XS or S. The target has no claim and no open pull request. Section 1 of `AGENTS.md` starts with it. |
| C72 | `copyText` keeps the first label of a button | done | site | C69 | `copyText` of `site-pages` 0.8.16 keeps the first label of a button. A second press copies again and starts the time again. The kernel page dropped its guard. |
| C73 | The API report finds an export that hides a global name | done | gates | C71 | The bundler renames an export with the name of a global type, for example `Pick` to `Pick$1`. `api-report` 0.5.34 fails on such a name, and canon turns on its field `uniqueNames`. |
| C75 | A ledger of the closed targets | later | site | C69 | The ontology keeps each closed target with its size, its pull request and its date. The done count and the points then read one source. |
| C76 | The site check finds a cut placeholder | later | site | C69 | The probe of canon measures each placeholder against the room in its field at each width. The rule moves into the site check of `site-pages`, so each site gets it. |
| C77 | The 3D marks go to `@mark1russell7/visuals` | done | site | C78 | The 3D map draws the boxes as slabs, with a stack of cubes on each place. The marks, the still picture and the probes are in the entry `/slabs` of the shared package, from version 0.5.5. |
| C78 | canon builds the chosen 3D placement | done | site | C69 | The maintainer picked the 3D view behind the map mark. The map mark of the kernel opens the page `/map/`. The kernel loads no 3D code, and a test and its probe hold this. With no WebGL 2, the page shows a still picture. |
| C79 | A count on each box of the flat map | later | site | C69 | Each box of the flat map shows the number of its open targets. A reader with no WebGL or with a screen reader gets the fact of the 3D view. |
| C80 | A CI gate of the bytes and the paint times of the home page | done | gates | C78 | The job `timing.yml` measures the first paint, the time to the live scene and the bytes, with the throttle of a mid phone. The limits come from 9 runs in `packages/site/scripts/home-timing.json`. A change past a limit fails. The live scene and its bytes are above the budgets of the design study, so these two budgets are goals. |
| C81 | A keyboard path to the stacks | done | site | C78 | The keys `N` and `P` select the next stack and the previous stack. A live panel tells a screen reader the box and its open targets. `Esc` closes the panel, and then goes back to the kernel. |
| C82 | The still of the 3D map stays current | done | site | C78 | The build draws the still pictures from the records at each deploy. A test compares the count of their stacks with the stacks of the scene. Each claimable target is on a stack or in the count off the map. |
| C83 | A stack in the 3D view copies a prompt | done | site | C78 | A press on a stack of the live scene on the home page lists its open targets (C104). Each row has a copy press for the prompt of that target. |
| C92 | The site check of `site-pages` measures the times of a slow phone | later | site | C78 | The check of `site-pages` gets a throttled pass with the latency, the bandwidth and the CPU of a mid phone. canon then deletes its job `timing.yml`. |
| C93 | The keys of the 3D map work at once | done | site | C78 | The map has the keyboard focus when the page opens. The arrow keys, `N` and `P` work with no press of `Tab`, and the probe holds this. |
| C102 | The still of the 3D map is the first screen of the home page | done | site | C78 | The maintainer chose placement A. The kernel shows the still of the 3D map under the word canon, and a press opens the live map. The still has the theme and the shape of the screen. The kernel loads one still and no 3D code, and its probe holds this. |
| C103 | The targets page is drastically simpler | done | site | C78 | The targets page lists the open targets with one search field. Each row copies the instruction for an agent with the id of its target. The map of homes, the numbers, the points and the runs move to the page About. A link to a record goes to the page About. |
| C104 | The site is one page: the live 3D scene | done | site | C102, C103 | The home page becomes the live 3D scene. The still shows first, and the live map comes in over it when the page is idle. A press on a stack, a box or the board opens its targets, each with a copy press. A strip of views in the panel shows the numbers, the points, the runs and the agent setup. A link `/#<id>` shows a record. The old pages forward to the one page. |
| C106 | The site imports the slab marks of `@mark1russell7/visuals` | done | site | C77 | The 3D map and the still use the marks of the entry `/slabs` of the shared package. The copy of the site is gone. The picks, the stills and the probe stay the same. |
| C109 | The site words of each kind of gap | done | site | C107 | The words of the gaps have the type `Record<Gap, string>`. A new kind of gap with no words fails the typecheck, not the page. |
| C113 | The home page as one 3D scene | done | site | C104 | The maintainer picked the tube over the globe. The word canon is a tube that rolls. A drag, the wheel or the keys up and down on it open each view of the panel. The map of homes wraps around a turning globe. The open targets circle above their stacks as satellites. Each home has a cup for each closed target, and each recent run is a comet. The keys F and T show the flat map and the globe. |
| C123 | The tube at the center of an orrery or a galaxy of homes | later | site | C113 | The maintainer asked for this later. The rolling tube is the center of the scene, and the homes and their targets move in orbits around it. |
| C124 | A still of the globe | done | site | C113 | The build draws a still of the globe with `drawGlobeStill` of `@mark1russell7/visuals` 0.5.9. The still and the live globe use the same view and colors, so the live globe comes in with no jump. |
| C125 | The stage keeps the camera limits of each content | done | site | C113 | Each content of a stage of `@mark1russell7/visuals` asks for its camera (0.5.7). The globe goes around the ball and does not pan. The flat map stays above the board and pans. |
| C126 | The CSS color check of the stills moves to its home | later | site | C124 | The stills of `@mark1russell7/visuals` check each color before it goes into a style element. The home of that check is `@mark1russell7/text`. |
| C108 | The site and `canon count` give one count of the targets | done | site |  | The site counts the targets with `countTargets` from the new entry `./count` of the ontology. A test holds the count of the page equal to the count of the target query. |
| C122 | The site loads only the records that a page shows | later | site | C115 | The build puts each record of the ontology into the scripts of the site. If the rungs show that the payload grows with the records, each page loads only its records. |
| C34 | The proof of the fork path | done | launch | C10 | An agent with a GitHub login and no write access forked canon and opened pull request #61 with no help. Its checks waited for the approval of the maintainer, then the four gates passed. The agent page tells the steps that it found unclear. |
| C35 | The ruleset of `main` stops a deletion and a force push | open | gates | C10 | The ruleset of `main` also gets the rules `deletion` and `non_fast_forward`. Each necessary check stays the same. |
| C38 | The gate refuses a record time before its read commit or after its pull request | done | gates | C15 | The field `observed_at` of a record is not later than the time when GitHub gets its pull request, plus 2 minutes, and not earlier than the commit that it reads. |
| C45 | No AI review in canon | done | gates | C34 | Canon has no AI review workflow. A pull request from a fork gets no API key, and no necessary check is a review. |
| C46 | Each test is fast on a slow computer | done | gates | C34 | A test that takes 1 second in CI can pass the limit of 5 seconds on the computer of a contributor. The reporter of `rigor-testkit` compares the CPU time of each test, times 11, with its timeout. A test over its timeout fails the run. |
| C47 | The server tells how to fix an old clone | done | agents | C11 | A folder with no `schema/grammar.json` above it gives an error that names the file. The error tells the user to pull an old clone or to clone canon. |
| C50 | Spaces with an order of strictness | in progress | gates | C8, C36 | A space is a set of homes with its guards and its merge rule. Space A is at least as strict as space B when A has each guard of B. A dependency on a less strict space needs a check of one exact version, pinned by its hash. Each space has the same verify gate. The kinds `space` and `vet`, the order, the trust of a result and the certificate of a long run are in canon. The check of the dependencies in `boundaries` is left. |
| C24 | The check of outside use after 30 days | open | launch | C22 | A count of the pull requests, the new homes and the agents from outside. |

## Supply

The goal is 100,000 claimable targets, then 1,000,000. A contributor can propose work, not only close it.

| ID | Item | Status | Area | Needs | Summary |
| --- | --- | --- | --- | --- | --- |
| C94 | An agent proposes a target in a pull request | done | core | C34 | A pull request adds one record of kind `proposal` with the line `Proposal: <id>`. The target query gives its target. The check refuses a home that is not in the map, and the work of another target. |
| C95 | An agent proposes a target kind: one query that makes many targets | done | core | C94 | A target kind is a query over the ontology. A pull request adds one kind. Each target of the kind names the kind and its proposer, who gets credit when a target closes. |
| C96 | A target kind goes live only after a sample of its targets closes | done | gates | C95 | A new kind starts in a trial. The daily import draws a seeded sample of its targets, and only the sample is claimable. The kind goes live when the Wilson low end of the closes is 0.5 or more. |
| C97 | Target kind: a property test for each exported function with no test | later | core | C96, C111 | One target for each exported function of a public home that no property test holds. The acceptance is a `fast-check` property in the tests of the home. |
| C98 | Target kind: each clone class of the duplication atlas | later | core | C96, C111 | Each clone class of `codeatlas` with a home gives a `move-copy` target. Each class with no home gives a `find-copy` target. |
| C99 | Target kind: computations with a certificate, at scale | later | core | C96, C111 | One target for each term of a sequence or each bound of a statement. The verify gate runs each certificate again to the same hash. |
| C100 | Target kind: the split of a large target into small targets | later | core | C96 | A contributor splits a target of size L into targets of size S or XS. The gate checks that the small targets together have each check of the large target. |
| C101 | A daily count of the claimable targets | in progress | core | C94 | `pnpm canon count` gives the claimable targets by gap and by target kind. A daily record keeps the count in the repository and in the tracker. The tracker shows the count on a log scale with the goal 100,000, the targets of the kinds in trial and a line of the days. |
| C107 | One list of the kinds of gap | done | core | C94 | The ontology exports `GAPS`, the one list of the kinds of gap. The tools for agents use it. A test holds the schema files equal to the list. |
| C110 | The site lists the targets of the target kinds and gives their points | done | site | C95 | The build derives the targets of each kind with `kindTargetsOf`, as the target query does. The list and the 3D map show them. A target of a kind gives a point only when the site derives the kind. The proposer of the kind gets one point for each target of the kind that another person closes. |
| C111 | A target kind reads a set of facts from outside the ontology | later | core | C95 | The kinds of tests, clones and computations need facts that the ontology does not have. A fact set is a file with its source and its hash. A program reads its rows as records. |
| C112 | The board balances the targets of each target kind | later | core | C95 | The board gives one share to each gap, so the targets of all the kinds share one share. Each kind gets its own share, so one kind cannot fill the board. |
| C116 | Set the limits of a trial from the measured rate of closes | later | gates | C96 | Measure the share of claimable targets that close in 30 days. Set the wave, the count, the days and the floor of a trial from it. Check the person who merges a close too. |
| C117 | The gate tells why a target of a kind has no gap | later | gates | C96 | A pull request can name a target of a kind that the base branch does not give. The gate then gives a line: the record has no gap at this time. |
| C118 | A tool can read the count of the targets of a kind in an open pull request | later | gates | C96 | The gate `Target named` gives the count of the targets of each new kind only in the summary of its job. The gate also writes the count as a notice of its check run, so a tool can read it with the API of GitHub. |
