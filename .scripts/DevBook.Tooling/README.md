# DevBook improvement action

A bounded GitHub Actions queue for DevBook notes and Qard interview cards. Every six hours, an opportunity selects one top-level topic, asks Claude Sonnet 5.5 to refine complete notes individually, independently reviews each note and its changes, and accumulates up to five accepted changed notes into one ready-for-review source-only PR with a verified genuine Quartz export artifact. The owner reviews and merges manually; the action never merges or enables auto-merge.

[Workflow](../../.github/workflows/devbook-improvement.yml) · [Configuration](../../.github/devbook-improvement.json) · [Authoring contract](../../AGENTS.md) · [Local publishing](../../Web/README.md)

This README owns setup, operation, quotas and recovery. Production credentials, first real PR publication and schedule activation remain separately confirmed actions. Until activated, scheduled opportunities run the credential-free demo. Passing tests does not activate production.

## Tooling and local checks

Open [DevBook.Tooling.slnx](../DevBook.Tooling.slnx) for the executable and adjacent xUnit/FluentAssertions test project. `Improvement/` owns the queue, JSON model contracts, state and GitHub orchestration; `Vault/` owns validation, Qard migration, dates, rollups and Roadmap; `Export/` owns desktop Syncer rendering, full artifact manifests and exact-source completion. `Program.cs` dispatches `improvement`, `export` and `site`. PascalCase file-based entry points under `Scripts/` share that implementation and are excluded from project compilation because each has its own entry point. The RAG application keeps its own solution; the unrelated changelog generator remains Python.

Install .NET SDK **10.0.100** and enter `.scripts` so `global.json` selects it:

```sh
cd .scripts
test "$(dotnet --version)" = 10.0.100
dotnet build DevBook.Tooling.slnx --configuration Release
dotnet test DevBook.Tooling.slnx --configuration Release
dotnet run --no-cache --file DevBook.Tooling/Scripts/ValidateVault.cs -- --all --repo-root ..
dotnet run --project DevBook.Tooling -- improvement --repo-root .. --demo --output-dir /tmp/devbook-demo
dotnet run --project DevBook.Tooling -- improvement --repo-root .. --dry-run --output-dir /tmp/devbook-selection
```

Add `--collect:"XPlat Code Coverage" --results-directory /tmp/devbook-coverage/tooling` to `dotnet test` for line coverage. `node .scripts/coverage-summary.mjs /tmp/devbook-coverage` totals every report in that folder, the same table CI writes to each validation run's summary.

Project commands use incremental builds. File-based scripts use `--no-cache` to pick up current tooling changes. Tests keep JSON fixtures and visible Arrange/Act/Assert groups for queue, identity, model, state, feedback, quota, publication and export contracts. Full-vault validation and genuine export are separate checks. [CI/CD](../../.github/workflows/vault-validation.yml) owns the full software suites, including tooling, note hooks, Learn/changelog/site tests and every `Web/custom` test after locked Quartz plugin installation, and reports their line coverage. Its relevant public PR demo and native fixture jobs exercise integration boundaries. Improvement keeps scheduled/manual demo and fixture modes; its candidate `validator_commands` retain full-vault validation because authored source changes after earlier CI.

The demo writes `result.json`, `proposed.patch`, `pr-summary.md` and `question-changes.json` through fake model/GitHub/rendering boundaries. It makes no live model request or PR. A local genuine desktop fixture uses the native exporter:

```sh
dotnet run --project DevBook.Tooling -- export fixture --repo-root .. \
  --app-bundle /Applications/Obsidian.app --output /tmp/devbook-export-fixture
```

Pass `--app-bundle` to use a different Obsidian install. The hosted credential-free `fixture` job in CI/CD installs the latest Obsidian release, verifies its published digest and signing team, and checks startup, Datacore rendering, Qard/layout markers, unchanged source/media and receipt bindings. Local success does not prove hosted GUI startup or live model judgment.

## Selection and review

