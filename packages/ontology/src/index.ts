// The ontology of canon: the grammar, the read and the check of the records, the import of the map of homes and the
// target query.
export { actionComment, applyBoard, type BoardAction, type BoardInput, type BoardIssue, BOARD_LIMIT, CLAIM_HOURS, claimCommandOf, type ClaimCommand, type ClaimDecision, claimEnd, type ClaimInput, decideClaim, isExpired, type IssueApi, type IssueChange, type IssueText, issueText, planBoard, TARGET_LABEL, targetOfIssue } from "./board.ts";
export { checkOntology } from "./check.ts";
export { type CliOptions, findRoot, runCli, USAGE } from "./cli.ts";
export { conventionsVersion, npmFactOf, npmLatestUrl, readHomeFacts, repositoriesOfPages, repositoryPageUrls, REPOSITORY_PAGES } from "./facts.ts";
export { claimTimeOf, githubIssueApi, IssueApiError, issueOfItem } from "./github.ts";
export { edgesOf, isKindIn, isLive, kindOf, lineageOf, relationOf } from "./grammar.ts";
export { githubRepositoryOf, publicText, type HomeFacts, type HomeImport, MAP_SOURCE_ID, type NpmFact, type PublicRepository, recordsFromHomes } from "./homes.ts";
export { GRAMMAR_FILE, idPart, kindOfId, makeId, npmPackageId, npmPurl, ONTOLOGY_FOLDER, pathOfId, RECORD_SCHEMA_FILE, repositoryId } from "./ids.ts";
export { OntologyReadError, readOntology } from "./load.ts";
export { CLAIM_STATUSES, type ClaimState, type ResultClaim, resultClaimsOf } from "./results.ts";
export { type Acceptance, compareTargets, type Gap, ONTOLOGY_REPOSITORY, SIZES, type Size, type TargetAttrs, type TargetRecord, targetId, targetsOf } from "./targets.ts";
export type { Edge, EdgeRecord, EntityRecord, Envelope, FacetDef, Grammar, JsonSchema, KindDef, KindMode, LoadedRecord, Ontology, Problem, RelationKindDef } from "./types.ts";
export { applyPlan, isEmptyPlan, planWrite, recordText, type WritePlan } from "./write.ts";
