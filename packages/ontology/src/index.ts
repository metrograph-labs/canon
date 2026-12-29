// The ontology of canon: the grammar, the read and the check of the records, the import of the map of homes, the
// scopes of the claims, the target query and the add-on of the ontology engine.
export { type Atlas, type AtlasClass, type AtlasCopy, type AtlasImport, ATLAS_LIMIT, ATLAS_SCHEMA, ATLAS_SOURCE_ID, ATLAS_URL, type AtlasRead, type AtlasRepository, type AtlasRow, readAtlas, recordsFromAtlas } from "./atlas.ts";
export { actionComment, applyBoard, type BoardAction, type BoardInput, type BoardIssue, BOARD_LIMIT, CLAIM_HOURS, claimCommandOf, type ClaimCommand, type ClaimDecision, claimEnd, type ClaimInput, decideClaim, isExpired, type IssueApi, type IssueChange, type IssueText, issueText, planBoard, TARGET_LABEL, targetOfIssue } from "./board.ts";
export { closeRateOf, type CloseRate, type CloseRateOptions, targetSpansOf, type TargetSnapshot, type TargetSpan } from "./close-rate.ts";
export { closeSampleProblems, type CloseSample, type CloseSampleRow, type CloseShare, closesOfRow, SAMPLE_LEAST, shareOfSample } from "./close-sample.ts";
export { type MergeAccounts, mergeCloses, type MergerClass, mergerClassOf } from "./merger.ts";
export { CLOSE_SAMPLE, limitsRead, RATE_MOST, RATE_POOR, RATE_POWER, RATE_WRONG, TRIAL_DESIGN, TRIAL_LIMITS, trialChances, type TrialChances, type TrialDesign, type TrialLimits, type TrialPlan, trialPlanOf, trialPlanOfSample } from "./trial-limits.ts";
export { checkOntology, timesInOrder } from "./check.ts";
export { CLONE_FLOOR, type CloneClass, type CloneGroup, type CloneMember, cloneGroups, cloneReport } from "./clones.ts";
export { CLOSED_KIND, closedByTeam, closedIdOf, closedRecord, type ClosedTarget, closedTargetsOf, type LedgerInput, type MapChange, type MergedPull, newClosedTargets, type PastTarget, readClosed } from "./closed.ts";
export { type CountFacts, countRecord, countTargets, type KindCount, latestCount, nextGoal, sameCounts, SUPPLY_GOALS, type TargetCount, type TargetCounts } from "./count.ts";
export { type CliOptions, findRoot, runCli, USAGE } from "./cli.ts";
export { ENGINE_FOLDER, ENGINE_FORMATS, ENGINE_GENERATE_OPTIONS, ENGINE_KEYWORDS, engineAddOn, EngineGrammarError, type EngineLoad, engineRegistry, loadIntoEngine } from "./engine.ts";
export { conventionsVersion, npmFactOf, npmLatestUrl, readHomeFacts, repositoriesOfPages, repositoryPageUrls, REPOSITORY_PAGES } from "./facts.ts";
export { PICK_SIZES, PICK_TRIES, pickCandidates, pickTarget, type TargetPick } from "./pick.ts";
export { HOSTS_AT_ONCE, type PoliteFetchOptions, politeFetch, type UrlAnswers, type UrlFetch, USER_AGENT } from "./polite.ts";
export { claimTimeOf, type CloseSearch, closesOfItem, githubCloseSearch, githubIssueApi, githubPullSearch, IssueApiError, issueOfItem, mergedPullOf, type PullSearch, withMergers } from "./github.ts";
export { edgesOf, isDerivedTarget, isKindIn, isLive, kindOf, lineageOf, relationOf } from "./grammar.ts";
export { GITHUB_SOURCE_ID, githubRepositoryOf, IMPORT_SOURCE_IDS, type HomeFacts, type HomeImport, MAP_SOURCE_ID, type NpmFact, type PublicRepository, recordsFromHomes } from "./homes.ts";
export { GRAMMAR_FILE, idPart, kindOfId, makeId, npmPackageId, npmPurl, ONTOLOGY_FOLDER, pathOfId, RECORD_SCHEMA_FILE, repositoryId } from "./ids.ts";
export { type OntologyRead, OntologyReadError, ontologyReader, type OntologyStamp, ontologyStamp, readOntology, type ReadOntologyOptions, SETTLE_MS } from "./load.ts";
export { CHECK_GUARDS, guardsOfChange, type LaneChange, type LaneVerdict, laneVerdict, laneVerdicts } from "./lanes.ts";
export { type Name, type NameKind, namesOf } from "./names.ts";
export { findProblem, formalKeyOf, leanKey, problemIdOf, type ProblemRead, type ProblemResult } from "./problems.ts";
export { CLAIM_STATUSES, claimFails, type ClaimState, hasFullScope, problemResultsOf, type ProblemResults, type ResultClaim, resultClaimsOf, scopeOf } from "./results.ts";
export { canonicalScope, inScope, readScope, sameScope, type Scope, SCOPE_MODULUS_LIMIT, scopeText } from "./scope.ts";
export { commonGuards, CORE_SPACE_ID, dependencyVerdict, type DependencyVerdict, type Guard, type GuardGap, guardGapsOf, GUARDS, importPoliciesOf, type ImportPolicy, importPolicyOf, type ImportVet, isAtLeastAsStrict, MERGE_RULES, type MergeRule, missingGuards, type PinnedVersion, type ResultTrust, resultTrustOf, type Space, spaceOf, spaceOfRepositories, type SpaceProblem, spaceProblems, spacesOf, type Vet, vetsOf } from "./spaces.ts";
export { evaluateKind, KIND_DOMAINS, KIND_ID_PATTERN, KIND_PROGRAM_LIMIT, KIND_STEP, type KindProgram, kindProgram, type KindRow, kindSpace, kindTargetId, kindTargetPrefix, type KindValue, NO_SUBJECT_KINDS, textsOf } from "./kinds.ts";
export { KIND_NOTICE_TITLE, type KindNotice, kindNoticeCommand, kindNoticeText, readKindNotice, readKindNotices, TARGET_CHECK } from "./kind-notice.ts";
export { checkSplits, LEAST_PARTS, PART_SIZES, splitsOf, uncoveredChecks, waitLoops } from "./split.ts";
export { buildTargetIndex, type FoundIndex, openTargetIndex, type OpenTargetIndexOptions, readTargetIndex, searchWords, sourceHashOf, TARGET_FACETS, TARGET_INDEX_CHUNK, TARGET_INDEX_FILE, TARGET_INDEX_FORMAT, type TargetFacet, type TargetIndex, targetIndexDrift, type TargetIndexEntry, TargetIndexError, targetIndexFiles, type TargetIndexFiles, type TargetIndexPage, type TargetIndexQuery, type TargetIndexRead, type TargetIndexReader, type TargetIndexStep, targetWords } from "./target-index.ts";
export { cutFactSet, FACT_KIND, FACT_ROW_LIMIT, FACT_SET_KIND, type FactRow, type FactSetInput, factSetProblems, factSetRecord, factSubjectsOf, type FactValue, isFactSubject, nextFactSet, readFactRows } from "./fact-sets.ts";
export { type Acceptance, compareTargets, GAPS, type Gap, type KindFailure, type KindOptions, type KindTargets, kindTargetsOf, NECESSARY_GATES, type NecessaryGate, ONTOLOGY_REPOSITORY, PLACES_SHOWN, SIZES, type Size, type TargetAttrs, type TargetRecord, targetId, targetsOf } from "./targets.ts";
export { BENCH_PACKAGE, checkMatches, fileUrl, filesToRead, GATE_NAMES, type GateRepository, gateRepositoriesOf, gatesOf, isPackagePath, isWorkflowPath, mergeRuleOf, MUTATION_LANE, necessaryChecksOf, type NoRead, PROPERTY_PACKAGES, readTestGates, RIGS_FILE, RULES_PAGE, type Tree, treeOf, treeUrl, rulesUrl, withTestGates } from "./test-gates.ts";
export type { BranchMergeRule, Edge, EdgeRecord, EntityRecord, Envelope, FacetDef, GateFact, GateName, Grammar, JsonSchema, KindDef, KindMode, LoadedRecord, Ontology, Problem, RelationKindDef, TestGates } from "./types.ts";
export {
  decideTrial,
  kindStatesOf,
  LIVE_COUNT_LIMIT,
  mergeCounts,
  planTrial,
  programHashOf,
  readTrial,
  type SampleOutcome,
  type TargetClose,
  type Trial,
  type TrialDecision,
  trialIdOf,
  type TrialInput,
  trialRecord,
  type TrialSample,
  type TrialState,
  type TrialStatus,
  trialStatusOf,
  type TrialTarget,
} from "./trials.ts";
export { workKey } from "./work.ts";
export { applyPlan, isEmptyPlan, planWrite, recordText, type WritePlan } from "./write.ts";