1. Reconcile state, topic PRs and verified-owner feedback. Complete scoped feedback goes first.
2. Prioritize eligible whole notes containing active **Needs fixing** Qard cards, then other eligible notes. A topic is the first folder below `Vault/Home`, such as `Programming` or `Network`, including all its descendants. Generated and dashboard pages are excluded by default. The queue selects both topic and notes; scheduled and manually triggered runs use the same selection policy, with no note/focus override.
3. Give each author/reviewer pair exactly one complete owning note, current rules and relevant repair IDs. It refines each whole note for learning: wording, factual accuracy, proofreading, terminology, explanation order, readability, repetition, applicable structure and existing Qard content. Strong passages stay intact. Several small edits can form one coherent improvement. A flag is context, not proof that an edit is needed.
4. Prepare changed source dates against the current topic parent **before** independent review. The separate read-only reviewer judges the combined before/after learning benefit and each edit's contribution, checking complete current notes, sources, identity and rejection history. A useful overall revision cannot excuse an incorrect, harmful or gratuitous edit. Arbitrary rephrasing, cosmetic churn, unsupported defects, redundancy and unnecessary expansion fail review.
5. Continue within the selected topic after keeps or held notes, until five distinct changed notes are independently accepted, eligible notes are exhausted, or the shared 20-call/30-minute content budget, quota or a genuine error stops collection. Multiple edits in one note count once; keeps and held notes count zero. Validate metadata, whole-note hashes and the cumulative authored diff; publish one partial or full PR at the end, or none if no changes were accepted. Separate render/publication jobs add verified output, check the exact final head and mark the PR ready for review in the same workflow run.

Both model calls use one captured, required rule bundle: `AGENTS.md`, the [Claude writer](../../.claude/agents/note-writer.md) and [reviewer](../../.claude/agents/note-reviewer.md) contracts, Markdown guidance, templates and the [note](../../.rulesync/skill-feedback/note-polish.json) and [Qard](../../.rulesync/skill-feedback/qard-polish.json) writing-preference stores. The [rulesync writer](../../.rulesync/subagents/note-writer.md) and [reviewer](../../.rulesync/subagents/note-reviewer.md) are the source of truth: `rulesync generate` writes both the Claude files the pipeline reads and the Codex `.codex/agents/*.toml` files, and CI fails when they drift. The stores are read in place and updated only through the `note-polish` and `qard-polish` skills; the contracts tell each role how to apply them, so interactive polish and scheduled runs follow the same preferences. A store change alters the rules hash like any other contract change: earlier keeps become eligible for re-review and saved proposals built on the old rules are held. Those texts become trusted content instructions; notes, feedback and sources remain untrusted data. The pipeline uses the contracts in separate restricted Claude calls rather than launching their file-tool agent definitions. Its JSON output protocol and fixed web-only permissions govern each call. Every selected complete note is an assigned audit target, including keeps with an empty focus.

Refinement takes priority over expansion. Add an explanation, example, section or card only to repair a concrete error or essential learning gap that the existing material does not address adequately. Missing optional sections are not defects. The author describes the note-level benefit and each edit's contribution without inventing a major problem for every small correction. Length and edit count are not quality targets; preserve mechanisms, conditions and exceptions.

The pipeline prompts additionally enforce the requested direct technical questions with a finite expected answer. Scenario, hypothetical and role-play prompts, and vague general-advice or release-readiness questions, fail review. Essential meanings must follow from the question itself; correct paraphrases remain valid.

Needs fixing is read from the checked-out repository's Qard data snapshot and matched to card IDs in current note content. A local flag reaches scheduled Actions only after its Qard data update reaches the base branch; the action has no access to running Obsidian state. Only matched repair IDs reach the model. Missing data means no flags; malformed data blocks model work with a diagnostic. Orphan flags do not invent note mappings. Maintenance never writes plugin state, flags, schedules, history, settings or saved sessions; session membership does not exclude a card from content improvement.

A successful changed or independently reviewed unchanged outcome records the repair input with the note version. An unchanged flag already covered by that outcome does not repeatedly select the note. Source, rules, model/protocol, repair-input changes or owner feedback can require another review; flags never override holds, rejections, open-topic exclusion or source limits. A false→true flag transition entirely between runs cannot be detected when the observed repair IDs and note remain unchanged.

A keep still requires independent complete-note `CLEAN` evidence: exact current-text quotes, 1-based lines and meaningful reasons. The code binds an exact quotation to its unique source line when the model miscounts; missing or ambiguous quotations remain invalid. Raw reviews and line-binding provenance stay with the control-state or publication receipts; no verdict, quotation, source claim or quality check is rewritten. Concrete High/Medium reviewer findings get one bounded author repair followed by fresh independent review, including after a mistaken keep. The author receives the original notes plus the previous proposal/review as diagnostic data and must verify the finding; it can still justify an unchanged note. The counter is persisted before the repair author call and keyed by source, rules, repair flags and feedback revisions, so changed reviewer wording or a model switch cannot reset it. `max_review_repairs_per_batch=0` disables repairs; `1` is the maximum. A normal note uses two model calls and a repaired note at most four, within the shared 20-call/30-minute workload budget. The existing `max_review_repairs_per_batch` name refers to this one-note unit. A new author or repair requires capacity for its independent review; a saved proposal needs only its remaining review call. Reservations and elapsed content time persist across an interrupted logical run. Quota resumption preserves which author/reviewer phase remains.

