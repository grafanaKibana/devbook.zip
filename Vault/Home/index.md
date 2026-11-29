---
title: Home
tags: [FolderNote, MetricsIgnore]
publish: true
icon: home
created: "2026-07-05T15:34:15.000Z"
modified: "2026-11-28T22:47:59.120Z"
published: "2026-07-06T07:55:35.732Z"
---

```datacorejsx
const { CARD_CSS, squashCss } = await dc.require("Assets/components/devbook-card.jsx");
const { icon } = await dc.require("Assets/components/devbook-icons.jsx");
return function TopicDashboard() {
  const ROOT = (dc.useCurrentFile()?.$path || "Home").split("/")[0];

  // Note development only: weights drive the percentage, bars, and ring.
  // Established notes are usable and remain open to improvement; study progress
  // belongs to Qard. Solid accent tints keep segments crisp in both readers.
  // New notes add no fill. Unknown statuses count as Other with weight 0.
  const LIFECYCLE = [
    { key: "established", tone: "established", label: "Established", weight: 100 },
    { key: "in progress", tone: "in-progress", label: "In Progress", weight: 50 },
    { key: "new", label: "New", weight: 0 },
  ];
  const OTHER = { key: "other", label: "Other", weight: 0 };
  const STAGE = Object.fromEntries(LIFECYCLE.map((seg) => [seg.key, seg]));
  const STATUS_RAMP = LIFECYCLE.filter((seg) => seg.tone);
  const stagesFor = (byStatus) => (byStatus.other ? [...LIFECYCLE, OTHER] : LIFECYCLE);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const statusColor = (seg) => `var(--dc-progress-${seg.tone})`;
  const swatch = (seg) =>
    seg.tone
      ? { background: statusColor(seg) }
      : { background: "var(--background-primary, var(--light, #ffffff))", boxShadow: "inset 0 0 0 1px rgba(var(--topic-rgb), 0.5)" };
  const lifecycleText = (byStatus) => stagesFor(byStatus).map((seg) => `${byStatus[seg.key] ?? 0} ${seg.label}`).join(", ");
  const progressLabel = (pct, byStatus) => `${pct}% note development: ${lifecycleText(byStatus)}`;

  const firstString = (v) =>
    Array.isArray(v) ? (v.length ? String(v[0]).trim() : "") : (v == null ? "" : String(v).trim());
  const hasTag = (p, t) => (p.$tags ?? []).some((x) => String(x).replace(/^#/, "") === t);
  const hexToRgbTriple = (v) => {
    let h = firstString(v).replace(/^#/, "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    const n = parseInt(h, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  };

  const pages = dc.useQuery(`@page and path("${ROOT}")`);

  const statsFor = (dir) => {
    const prefix = `${dir}/`;
    const byStatus = {};
    let total = 0, points = 0;
    for (const p of pages) {
      if (!p.$path.startsWith(prefix)) continue;
      if (hasTag(p, "FolderNote") || hasTag(p, "MetricsIgnore")) continue;
      const stage = STAGE[firstString(p.value("status")).toLowerCase()] ?? OTHER;
      total += 1;
      points += stage.weight;
      byStatus[stage.key] = (byStatus[stage.key] ?? 0) + 1;
    }
    return { pct: total > 0 ? Math.round(points / total) : 0, total, points, byStatus };
  };

  // Topics are the direct-child folders of ROOT — their FolderNote sits two path
  // segments below ROOT (ROOT/<Folder>/<name>.md). Title, summary, colour, icon,
  // and order come from that note and its frontmatter, so there is no hard-coded
  // topic list to keep in sync.
  const isTopicHub = (p) =>
    hasTag(p, "FolderNote") &&
    !hasTag(p, "MetricsIgnore") &&
    p.$path.slice(ROOT.length + 1).split("/").length === 2;

  const baseCards = pages
    .filter(isTopicHub)
    .sort((a, b) => {
      const orderA = Number(firstString(a.value("order")) || Number.MAX_SAFE_INTEGER);
      const orderB = Number(firstString(b.value("order")) || Number.MAX_SAFE_INTEGER);
      return orderA - orderB || a.$name.localeCompare(b.$name);
    })
    .map((fn) => {
      const dir = fn.$path.slice(0, fn.$path.lastIndexOf("/"));
      const rgb = hexToRgbTriple(fn.value("color")) || "125, 125, 125";
      const iconSvg = icon(fn.value("icon"));
      return {
        fn,
        title: fn.$name,
        summary: firstString(fn.value("summary")),
        rgb,
        iconSvg,
        ...statsFor(dir),
      };
    });

  const questions = pages.find((p) => p.$path === `${ROOT}/Questions.md`);

  // Balance complete rows in topic order: ten desktop cards form 3–4–3.
  // Intrinsic row heights let every title, summary, and progress footer fit.
  const cards = baseCards;
  const bentoFor = (minSpan) => {
    const tiles = [];
    const rows = Math.ceil(cards.length / Math.floor(12 / minSpan));
    let from = 0;
    for (let row = 1; row <= rows; row++) {
      const count = Math.round((cards.length - from) / (rows - row + 1));
      const width = 12 / count;
      for (let column = 0; column < count; column++) {
        tiles.push({ column: column * width + 1, row, width, height: 1 });
      }
      from += count;
    }
    return tiles;
  };

  let oTotal = 0, oPoints = 0;
  const oByStatus = {};
  for (const c of cards) {
    oTotal += c.total; oPoints += c.points;
    for (const k of Object.keys(c.byStatus)) oByStatus[k] = (oByStatus[k] ?? 0) + c.byStatus[k];
  }
  const oPct = oTotal > 0 ? Math.round(oPoints / oTotal) : 0;
  // Quantize only the drawing. Reserve a step for every nonempty fill and
  // leave a step of track exposed until the underlying score is complete.
  const steppedFills = (byStatus, total, points) => {
    if (!total) return [];
    const steps = 20;
    const present = STATUS_RAMP.filter((seg) => byStatus[seg.key] > 0);
    const maxSteps = points === total * 100 ? steps : steps - 1;
    const filled = Math.min(maxSteps, Math.max(present.length, Math.round(points * steps / (total * 100))));
    let cumulativePoints = 0;
    let end = 0;
    return present.map((seg, index) => {
      cumulativePoints += byStatus[seg.key] * seg.weight;
      const remaining = present.length - index - 1;
      const nearest = Math.round(cumulativePoints * steps / (total * 100));
      end = Math.min(filled - remaining, Math.max(end + 1, nearest));
      return { seg, percent: end * 100 / steps };
    });
  };
  const overallFills = steppedFills(oByStatus, oTotal, oPoints);

  const segments = (fills) => fills.map(({ seg, percent }, i) => (
    <span style={{
      position: "absolute", left: 0, top: 0, height: "100%",
      width: `${percent}%`, background: statusColor(seg),
      borderRadius: i === fills.length - 1 ? "0 999px 999px 0" : "0", zIndex: fills.length - i,
    }} />
  ));

  // Emit literal grid coordinates for Safari and Syncer's static HTML.
  const tileRules = (minSpan) => bentoFor(minSpan).map((tile, index) =>
    `.dc-topic-grid .tile-${index} { grid-column: ${tile.column} / span ${tile.width}; grid-row: ${tile.row} / span ${tile.height}; }`
  ).join(" ");

  // Layout + the home-only "1c" card treatment (claude.ai design "DevBook Page B
  // - Glow"). The card's base chrome (.db-card border, radius, neutral surface and
  // the single soft corner glow via .db-card::before and .db-card-title)
  // comes from the shared CARD_CSS. On top of it the home cards add the 1c signature
  // pieces, which are home-only and NOT shared with the FolderNote hubs:
  //   • .dc-topic-chip  — a tinted rounded tile holding the topic icon, in place of
  //     the bare inline glyph, beside the title.
  //   • .dc-topic-bar — the fine inline track between the count and percentage.
  const CSS = `
