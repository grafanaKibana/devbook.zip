# DevBook Web

> Part of **[DevBook](../README.md)**. The static site that publishes the Obsidian vault to **[devbook.zip](https://devbook.zip)**, built with **[Quartz v5](https://quartz.jzhao.xyz)**.

Notes are authored in [`../Vault/`](../Vault). The **Quartz Syncer** Obsidian plugin renders every `publish: true` note under `Vault/Home/` into `content/`, and Quartz builds that into a static site in `public/`. How changes reach Preview and Production is described in [Workflow](../WORKFLOW.md#delivery).

## Quick start

You need macOS with Obsidian installed, Git, GitHub CLI, Bash, Python 3, Node 22 with npm, and the .NET SDK selected by [`.scripts/global.json`](../.scripts/global.json).

```bash
bash .scripts/setup.sh
(cd .scripts && dotnet run --project DevBook.Tooling -- site preview --repo-root ..)
```

Setup installs the locked dependencies and enables the repository's Git hooks. `site preview` exports the current Vault through an isolated Obsidian profile, builds the site, and serves it at the address it prints. Obsidian does not need to be open, and your own Obsidian settings, plugins and Qard study state are left untouched.

## Everyday tasks

### Preview a change

Preview serves a snapshot, not the live Vault. After editing notes, stop it and run `site preview` again. Add `--no-serve` to only build, or `--app-bundle /path/to/Obsidian.app` to render with a different Obsidian install.

### Publish a new note

Set `publish: true` in the note's frontmatter. The first preview of a published note records its `published` date in the note itself, so keep the vault open in Obsidian with its CLI enabled for that run, then review and commit the date with the note. CI refuses a published note without that date and points back to this step.

### Commit

The pre-commit hook prepares `created` and `modified` dates, refreshes the Changelog, updates folder rollups and the Roadmap, and validates the staged Vault. It needs `gh auth login` for the Changelog. Stage every change you intend to commit. Partial staging, unstaged Vault source or a failed maintenance step blocks the commit.

### Build without previewing

After an export has produced `content/`:

```bash
npm run build --prefix Web   # build public/
npm run serve --prefix Web   # build and serve locally
```

Always use these npm commands. Running Quartz directly against the git-ignored `content/` folder can produce an empty site.

## Generated files

`content/`, `quartz/styles/syncer/`, `public/` and `.quartz/plugins/` are generated and git-ignored. A fresh clone has no web content until an export runs. Never edit or commit them. `quartz/styles/custom.scss` is authored and keeps its `@use "./syncer";` import.

`npm run build` reuses the installed Quartz plugins when the last plugin update succeeded and nothing in the plugin configuration changed. Otherwise it reinstalls them all. Delete `.quartz/plugins/` to force a clean reinstall.

## Customizing the site

Quartz is "clone and own": the engine under `quartz/` is committed, and `npx quartz upgrade` overwrites it. Check the [Quartz documentation](https://quartz.jzhao.xyz) first and prefer configuration and plugins over custom code. Only these paths are ours to edit:

| Path                        | Purpose                                              |
| --------------------------- | ---------------------------------------------------- |
| `quartz.config.yaml`        | Site configuration: plugins, theme, `ignorePatterns` |
| `quartz.ts`                 | Typed overrides and wiring for the local components  |
| `quartz/styles/custom.scss` | Custom styles                                        |
| `custom/`                   | Local components and transformers                    |

Shared Quartz Syncer defaults live in [`.scripts/quartz-syncer.defaults.json`](../.scripts/quartz-syncer.defaults.json). The bundled Syncer must keep its Preserve mode, which keeps `%%` layout markers intact.

## Dashboards and interview questions

The vault's Datacore dashboards reach the site in two ways:

- **Topics dashboard** (homepage): an in-note `datacorejsx` block in `Home/index.md`. Syncer renders it to static HTML, so no component is needed.
- **Questions**: a Quartz component, because aggregating interview cards across the vault needs the build's full content.

| File in `custom/`                    | Role                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `transformers/syncer-fixups.ts`      | Removes raw query fences and the frozen Questions block, and fixes the `Home/…` links Syncer leaves |
| `transformers/question-collector.ts` | Collects `[!qard]` and `[!QUESTION]` callouts once across all notes                                 |
| `components/questions-index.tsx`     | Renders the Questions page, grouped by topic and subtopic folders                                   |

Interview cards are authored once, as collapsed `[!qard]-` callouts in the owning `Vault/Home/` note. Both readers also accept the generic `[!QUESTION]` key. A note's `qard-deck` and `qard-topic` are only seeded when missing, and any value already set, including a card's `qard-location`, wins. Qard alone writes its hidden card IDs. Cards that stock Qard creates in its own deck file stay outside the site unless its Card Folder setting points into `Vault/Home/`.

On the site, question callouts gain keyboard and screen-reader disclosure through `CalloutDisclosure`. Obsidian keeps its native click behavior without those semantics. This difference is accepted.

## Troubleshooting

| Symptom                              | What to do                                                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A commit is blocked                  | Read the hook's message. Stage all intended source, finish Datacore indexing, and retry. Never discard Vault source to get past a failure.                     |
| The export fails                     | The error names any retained settings or profile path. Inspect it before deleting it. `.devbook-preview/` folders are disposable once the preview has stopped. |
| The site builds with no notes        | Run an export first, and build through `npm run build`, not Quartz directly.                                                                                   |
| A plugin behaves like an old version | Delete `.quartz/plugins/` and build again.                                                                                                                     |
| Preview shows old content            | Stop it and run `site preview` again. It never watches the Vault.                                                                                              |