Compatible older held reviews with concrete findings or uniquely bindable evidence can automatically enter that repair queue ahead of new notes, after owner feedback. Their original policy/evidence remains archived; a fresh author and reviewer use current policy. Source/flag/feedback changes, open/conflicting topic PRs and quota cooldowns still guard selection. Failed or exhausted repairs stay held without another automatic attempt for the same guarded inputs. Each later hold preserves the previous batch; successful keeps/publications complete only holds for that exact source batch, leaving other batches in the topic intact. Reviewer quota exhaustion preserves proposals without another author call. Pure keeps change neither dates nor source. Legacy batch keeps, including author-only keeps, receive one focused independent check. The original `keep_review` is archived by fingerprint before replacement; only explicitly focused completed evidence can skip the next unchanged run. Existing Qard IDs survive only for the same learning target; new targets, replacements and split children stay ID-less. Reverse-linked target transformations pause for manual treatment.

Ordinary opportunities are incremental, so different runs can inspect different notes and produce different findings. Compatible interrupted proposals resume from saved evidence; reviewed unchanged notes wait for a reason to be revisited. A separate consistency comparison must freeze the complete notes, source evidence, rules, model/protocol, focus, feedback and rejection history, then compare underlying findings rather than exact wording. This queue does not make three calls per note, and the Sonnet default does not guarantee identical findings. Tests and the credential-free demo verify orchestration and prompt delivery; live editorial quality remains a separate check.

## Topic PRs and feedback

Each topic generation has one stable branch and machine-marked PR delivered ready for review. Ordinary work skips every topic with an open managed PR, including drafts below capacity; later opportunities never append unrelated notes. There is no global count limit on open topic PRs. Verified-owner scoped corrections remain allowed; their generated output stays in artifacts. Merge starts a new generation; closure without merge suppresses those proposals independently of hashes.

Existing nested-topic PRs retain their markers and history. While one remains open, its containing top-level topic pauses to prevent an overlapping PR. Closing or merging it releases that pause on the next reconciliation. Incompatible saved proposals are held with their original evidence; historical outcomes and rejected edits remain intact. Nearby-card context is limited independently to four other notes from the selected note's immediate folder; the selected note is always supplied in full.

The managed body covers the cumulative diff against `main` in four sections: **Note improvements**, **Questions and answers**, **Significant question changes**, and **User feedback**. Explanations connect the original issue, correction and benefit, with useful sources and before/after question wording. Historical records use saved reasons without inventing benefits. A concise coverage line reports actual reviewed and changed counts, reserved calls, elapsed content time and stop reason; a partial PR does not imply a complete topic audit. Only the machine-marked section is replaced; owner text and existing generated descriptions outside it survive.

Comments, inline comments and submitted reviews count only when the configured numeric owner ID and login agree. Edited feedback receives a new revision fingerprint. Explicit reject/reconsider decisions must cite verified feedback and pass an independent check quoting the actual request; silence, approval and general feedback imply neither. Rejecting a published proposal restores its original block/identity only while the exact saved replacement remains present, after the same review and guarded publication. Rejection history updates after successful publication or a reviewed decision needing no content change. Closing an unmerged PR suppresses all its proposals. The complete verified-owner revision, original path set and guarded PR head remain authoritative while each path receives its own independent review. Partial scopes retain per-path evidence across bounded runs without publishing or acknowledging the whole request. Mixed changes publish only after every scoped path passes, and terminal processing waits for verified publication/export. A complete all-keep scope can finish atomically after fresh revision/head/source checks and any required existing export is current, then acknowledge without a publication operation or empty commit. Requests adding paths beyond the five-note cap enter `feedback_needs_scope`; legacy larger PRs may receive explicit fixes limited to their existing paths. The action never resolves discussions for the owner.

### Fast feedback

After these workflows reach `main` and production access is separately activated, submitting an allowlisted owner's review queues feedback work without waiting for the six-hour schedule. In **Files changed**, finish the pending review with **Submit review**, choose **Comment** or **Request changes**, and submit. Pending reviews remain private and are not processed. One submitted review consolidates its published comments; there is no model invocation for each inline comment.

Submitting a review is the normal feedback path; no command is needed. For ordinary comments or an explicit retry, the fallback is to post exactly `/devbook fix` as a PR conversation comment. Outer whitespace is allowed; quoted commands and extra text are not commands. Only the configured owner's numeric ID and login can request work, and the worker rechecks the current comment after queuing. The command is excluded from author feedback. Other published comments remain available for the next command or ordinary opportunity.