.dc-topic-dashboard { container: dc-home / inline-size; }
.dc-topic-grid { display: grid; grid-template-columns: 1fr; grid-auto-rows: minmax(min-content, auto); gap: 1rem; width: 100%; }
/* Home uses spare reading-pane height instead of Obsidian's scroll-past-end
   padding. Intrinsic minimums let longer content keep scrolling normally. */
.workspace-leaf-content .markdown-reading-view .markdown-preview-sizer:has(.dc-topic-dashboard) { display: flex; flex-direction: column; min-height: 100% !important; padding-bottom: 0 !important; }
.workspace-leaf-content .markdown-reading-view :is(.el-pre, .block-language-datacorejsx):has(.dc-topic-dashboard), .workspace-leaf-content .markdown-reading-view .dc-topic-dashboard { display: flex; flex-direction: column; flex: 1; }
.workspace-leaf-content .markdown-reading-view .dc-topic-grid { flex: 1; }
.workspace-leaf-content .markdown-reading-view .dc-progress-hero { flex: none; }
/* The dashboard's own margin supplies the space below the inline title. */
.workspace-leaf-content .markdown-reading-view .markdown-preview-sizer:has(.dc-topic-dashboard) .inline-title { margin-bottom: 0; }
.dc-topic-card { overflow: hidden; cursor: pointer; min-width: 0; min-height: 6.75rem; overflow-wrap: anywhere; margin: 0; display: flex; flex-direction: column; }
.dc-topic-card .db-card-body { flex: 1; min-width: 0; }
.dc-topic-card .db-card-title { min-width: 0; font-size: 1.04rem; }
.dc-topic-title { display: flex; gap: 0.6rem; align-items: center; line-height: 1.25; }
.dc-topic-chip { display: grid; place-items: center; flex: 0 0 auto; width: 2.25rem; height: 2.25rem; border-radius: 0.625rem; background: rgba(var(--topic-rgb), 0.13); color: rgb(var(--topic-rgb)); }
.dc-topic-chip svg { display: block; width: 1.3rem; height: 1.3rem; }
.dc-topic-dashboard p.dc-topic-summary { margin: 0.6rem 0 0; color: var(--text-muted, var(--darkgray, #5f6b7a)); font-size: 0.875rem; line-height: 1.45; overflow-wrap: anywhere; }
.dc-topic-spacer { flex: 1 0 auto; min-height: 0.55em; }
.dc-topic-foot { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 9px; font-size: 0.8125rem; line-height: 1.3; font-variant-numeric: tabular-nums; color: var(--text-muted, var(--darkgray, #5f6b7a)); }
.dc-topic-foot strong { color: var(--text-normal, var(--dark, #1f2937)); font-weight: 600; }
.dc-topic-bar { width: 100%; height: 4px; }
.dc-topic-bar-track { position: relative; height: 100%; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--background-modifier-border, var(--lightgray, #d8dee9)) 76%, var(--background-primary, var(--light, #fff))); }
.dc-topic-card, .dc-progress-hero {
  --dc-progress-established: color-mix(in srgb, rgb(var(--topic-rgb)) 75%, var(--dc-established-mix, var(--text-normal, var(--dark, #1f2937))));
  --dc-progress-in-progress: color-mix(in srgb, rgb(var(--topic-rgb)) 70%, var(--dc-in-progress-mix, var(--background-primary, var(--light, #ffffff))));
}
.theme-light .dc-progress-hero, :root[saved-theme="light"] .dc-progress-hero {
  --dc-established-mix: var(--background-primary, var(--light, #ffffff));
  --dc-in-progress-mix: var(--text-normal, var(--dark, #1f2937));
}
.dc-progress-hero { --topic-rgb: 76, 128, 0; --card-accent: 76, 128, 0; --dc-radial-size: clamp(6.75rem, 24cqi, 8rem); overflow: hidden; container-type: inline-size; margin: 0 0 clamp(1rem, 2vw, 1.4rem); animation: db-card-in var(--dur-3, 220ms) var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards; }
.theme-dark .dc-progress-hero, :root[saved-theme="dark"] .dc-progress-hero { --topic-rgb: 132, 204, 22; --card-accent: 132, 204, 22; }
.dc-questions-card { grid-column: 1 / -1; --topic-rgb: 76, 128, 0; --card-accent: 76, 128, 0; }
.theme-dark .dc-questions-card, :root[saved-theme="dark"] .dc-questions-card { --topic-rgb: 132, 204, 22; --card-accent: 132, 204, 22; }
.dc-progress-hero:hover, .dc-progress-hero:focus-within { border-color: var(--background-modifier-border, var(--lightgray, #d8dee9)); background-color: var(--background-primary, var(--light, #ffffff)); box-shadow: none; transform: none; }
.dc-progress-hero:hover::before, .dc-progress-hero:focus-within::before { opacity: 0.78; }
.dc-progress-hero .db-card-body { display: grid; gap: clamp(1rem, 3cqi, 2rem); align-items: center; padding: clamp(1rem, 3cqi, 2rem); }
.dc-progress-copy { min-width: 0; }
p.dc-progress-eyebrow { margin: 0 0 0.45rem; color: rgb(var(--topic-rgb)); font-family: var(--codeFont, var(--font-monospace, monospace)); font-size: 0.75rem; font-weight: 700; line-height: 1.5; letter-spacing: 0.08em; text-transform: uppercase; }
.dc-progress-summary { display: flex; min-width: 0; align-items: baseline; justify-content: space-between; gap: 0.75rem; }
.dc-progress-title, .dc-progress-mobile-value { color: var(--text-normal, var(--dark, #1f2937)); font-size: clamp(1rem, 5cqi, 1.75rem); font-weight: 700; line-height: 1.08; letter-spacing: -0.04em; white-space: nowrap; }
.dc-progress-title { min-width: 0; margin: 0; }
.dc-progress-mobile-value { flex: 0 0 auto; }
ul.dc-progress-statuses { display: flex; flex-wrap: wrap; gap: 0.55rem 1.1rem; margin: 1rem 0 0; padding: 0; list-style: none; color: var(--text-muted, var(--darkgray, #5f6b7a)); font-size: 0.875rem; }
.dc-progress-statuses li { display: inline-flex; min-width: max-content; align-items: baseline; gap: 0.35rem; }
/* Obsidian's own list indent (.markdown-rendered ul/li) outranks the rules
   above, so the row lands short of the title's left edge. Kill the indent from
   a selector that outranks it, on both the list and the item. */
.dc-progress-copy ul.dc-progress-statuses, .dc-progress-copy ul.dc-progress-statuses li { margin-inline-start: 0; padding-inline-start: 0; text-indent: 0; }
.dc-progress-statuses strong { color: var(--text-normal, var(--dark, #1f2937)); font-family: var(--codeFont, var(--font-monospace, monospace)); font-size: 0.9rem; }
.dc-progress-statuses i { width: 0.55rem; height: 0.55rem; border-radius: 2px; flex: 0 0 auto; }
p.dc-progress-note { margin: 0.6rem 0 0; color: var(--text-muted, var(--darkgray, #5f6b7a)); font-size: 0.8125rem; line-height: 1.45; }
.dc-progress-visual { display: grid; width: 100%; place-self: stretch; }
.dc-progress-ring { display: none; }
/* CSS escapes keep the type's angle brackets intact through Syncer's XML serializer. */
@property --dc-progress-fill { syntax: "\\3c number\\3e "; inherits: true; initial-value: 0; }
.dc-progress-ring-fill { position: absolute; inset: 0; background: conic-gradient(var(--dc-progress-color) calc(var(--dc-progress-fill) * 1%), transparent 0); animation: dc-progress-ring-draw 480ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards; }
.dc-progress-ring-tip { position: absolute; inset: 0; transform: rotate(calc(var(--dc-progress-fill) * 3.6deg)); }
.dc-progress-ring-tip::before { content: ""; position: absolute; top: 0; left: 50%; width: var(--dc-ring-stroke); height: var(--dc-ring-stroke); transform: translateX(-50%); border-radius: 50%; background: var(--dc-progress-color); }
.dc-progress-value { display: none; }
.dc-progress-value strong { font-family: var(--codeFont, var(--font-monospace, monospace)); font-size: 0.75rem; font-weight: 700; line-height: 1; }
.dc-progress-value span { display: none; color: var(--text-muted, var(--darkgray, #5f6b7a)); font-family: var(--codeFont, var(--font-monospace, monospace)); font-size: 0.62rem; line-height: 1.15; letter-spacing: 0.04em; text-transform: uppercase; }
.dc-progress-bar { height: 12px; margin-top: 0; }
@keyframes dc-progress-ring-draw { from { --dc-progress-fill: 0; } }
@container (min-width: 40rem) {
  .dc-progress-hero .db-card-body { grid-template-columns: minmax(0, 1fr) auto; }
  .dc-progress-summary { display: block; }
  .dc-progress-title { font-size: clamp(1.75rem, 4cqi, 2.25rem); }
  .dc-progress-mobile-value { display: none; }
  .dc-progress-visual { position: relative; width: var(--dc-radial-size); aspect-ratio: 1; gap: 0; padding-top: 0; place-self: center; place-items: center; }
  /* Two CSS masks cut out the center without painting over the card surface. */
  .dc-progress-ring { --dc-ring-stroke: min(6px, calc(var(--dc-radial-size) / 21)); position: absolute; inset: 4.1667%; display: block; box-sizing: border-box; border-radius: 50%; padding: var(--dc-ring-stroke); background: var(--background-modifier-border, var(--lightgray, #d8dee9)); mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; }
  /* Label and line scale together when the indicator shrinks in a narrow pane. */
  .dc-progress-value { position: relative; display: grid; place-items: center; padding: 0 calc(var(--dc-radial-size) * 0.14); text-align: center; }
  .dc-progress-value strong { font-family: var(--headerFont, var(--font-interface, sans-serif)); font-size: calc(var(--dc-radial-size) * 0.26); letter-spacing: -0.05em; }
  .dc-progress-value span { display: block; margin-top: 0.06em; font-size: calc(var(--dc-radial-size) * 0.095); }
  .dc-progress-bar { display: none; }
}
/* No child combinators: Syncer freezes this CSS into published Markdown and
   that path escapes ">" to "&gt;", silently killing any rule that uses one.
   The fills reveal by scaling, not by animating width: the segment widths are
   inline percentages, and scaleX(0->1) with a left origin lands on exactly that
   inline width while staying on the compositor.
   --ease-out, never an overshooting curve: the track is overflow:hidden, so one that
   overshoots would clip a near-full bar flat at 100% and then visibly retreat to
   its real value, which reads as a bug. All stacked segments share one
   easing and one delay so their z-ordered boundaries stay put every frame. */
@keyframes dc-topic-bar-fill { from { transform: scaleX(0); } }
.dc-topic-bar-track span { transform-origin: left center; animation: dc-topic-bar-fill var(--dur-3, 220ms) var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards; }
/* Needed on its own: this file's CSS is inlined per-page and custom.scss is not
   loaded at all inside Obsidian, so the --dur-* collapse cannot reach here. */
@media (prefers-reduced-motion: reduce) { .dc-topic-bar-track span, .dc-progress-ring-fill, .dc-progress-hero { animation: none; } }
@container dc-home (min-width: 28rem) {
  .dc-topic-grid { grid-template-columns: repeat(12, minmax(0, 1fr)); }
  ${tileRules(6)}
}
@container dc-home (min-width: 42rem) {
  ${tileRules(4)}
}
@container dc-home (min-width: 62rem) { ${tileRules(3)} }
`;

  return (
    <div class="dc-topic-dashboard" style={{ marginTop: "1.5rem" }}>
      <style dangerouslySetInnerHTML={{ __html: squashCss(CARD_CSS + CSS) }} />
      <section class="db-card dc-progress-hero" aria-labelledby="dc-progress-title">
        <div class="db-card-body">
          <div class="dc-progress-copy">
            <p class="dc-progress-eyebrow">Note development</p>
            <div class="dc-progress-summary">
              <p class="dc-progress-title" id="dc-progress-title" role="heading" aria-level="2">{plural(oTotal, "note")} across {plural(cards.length, "topic")}</p>
              <span class="dc-progress-mobile-value" aria-hidden="true">{oPct}%</span>
            </div>
            <ul class="dc-progress-statuses" aria-label="Note development totals">
              {stagesFor(oByStatus).map((seg) => (
                <li>
                  <i aria-hidden="true" style={swatch(seg)} />
                  <strong>{oByStatus[seg.key] ?? 0}</strong> {seg.label}
                </li>
              ))}
            </ul>
          </div>
          <div class="dc-progress-visual" role="img" aria-label={`${oPct}% overall note development`}>
            <div class="dc-progress-ring" aria-hidden="true">
              {overallFills.slice().reverse().map(({ seg, percent }, i) => (
                <span class="dc-progress-ring-fill" style={{ "--dc-progress-color": statusColor(seg), "--dc-progress-fill": String(percent) }}>
                  {i === 0 && percent < 100 ? <span class="dc-progress-ring-tip" /> : null}
                </span>
              ))}
            </div>
            <span class="dc-progress-value"><strong>{oPct}%</strong><span>Progress</span></span>
            <div class="dc-topic-bar dc-progress-bar" aria-hidden="true"><div class="dc-topic-bar-track">{segments(overallFills)}</div></div>
          </div>
        </div>
      </section>
      <div class="dc-topic-grid">
        {cards.map((c, index) => (
          <div class={`db-card dc-topic-card tile-${index}`} style={{ "--card-accent": c.rgb, "--topic-rgb": c.rgb }}>
            <div class="db-card-body">
              <div class="dc-topic-title">
                <span class="dc-topic-chip" dangerouslySetInnerHTML={{ __html: c.iconSvg }} />
                <span class="db-card-title">{c.title}</span>
              </div>
              {c.summary ? <p class="dc-topic-summary">{c.summary}</p> : null}
              <div class="dc-topic-spacer" />
              <div class="dc-topic-foot">
                <span>{plural(c.total, "note")}</span>
                <div class="dc-topic-bar" role="img" aria-label={progressLabel(c.pct, c.byStatus)}><div class="dc-topic-bar-track">{segments(steppedFills(c.byStatus, c.total, c.points))}</div></div>
                <strong>{c.pct}%</strong>
              </div>
            </div>
            <span class="db-card-hit"><dc.Link link={c.fn.$link} /></span>
          </div>
        ))}
        {questions ? (
          <div class="db-card dc-topic-card dc-questions-card">
            <div class="db-card-body">
              <div class="dc-topic-title">
                <span class="dc-topic-chip" dangerouslySetInnerHTML={{ __html: icon(questions.value("icon")) }} />
                <span class="db-card-title">{firstString(questions.value("title")) || questions.$name}</span>
              </div>
              <p class="dc-topic-summary">Interview and review questions grouped by topic, each linked to the note that explains the mechanism behind the answer.</p>
            </div>
            <span class="db-card-hit"><dc.Link link={questions.$link} /></span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
```
