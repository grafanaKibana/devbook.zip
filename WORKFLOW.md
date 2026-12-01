# Workflow

Work moves through an issue, a typed branch, a reviewed PR into `stage`, then a separately reviewed promotion to `main`. [AGENTS.md](AGENTS.md) contains the operating contract. [Releasing](.github/RELEASING.md) owns title conventions, release automation and major-version approval.

## Issues and branches

Use the [issue templates](.github/ISSUE_TEMPLATE/) with a clear problem, affected paths and acceptance criteria. Add exactly one `type:*` and one `area:*` label (`vault`, `web` or `platform`). [Issue Management](.github/workflows/issue-management.yml) syncs issues to DevBook project #7 and marks missing types for triage.

Branch from `origin/stage` using `notes/`, `docs/`, `feature/`, `bug/` or `maintenance/`. The branch type also prefixes each commit and the PR title, and `fix` is a supported `bug` alias. Target work PRs at `stage`. Only `stage` → `main` promotion PRs target `main`. Direct pushes to protected branches do not replace PR review.

## Pull requests and releases

Describe the complete diff and its validation. Review integrations assist review but never replace owner approval. The required `pr-title` and `ci` checks must pass, plus `major-approval` on PRs into `main`. Merge manually with a merge commit so release automation preserves individual commit prefixes. Never auto-merge.

Commit prefixes determine minor and patch releases. A `!` PR title requires explicit major-version approval. Dependabot groups npm updates into weekly maintenance PRs. [PR Rules](.github/workflows/pr-rules.yml) owns the title check and major-version approval, so title edits and comments never re-run the heavy checks. See [Releasing](.github/RELEASING.md) for the exact rules.

## Delivery

```text
Vault source and site configuration
  │ source-only commit and PR into stage
  ▼
CI: native Obsidian export of the exact commit, Quartz build, validation
  │ review and merge; promote stage → main separately
  ▼
CI rebuilds the accepted commit for its environment
  ├─ stage → Preview    → https://stage.devbook.zip
  └─ main  → Production → https://devbook.zip, then the release
```

[CI/CD](.github/workflows/vault-validation.yml) runs every stage of this pipeline.

### What CI checks on a PR

- **Native export.** The [Obsidian action](.github/actions/obsidian/action.yml) installs the latest Obsidian release. It verifies the download against GitHub's published digest and checks that the app is signed by Obsidian's developer team. The export then renders the exact PR commit in an isolated profile, so it never sees personal settings.
- **Quartz build.** The exported content is built into the site without any deployment credentials.
- **Validation.** The validate job runs vault validation, Learn coverage, tooling tests and generated-config checks.

The required `ci` check passes only when all three succeed. Commits never contain generated web content, and CI never writes back to source.

### Deployment

Each accepted push to `stage` or `main` exports and builds that exact commit again. A PR's artifact is never deployed. Quartz plugins are prepared in a parallel job of the same run and handed over as a digest-checked artifact. Nothing is cached between runs.

Packaging runs `vercel build` for the target environment after removing the pulled environment files, so no secret reaches repository or plugin code. Only static Vercel build output and its manifest enter the package, and `vercel deploy --prebuilt` uploads it without a remote rebuild. `VERCEL_TOKEN` is the only stored Vercel credential. Protected-site verification uses short-lived GitHub OIDC tokens that only the deploy job requests.

Before switching a domain, deployment checks the project, the commit and the build marker the new deployment serves. It then rechecks that the branch head has not moved. After switching, it verifies the public URL. A stale run stops without publishing, and Production releases only after that verification passes. Deployments of each branch run one at a time. Manual dispatch validates by default, and `mode=deploy` deploys a protected branch without releasing.

### Recovery and rollback

- **Failed build:** fix the source or tooling, then rebuild the same commit.
- **Expired artifact:** rerun its workflow. Never substitute an artifact from another run.
- **Failed verification:** treat the deployment as failed even if the upload succeeded.
- **Production rollback:** promote a previously verified Production deployment in Vercel instead of rebuilding unknown source. Verify its build marker afterwards, and re-enable automatic domain assignment before the next release.

## Recurring note improvements

The [improvement workflow](.github/workflows/devbook-improvement.yml) provides six-hourly opportunities and manual runs. It stays credential-free until separately activated. PR demo and fixture coverage belong to CI/CD. Improvement keeps scheduled and manual maintenance and publication, and reuses each PR's CI export instead of rendering it again. Feedback, Issue Management and Product Captures remain separate. Its [runbook](.scripts/DevBook.Tooling/README.md) owns author and reviewer, export, quota and recovery details.

This queue is the exception to one issue per unit of work: topic PRs, durable state and verified-owner feedback provide its audit trail. Each topic has one draft PR, and summaries cover the cumulative diff while preserving user-written text. The owner reviews and merges every batch manually.