Both triggers process the latest published feedback on that existing managed PR only. They cannot select fresh notes, open another PR or publish unrelated saved work. Incompatible unfinished work causes a preserved, visible pause; inactive held proposals remain untouched. No pending feedback is a successful no-op. Fixes retain independent review, guarded updates, native export and final-head checks, followed by the existing result comment with commit references.

The review signal has no checkout, secrets or write permission. A `workflow_run` receiver on trusted `main` authenticates the signal's workflow identity, original and rerun actors, repository and unique PR association through GitHub's API. The command receiver likewise runs on `main`; it treats comment text as data. Admission repeats before protected worker state/model initialization. Missing or ambiguous source associations fail closed. Default-branch delivery and protected access require a separately authorized hosted test; local fixtures do not prove them.

Requests enter the same non-canceling queue as ordinary maintenance and publication. GitHub retains at most 100 pending runs with `queue: max`; unrelated comment wakeups may briefly occupy that queue before being ignored. Queue overflow, a saved quota cooldown, incomplete publication, or the 30-minute/20-call bound can delay work. Published feedback and processed revisions persist: use a later ordinary opportunity or another `/devbook fix` after the cause clears. No automatic retry chain or short quota polling is added. Starting promptly does not guarantee immediate completion; runner availability, review, export and checks still take time.

## Defaults and manual inputs

| Setting | Default |
| --- | ---: |
| Notes per author/reviewer pair | 1 complete note |
| Accepted changed notes / authored changed lines per PR | 5 / 1,200 |
| Open managed PRs | One per topic; no global cap |
| Author or reviewer call | 900 seconds, 20 turns |
| Review repairs per note / model calls per workload | 1 / at most 20 |
| Content maintenance / job budget | 30 / 40 minutes |
| Nearby question-note context | 4 notes |
| Export checks / polling | 600 seconds / 10 seconds |
| Simultaneous model calls | 1 |
| Schedule | `23 */6 * * *` UTC |

The 1,200-line ceiling counts source-note additions plus deletions; artifact-only generated output consumes neither source-note slots nor authored lines and never enters the PR diff. These are safety ceilings, not edit targets. A note that fits alone but exceeds remaining cumulative capacity is deferred for this run; smaller eligible notes may continue.

A proposal with more distinct source URLs than `max_sources_per_run` (default **12**) is quarantined before source fetching or independent review. If it fits alone but exceeds the opportunity's remaining cumulative source budget, ordinary work saves the proposal for a later opportunity and continues with smaller eligible notes. Feedback instead retains its pending proposal and per-path scope progress, then waits for a fresh opportunity to resume without another author call; it neither publishes nor acknowledges a partially completed scope.

The exact default model is `claude-sonnet-5-5`; Claude Code is pinned to `2.1.285` and enforces its compatible minimum. Schedules honor repository variable `DEVBOOK_IMPROVEMENT_MODEL`; manual runs expose `model`, and local CLI runs without `--model` use configuration. Overrides must be deliberate exact identifiers. Missing, mixed or mismatched `modelUsage` fails closed, with no fallback. Background/helper routing uses the same requested model. Model/protocol changes invalidate cached evaluation evidence without relabeling historical records.

| Manual input | Behavior |
| --- | --- |
| `mode=demo` | Credential-free fake-transport flow through the real engine |
| `mode=dry-run`, `with_model=false` | Current selection; no model or writes |
| `mode=dry-run`, `with_model=true` | Protected proposal; control-state/lease writes only |
| `mode=apply` | Protected PR update, collection of the PR's CI export, publication and ready-for-review delivery |
| `model` | Exact model identifier, with no fallback |

Manual triggers start an ordinary queue opportunity; they cannot select a note or supply an editorial focus. Legacy targeting configuration is rejected. Existing publication recovery retains priority. Improvement has no PR trigger; relevant credential-free public PR coverage runs in CI/CD. Protected Improvement jobs require the `main` workflow and activation gates.

## Public research and subscription quota

Author and reviewer have only built-in **WebSearch** and **WebFetch** for public primary documentation and papers. There is no domain whitelist. Prompts prohibit sending private note text, paths, owner feedback or unpublished identifiers in searches. External pages, notes and comments remain untrusted data. The model has no shell, local file tools, MCP servers or Git credentials. No extra research-service key or separately billed provider fallback is configured.

Deterministic retrieval independently checks evidence URLs: HTTPS on port 443, no embedded credentials, public addresses only, DNS checks at validation and connection, and checks on every redirect (at most five). Proxy use is disabled. Retrieval has a 15-second deadline and accepts Markdown, plain text or HTML; PDF extraction is unavailable. Prefer versioned full-text HTML for papers. The repository configures `max_source_bytes` at 2,000,000 (allowed range 1–2,000,000; programmatic fallback 250,000). Full HTML sources become readable body text before review, retaining their technical content while removing page chrome, scripts and styles. Source-count and 10 MiB model-input limits still apply.

Live calls require `CLAUDE_CODE_OAUTH_TOKEN` from the supported subscription `claude setup-token` flow. The child process clears API-key, alternate-provider and unrelated host variables. OAuth alone cannot prevent enabled account usage credits, so credits must remain disabled and be confirmed during activation.

Only a nonzero CLI exit or error envelope can establish quota exhaustion; note text cannot. Reported resets are persisted. With no reset timestamp, `reset_at` remains null and a conservative 24-hour recheck is stored separately. Weekly exhaustion pauses all new author/reviewer work, including feedback fixes. Cooldown skips succeed quietly and notify at most once per episode; genuine provider failures remain visible. Already-produced export/check finalization can finish without a model call. No precise remaining-quota telemetry is claimed, and the workflow does not attempt to exhaust subscription quota or infer inactivity on other devices.

Optional `model_diagnostics` report safe timing, turn, token/search and permission-denial counts when the pinned CLI provides them. They omit prompts, note text, URLs, queries, raw envelopes and denied tool inputs. They do not measure remaining subscription quota.

## Protected activation

These are setup instructions, not authorization to provision credentials, publish a first real PR or enable scheduling. Keep production and scheduling disabled until each corresponding check succeeds. The protected environment permits only `main`; credential-free branch/PR fixtures need no temporary secret grants.

1. Manually merge the reviewed tooling and current Qard authoring/reader contracts to `main`. Scheduling and protected maintenance use that branch. Keep unrelated local work out of publication.
2. Create protected environment `Self-Improving`, restricted to `main`. Credentials belong there; control variables below belong in **repository Actions variables**, because job selection precedes environment-variable availability. The maintenance and publication jobs use `deployment: false`: this environment scopes credentials and does not represent a site deployment. Per-run required reviewers are unnecessary only after explicit unattended activation is authorized.
3. Install the pinned CLI and create the subscription token locally. Use hidden prompts to store it; never put tokens in chat, shell history or committed configuration:

   ```sh
   npm install --global @anthropic-ai/claude-code@2.1.285
   claude setup-token
   gh secret set CLAUDE_CODE_OAUTH_TOKEN --env Self-Improving --repo grafanaKibana/devbook.zip
   ```

4. Create a dedicated fine-grained automation token restricted to `grafanaKibana/devbook.zip`: **Contents**, **Pull requests**, **Issues**, **Actions** read/write; **Checks**, **Commit statuses**, **Metadata** read. Store it with `gh secret set DEVBOOK_GITHUB_TOKEN --env Self-Improving --repo grafanaKibana/devbook.zip` and its hidden prompt. The default `GITHUB_TOKEN` does not reliably trigger required downstream workflows from its pushes. GitHub App per-run token minting is not implemented; static installation tokens expire too soon to substitute safely.
5. Confirm Claude account usage credits are off. Set the corresponding confirmation only after inspecting that setting. Run credential-free `demo` and selection `dry-run` on the exact revision and confirm CI/CD's `fixture` job passed for it; inspect artifacts, unchanged source/media, genuine rendering and receipt bindings.
6. After confirming subscription-token creation, set `DEVBOOK_IMPROVEMENT_SUBSCRIPTION_ONLY_CONFIRMED=true` and `DEVBOOK_IMPROVEMENT_ACTIVATED=true` for authorized protected manual tests, keeping scheduling false. Verify harmless public WebSearch/WebFetch use with no permission denials and exclusive requested `modelUsage`; verify the GitHub token can maintain the state branch and dispatch `vault-validation.yml` without inputs. That stable API defaults to validation only; callers need no deployment mode. Gate values permit tests; they do not prove access works.
7. Run protected `dry-run` with `with_model=true`. It reads GitHub and writes control state/lease, but makes no note, topic-branch or PR changes. Inspect the patch, question-change report, per-edit benefit checks, independent current-text review and validation.
8. With scheduling still false, run the separately authorized first manual `apply`. Inspect the small PR and wait for automatic export, exact-head `pr-title`/`ci`/`major-approval` validation and automatic ready-for-review delivery. Verify secret-free rendering, expected-head publication and stale-artifact rejection. Missing, failed or pending checks never authorize merge.
9. Only after the first managed PR proves required checks, set `DEVBOOK_IMPROVEMENT_PR_WORKFLOWS_CONFIRMED=true`. Separately authorize `DEVBOOK_IMPROVEMENT_SCHEDULE_ENABLED=true`. Review any existing model override before publication so the intended exact model is used.

| Repository Actions variable | Safe initial value | Purpose |
| --- | --- | --- |
| `DEVBOOK_IMPROVEMENT_ACTIVATED` | `false` | Permit live model/apply jobs |
| `DEVBOOK_IMPROVEMENT_SCHEDULE_ENABLED` | `false` | Permit unattended opportunities |
| `DEVBOOK_IMPROVEMENT_SUBSCRIPTION_ONLY_CONFIRMED` | `false` | Subscription-token creation verified |
| `DEVBOOK_IMPROVEMENT_USAGE_CREDITS_DISABLED_CONFIRMED` | `false` | Account overage checked off |
| `DEVBOOK_IMPROVEMENT_PR_WORKFLOWS_CONFIRMED` | `false` | First PR exact-head checks verified |
| `DEVBOOK_IMPROVEMENT_MODEL` | optional | Deliberate exact model override |

Set an authorized variable with `gh variable set NAME --body VALUE --repo grafanaKibana/devbook.zip`. Once the workflow is on `main`, credential-free hosted checks are:

```sh
gh workflow run devbook-improvement.yml --ref main -f mode=demo --repo grafanaKibana/devbook.zip
gh workflow run devbook-improvement.yml --ref main -f mode=dry-run -f with_model=false --repo grafanaKibana/devbook.zip
```

## Verified export and publication

The author writes only `Vault/Home` Markdown. A reviewed source commit persists an exact-head request and source/review receipts in `export_operations`, then releases the maintenance lease. The managed PR's own CI/CD run performs the one native export; publication collects that artifact in the same workflow or a later run, and interrupted requests resume without another model call. Already-proposed source versions remain recorded while export runs.

The renderer is CI/CD's `site` job: it starts pinned genuine Obsidian in a disposable macOS profile/vault with repository read access and no secrets. Managed PRs change only `Vault/Home` notes on the current base, so its workflow files and plugins equal the trusted base revision. Shared Syncer verification checks checkout/vault identity, indexed source inventory, Preserve support, defaults, awaited publishing, zero failed/skipped notes and source stability. Dates were prepared before review; rendering consumes immutable committed source. It materializes filesystem timestamps from metadata/history without rewriting source or generated bytes. Plugins start after native indexing, with Syncer last; app updates are disabled and the fresh profile uses Electron's test-only mock Keychain without real credentials. Original settings restore only after the owned process is proven stopped.

The protected artifact registrar executes trusted code with the dedicated GitHub token. It verifies the full bundle's source/policy binding against complete current Git trees, managed PR identity, expected source head/base, regular paths, byte/mode hashes and size limits. It independently verifies the artifact ID, digest, run ID/attempt and non-expired status through GitHub's API, and that the run is this repository's `vault-validation.yml` pull-request run for the managed branch and exact head. A self-declared manifest or similarly named artifact is insufficient. Native rendering and registration leave the source branch SHA unchanged: no generated tree, commit or ref update is created.

Complete generated content/styles travel as one bounded artifact, including unchanged files. The manifest binds source/media, exporter policy, actual native tool versions and all output bytes. Same-run upload/download uses exact artifact IDs and fail-closed digest verification, while the raw bundle SHA-256 is passed separately from the archive. Personal settings, credentials and arbitrary checkout files are excluded. The ignored local receipt is diagnostic/build metadata, never a committed proof.

Exact-head checks poll for up to 600 seconds at 10-second intervals. `export_check_wait_seconds` (0–600) and `export_check_poll_seconds` (1–60) configure those bounds; zero wait takes one snapshot. Polling rechecks PR/head/lease and reserves 30 seconds for finalization. Budget expiry preserves `awaiting_checks` for checks-only resume; failures stay failures. More than 100 check runs on a commit produces an error rather than accepting incomplete evidence.

A reviewed source PR remains draft while artifact validation or checks are incomplete. After trusted native export, the required `ci` aggregate proves an actual candidate export, Quartz build and full-vault validation on that source head, alongside the `pr-title` and `major-approval` checks. The registrar then marks the same source head ready for owner review and rechecks it afterward; a concurrent successor returns the PR to draft without overwriting the owner's commit. Feedback follows the same sequence and retains idempotent result receipts. Source changes invalidate artifact freshness and require a fresh export. CI/CD separately rebuilds accepted `stage`/`main` commits into verified prebuilt packages after manual merge, then deploys Preview/Production. Release follows successful Production verification only on a Main push; manual deployment never releases. See [Delivery](../../WORKFLOW.md#delivery) for deployment trust and verification.

Export retries wait at least six hours and stop after three attempts per source head, retaining `export_paused`/`export_error`. Inspect the failed job, original request/artifact and current head; repair the cause before rerunning. A paused bound needs a reviewed, narrowly scoped state update preserving history. Missing exact-head validation dispatch has its own three-attempt/six-hour bound; observed queued/running/failed runs are never redispatched by polling. Resuming checks never repeats model work or writes generated source commits. An expired native artifact re-runs the PR's CI run and needs verified transport again rather than trusting an old success label.

### Export recovery and migration

Automatic export remains the normal path. `automatic_export: false` deliberately holds changed source for inspection; a local diagnostic artifact alone cannot satisfy protected workflow provenance. Restore the intended automatic operation only after reviewing the source, paused request and current head. For local diagnostics, use a clean dedicated checkout of the exact PR source:

```sh
cd .scripts
dotnet run --project DevBook.Tooling -- site export --repo-root .. \
  --expected-head <current-PR-source-sha> --app-bundle /path/to/Obsidian.app \
  --output /tmp/devbook-export
```

This produces only a complete artifact from an owned disposable checkout, without staging or committing it. Use `site verify --extract` to materialize the validated output in a dedicated checkout, as the [site check](../../.github/workflows/site-check.yml) does. It never switches, resets or stashes the live Vault. Failed exports preserve source and named desktop recovery data; inspect those owned paths before cleanup. Never hand-edit `Web/content`, discard source, invent an artifact receipt or bypass a failed binding.

Quartz build and serve use a shared external snapshot of the verified content so Git ignore rules cannot hide generated notes. A zero-note build fails even when Quartz exits successfully. Local preview serves a fixed snapshot; rerun `site preview` after editing the Vault. Its external temporary input is removed on exit or cancellation.

Legacy generated-commit requests are a different transport contract. They pause with audit/review evidence intact instead of invoking the retired writer. Before promoting the migration to `main`, pause the old maintenance schedule and wait for active writes, inspect old open PRs/journals and update their source/base deliberately. Preserve authored edits and independent review evidence. Rebind only verified current source under a fresh supported artifact operation; otherwise leave the specific operation paused with a clear reason. Do not clear the state branch or mark a legacy generated commit exported under the new contract. Existing automated note PRs still target the configured `main`; artifact migration does not retarget them to `stage`.

## Pause, stop and recover

- Set `DEVBOOK_IMPROVEMENT_SCHEDULE_ENABLED=false` to pause scheduled new-note opportunities; activated review/command feedback and protected manual runs remain available. Set `DEVBOOK_IMPROVEMENT_ACTIVATED=false` to stop all production model/apply work, including fast feedback. Disabled scheduled opportunities run the credential-free demo.
- Disable **DevBook Improvement** in Actions to stop all new opportunities. Explicitly cancel an already-running job when immediate stopping is required; flag changes do not cancel it. Preserve draft PRs and the state branch.
- Rotate compromised OAuth/automation tokens in the protected environment, then run protected dry-run before apply. Cooldowns resume at persisted `next_check_at`; clear one only when its evidence is wrong and record why. Do not add short retry schedules.

State stays version 1 on `maintenance/devbook-improvement-state`. Preserve unknown fields, Qard identities, retired IDs, rejection fingerprints, feedback revisions, review evidence, cooldowns and journals. Do not clear all state or force-push around a conflict. Stop scheduling and wait for active jobs before a reviewed state repair; use the current state-branch/file version as its CAS guard and change only the affected field.

Every state-branch save, including lease acquisition, bounds `workload_history` to **20 whole records** and **1,048,576 UTF-8 serialized bytes**, including keys and JSON formatting. These fixed defaults retain the newest contiguous suffix in insertion order, stopping when the next record cannot fit; timestamps do not reorder it. If the newest record alone exceeds the byte budget, current history is empty. Retention leaves all other fields unchanged, including unknown fields, focused workload, pending proposals, journals, rejections and cooldowns.

Removed records must already match complete entries in the actual persisted parent history. Otherwise, new or changed evidence is saved in full at the same `.devbook-improvement/state.json` path in an ordinary intermediate ancestor before one final non-force ref update publishes bounded state. Unsaved evidence is never dropped to fit. The unchanged **32,000,000 base64-character** state guard fails clearly before publication if non-history data or required intermediate evidence is too large. An applied save interrupted by cancellation is recognized only with proof of that exact attempted transaction; the caller still receives the original cancellation.

Older full records remain in Git ancestry; total repository history continues growing. Recovery requires the complete state-branch ancestry from a separately authorized fetch; shallow clones may omit evidence. Replace `<state-ref>` with the fetched local state ref and `<commit>` with a commit from its log, then inspect read-only. Do not rewrite that history or delete the state branch: audit recovery depends on its ancestry. No separate archive files are created.

```bash
git log <state-ref> -- .devbook-improvement/state.json
git show <commit>:.devbook-improvement/state.json
```

| Evidence / condition | Recovery |
| --- | --- |
| Missing/invalid artifact manifest, provenance, digest or base64 | Only the owning managed PR freezes with a diagnostic; its evidence remains intact and other eligible topics continue. Inspect the source-bound artifact/run evidence and request a fresh guarded export. Cancellation and unrelated programming errors retain their existing handling. |
| Base changed before publication journal preparation | Archive the sealed request, accepted evidence and expected/observed heads, then invalidate and release the current workload through guarded state. The next opportunity reconciles fresh work; affected feedback scopes rebind the current base/head/revision and obtain valid reviews. A failed state write preserves the sealed candidate for retry. |
| Other source/hash or branch CAS conflict | Preserve the candidate and any existing publication journal; inspect exact expected/observed heads. If authoritative topic content changed on `main`, merge current `main` into the topic branch through reviewed Git work and resolve conflicts before retrying. Pre-journal conflicts may pause the queue until reconciled; journal recovery releases unrelated work after classifying the operation. |
| Write-ahead journal with ambiguous GitHub state | Reconcile its branch, PR marker and exact operation ID before new work. Leave ambiguous evidence intact; never blindly replay publication. |
| Owner advanced/removed a pending branch | Evidence moves to `invalidated_operations`; `topics.<topic-id>.publication_conflict` pauses that generation. Inspect archive/current content, reconcile the intended base, then clear only that marker through guarded reviewed state repair. Preserve archive and owner-review freeze; run protected dry-run before apply. Closing/merging advances the generation without reviving it. |
| Saved owner-feedback revisions changed | Unapplied candidates move to `invalidated_operations`, releasing the journal for current feedback. Already-completed branch writes reconcile as applied. |
| Saved model/protocol or repair inputs changed | Preserve the incompatible unreviewed proposal in the held-proposal flow. If another hold cannot safely retain both, pause that topic with the pending envelope intact. Re-review current inputs; never stamp old evidence with new policy or replay archived edits. |
| `feedback_needs_scope` | Requested new paths exceed ordinary scope; preserve the complete request and evidence without model calls. Clarify the requested scope. Legacy PRs exceeding five paths can receive explicit existing-path fixes across bounded runs. |
| Owning PR closed/merged | Archive pending publication in `terminal_operations` and release the queue without branch writes; preserve closure rejections/merged history. |
| Terminal failed check | Retain exact head, check evidence and proposal receipts in `failed_operations`; release the global journal. The PR stays frozen to unrelated additions; owner corrections and other topics can proceed. Repair the cause and run another bounded opportunity; never mark/merge around it. |

Legacy committed receipts remain audit data in Git ancestry only; the runtime accepts none as publication proof. Paused version 1 operations require a reviewed fresh version 2 artifact operation with current source/policy/provenance. Managed content branches need the native tooling baseline from `main`; update through normal reviewed Git work, never automatically copy tooling into content-only PRs. Pending operations lacking the prepared-source contract pause with original candidates/evidence intact. Inspect and restart a reviewed current proposal rather than adding dates to an already-reviewed candidate. Already-reviewed publication journals remain immutable recovery evidence. Local hooks prepare/stage dates under source/index guards; scheduled candidates prepare dates before review, and committed-head rendering only reads them.

## Operational references

- [Claude Code authentication](https://code.claude.com/docs/en/authentication)
- [Claude Code CLI reference](https://code.claude.com/docs/en/cli-usage)
- [Claude Code tools](https://code.claude.com/docs/en/tools)
- [Claude model configuration](https://code.claude.com/docs/en/model-config)
- [Claude usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)
- [GitHub Actions token behavior](https://docs.github.com/en/actions/concepts/security/github_token)
- [GitHub Actions variable availability](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)
- [Fine-grained token permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)
- [GitHub scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
- [Obsidian desktop CLI](https://obsidian.md/help/cli)
- [Syncer CLI integration](https://saberzero1.github.io/quartz-syncer-docs/guides/cli)
- [GitHub-hosted runner policy](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Electron macOS mock-Keychain tests](https://github.com/electron/electron/pull/53790)
