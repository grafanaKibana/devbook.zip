---
title: Interview Questions
tags: [FolderNote, MetricsIgnore]
publish: true
icon: circle-help
created: "2026-02-10T01:40:47.000Z"
modified: "2026-11-29T22:13:21.390Z"
published: "2026-07-05T17:03:01.458Z"
---

A topic-grouped index of interview and review questions across .NET, computer science, architecture, AI, data, networks, security, and engineering practice. Each answer links back to the note that establishes the underlying mechanism and tradeoffs.

```datacorejsx
// Questions index — Datacore port of the former DataviewJS aggregation (issue #69).
// Walks every note under this folder, pulls out Question/Qard callouts, and
// presents one selected topic or subtopic at a time. Root topic order comes from
// FolderNote frontmatter, matching the Home dashboard; Tabsdown owns the tabs.
//
// Loading is parallel + progressive: the ~300 note reads run through a bounded
// worker pool, and partial results are flushed into the view in batches. Stable
// per-callout keys let Preact reuse already-rendered callouts. The chosen scope
// remains in state while an index refresh rebuilds the tree.
// Every topic's questions render during this initial scan; selection only hides
// existing panels and sections, so topic switches never start another read.
//
// The `dc-questions-index` wrapper class is a deliberate strip-target: on the
// published Quartz site this page is rendered by the QuestionsIndex component
// (fed by the question-collector transformer), so SyncerFixups removes this
// block's frozen output by that class to avoid a double render. In Obsidian the
// class is inert.
// Tabsdown moves its panels. Restore them before Preact patches this subtree,
// then mount again without leaving Datacore's Markdown rendering context.
class QuestionTopics extends dc.preact.Component {
  host = dc.preact.createRef();
  controller = null;
  focusedTopic = null;

  plugin() {
    return dc.app.plugins?.getPlugin("tabsdown");
  }

  mount() {
    const host = this.host.current;
    const plugin = this.plugin();
    if (!host || typeof plugin?.mountTabs !== "function") return;
    this.controller = plugin.mountTabs(host, {
      label: "Question topics",
      selection: this.props.selection,
      tabs: this.props.topics.map((topic) => ({
        id: topic.name,
        label: topic.label,
        panel: Array.from(host.children).find((panel) => panel.dataset.topic === topic.name),
      })),
      onSelectionChange: (selection, previous) => {
        if (selection === null) this.controller.setSelection(previous);
        else this.props.onSelect(selection);
      },
    });
    Array.from(host.children).find((child) => child.classList?.contains("tabsdown"))?.classList.add("tabsdown--personality-underline");
    host.querySelectorAll(".tabsdown__tab").forEach((tab, index) => {
      const topic = this.props.topics[index];
      tab.dataset.count = topic?.count ?? "";
      if (topic?.name === this.props.selection) this.reveal(tab);
    });
    if (this.focusedTopic) {
      const index = this.props.topics.findIndex((topic) => topic.name === this.focusedTopic);
      host.querySelectorAll(".tabsdown__tab")[index]?.focus();
      this.focusedTopic = null;
    }
  }

  // scrollIntoView would also scroll the page back up to the tabs.
  reveal(tab) {
    const strip = tab.parentElement;
    const visible = strip.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (box.left >= visible.left && box.right <= visible.right) return;
    strip.scrollLeft += box.left - visible.left - (visible.width - box.width) / 2;
  }

  componentDidMount() {
    this.mount();
  }

  componentWillUpdate() {
    const host = this.host.current;
    const active = host.getRootNode().activeElement ?? host.ownerDocument.activeElement;
    const index = Array.from(host.querySelectorAll(".tabsdown__tab")).indexOf(active);
    this.focusedTopic = this.props.topics[index]?.name ?? null;
    this.controller?.destroy();
    this.controller = null;
  }

  componentDidUpdate() {
    this.mount();
  }

  componentWillUnmount() {
    this.controller?.destroy();
    this.controller = null;
  }

  render({ children }) {
    return (
      <div class="dc-qi-tabs" ref={this.host}>
        {typeof this.plugin()?.mountTabs !== "function" ? (
          <p class="dc-qi-empty">Enable Tabsdown to switch topics.</p>
        ) : null}
        {children}
      </div>
    );
  }
}

return function QuestionsIndex() {
  const currentPath = dc.useCurrentPath();
  const ROOT = currentPath.includes("/")
    ? currentPath.slice(0, currentPath.lastIndexOf("/"))
    : "";

  const pages = dc.useQuery(`@page and path("${ROOT}")`);
  const indexRevision = dc.useIndexUpdates();
  const treeRef = dc.useRef({ children: {}, items: [] });
  const [version, setVersion] = dc.useState(0);
  const [done, setDone] = dc.useState(false);
  const [selectedTopic, setSelectedTopic] = dc.useState("");
  const [selectedPath, setSelectedPath] = dc.useState("");
  const scopeId = dc.useRef(`dc-qi-subtopic-${crypto.randomUUID()}`).current;

  const firstString = (value) =>
    Array.isArray(value)
      ? value.length ? String(value[0]).trim() : ""
      : value == null ? "" : String(value).trim();
  const hasTag = (page, tag) =>
    (page.$tags ?? []).some((value) => String(value).replace(/^#/, "") === tag);
  const countItems = (node) => {
    let count = node?.items?.length ?? 0;
    for (const child of Object.values(node?.children ?? {})) count += countItems(child);
    return count;
  };
  const sortedKeys = (object) =>
    Object.keys(object ?? {}).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  const nodeAt = (tree, path) => {
    let node = tree;
    for (const part of path.split("/").filter(Boolean)) {
      node = node?.children?.[part];
      if (!node) return null;
    }
    return node;
  };
  const isQuestionCalloutHeader = (line) => {
    const match = /^>\s*\[!([^\]]+)\](?:[+-])?(?:\s|$)/i.exec(line);
    if (!match) return false;
    const type = match[1].trim().toLowerCase();
    return type === "question" || type === "qard";
  };
  const matchingInlineCodeEnd = (line, start, length) => {
    let cursor = start + length;
    while (cursor < line.length) {
      const candidate = line.indexOf("`", cursor);
      if (candidate < 0) return -1;
      let end = candidate;
      while (line[end] === "`") end++;
      if (end - candidate === length) return end;
      cursor = end;
    }
    return -1;
  };
  const visibleLine = (line, state) => {
    const structural = line.replace(/^>\s?/, "").trimStart();
    if (state.fence) {
      const closing = /^(`{3,}|~{3,})(.*)$/.exec(structural);
      if (
        closing &&
        closing[1][0] === state.fence.marker &&
        closing[1].length >= state.fence.length &&
        closing[2].trim() === ""
      ) {
        state.fence = null;
      }
      return "";
    }
    if (!state.htmlComment && !state.obsidianComment) {
      const opening = /^(`{3,}|~{3,})(.*)$/.exec(structural);
      if (opening && (opening[1][0] === "~" || !opening[2].includes("`"))) {
        state.fence = { marker: opening[1][0], length: opening[1].length };
        return "";
      }
    }

    let visible = "";
    let cursor = 0;
    while (cursor < line.length) {
      if (state.htmlComment) {
        const end = line.indexOf("-->", cursor);
        if (end < 0) return visible;
        state.htmlComment = false;
        cursor = end + 3;
        continue;
      }
      if (state.obsidianComment) {
        const end = line.indexOf("%%", cursor);
        if (end < 0) return visible;
        state.obsidianComment = false;
        cursor = end + 2;
        continue;
      }
      if (line.startsWith("<!--", cursor)) {
        state.htmlComment = true;
        cursor += 4;
        continue;
      }
      if (line.startsWith("%%", cursor)) {
        state.obsidianComment = true;
        cursor += 2;
        continue;
      }
      if (line[cursor] === "`") {
        let runEnd = cursor;
        while (line[runEnd] === "`") runEnd++;
        const end = matchingInlineCodeEnd(line, cursor, runEnd - cursor);
        if (end >= 0) {
          visible += line.slice(cursor, end);
          cursor = end;
          continue;
        }
        visible += line.slice(cursor, runEnd);
        cursor = runEnd;
        continue;
      }
      visible += line[cursor];
      cursor++;
    }

    return visible;
  };
  const questionCallouts = (content) => {
    const lines = content.split("\n");
    const callouts = [];
    const state = { fence: null, obsidianComment: false, htmlComment: false };

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const visible = visibleLine(line, state);
      if (!isQuestionCalloutHeader(line) || !isQuestionCalloutHeader(visible)) continue;
      let block = line;
      let next = index + 1;
      while (next < lines.length && /^>/.test(lines[next])) {
        if (
          !state.fence && !state.obsidianComment && !state.htmlComment &&
          isQuestionCalloutHeader(lines[next])
        ) break;
        block += "\n" + lines[next];
        visibleLine(lines[next], state);
        next++;
      }
      callouts.push(block);
      index = next - 1;
    }
    return callouts;
  };

  const topicHubs = pages
    .filter((page) => {
      if (!hasTag(page, "FolderNote") || hasTag(page, "MetricsIgnore")) return false;
      return page.$path.slice(ROOT.length + 1).split("/").length === 2;
    })
    .sort((a, b) => {
      const orderA = Number(firstString(a.value("order")) || Number.MAX_SAFE_INTEGER);
      const orderB = Number(firstString(b.value("order")) || Number.MAX_SAFE_INTEGER);
      return orderA - orderB || a.$name.localeCompare(b.$name);
    })
    .map((page) => {
      const dir = page.$path.slice(0, page.$path.lastIndexOf("/"));
      return {
        name: dir.slice(ROOT.length + 1),
        label: page.$name,
      };
    });
  const topicSignature = topicHubs.map((topic) => topic.name).join("|");

  dc.useEffect(() => {
    let cancelled = false;
    setDone(false);

    // Keep the previous tree visible until the first new batch arrives.
    const root = { children: {}, items: [] };
    const targets = pages.filter(
      (page) => page.$path.split("/").pop().replace(/\.md$/, "") !== "Questions",
    );

    const insert = (path, name, callouts) => {
      const folder = path.slice(0, path.lastIndexOf("/"));
      const parts = folder
        .replace(new RegExp("^" + ROOT + "/?"), "")
        .split("/")
        .filter(Boolean);
      let node = root;
      for (const key of parts) {
        if (!node.children[key]) node.children[key] = { children: {}, items: [] };
        node = node.children[key];
      }
      callouts.forEach((block, index) =>
        node.items.push({ block, source: name, path, id: `${path}#${index}` }),
      );
    };

    const flush = () => {
      if (cancelled) return;
      treeRef.current = root;
      setVersion((current) => current + 1);
    };

    (async () => {
      const CONCURRENCY = 24;
      const FLUSH_EVERY = 24;
      let cursor = 0;
      let processed = 0;

      const worker = async () => {
        while (!cancelled && cursor < targets.length) {
          const path = targets[cursor++].$path;
          const name = path.split("/").pop().replace(/\.md$/, "");
          const file = dc.app.vault.getAbstractFileByPath(path);
          if (file) {
            try {
              const content = await dc.app.vault.cachedRead(file);
              if (content) {
                const callouts = questionCallouts(content);
                if (callouts.length) insert(path, name, callouts);
              }
            } catch (error) {
              // Keep the rest of the index usable when one file cannot be read.
            }
          }
          processed++;
          if (processed % FLUSH_EVERY === 0) flush();
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker),
      );
      flush();
      if (!cancelled) setDone(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [indexRevision, currentPath, ROOT]);

  const tree = treeRef.current;
  const validTopic = topicHubs.some((topic) => topic.name === selectedTopic);
  const effectiveTopic = validTopic ? selectedTopic : topicHubs[0]?.name ?? "";

  // A nested selection can be absent during a progressive rebuild. Keep it in
  // state until loading finishes, then fall back only if it truly disappeared.
  dc.useEffect(() => {
    if (!topicHubs.length) return;
    if (!validTopic) {
      const fallback = topicHubs[0].name;
      setSelectedTopic(fallback);
      setSelectedPath(fallback);
      return;
    }
    if (done && selectedPath && !nodeAt(treeRef.current, selectedPath)) {
      setSelectedPath(selectedTopic);
    }
  }, [done, indexRevision, version, selectedTopic, selectedPath, topicSignature]);

  const sortedItems = (items) => [...items].sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true }) || a.id.localeCompare(b.id),
  );
  const renderGroups = (items) => {
    const groups = new Map();
    for (const item of sortedItems(items)) {
      if (!groups.has(item.path)) groups.set(item.path, []);
      groups.get(item.path).push(item);
    }
    return [...groups.entries()].map(([path, group]) => (
      <div class="dc-qi-group" key={path}>
        <div class="dc-qi-source">
          <dc.Markdown
            content={`[${group[0].source}](${encodeURI(path)})`}
            inline={false}
            sourcePath={currentPath}
          />
        </div>
        {group.map((item) => (
          <div class="dc-qi-question" key={item.id}>
            <dc.Markdown content={item.block} inline={false} sourcePath={currentPath} />
          </div>
        ))}
      </div>
    ));
  };
  const renderSections = (node, path, scopePath) => {
    const depth = path.split("/").length - scopePath.split("/").length;
    const Heading = `h${Math.min(2 + Math.max(1, depth), 6)}`;
    const output = [
      <section
        class="dc-qi-section"
        key={path}
        data-scope={path}
        hidden={path !== scopePath && !path.startsWith(`${scopePath}/`)}
      >
        {path !== scopePath ? (
          <Heading>
            {path.slice(scopePath.length + 1).split("/").slice(0, -1).map((parent) => (
              <span class="dc-qi-crumb" key={parent}>{parent}</span>
            ))}
            {path.split("/").pop()}
          </Heading>
        ) : null}
        {renderGroups(node.items)}
      </section>,
    ];
    for (const key of sortedKeys(node.children)) {
      output.push(...renderSections(node.children[key], `${path}/${key}`, scopePath));
    }
    return output;
  };

  const renderTopic = (topic) => {
    const topicNode = tree.children[topic.name] ?? { children: {}, items: [] };
    const requestedPath = topic.name === effectiveTopic &&
      (selectedPath === topic.name || selectedPath.startsWith(`${topic.name}/`))
      ? selectedPath : topic.name;
    const requestedNode = nodeAt(tree, requestedPath);
    const scopePath = requestedNode ? requestedPath : topic.name;
    const scopeCount = countItems(requestedNode ?? topicNode);
    const scopeLabel = scopePath.split("/").join(" / ");
    const isDeepScope = scopePath !== topic.name;
    const selectId = `${scopeId}-${encodeURIComponent(topic.name)}`;
    const options = [{ value: topic.name, label: "All subtopics", count: countItems(topicNode) }];
    const collectOptions = (node, ancestors) => {
      for (const key of sortedKeys(node.children)) {
        const child = node.children[key];
        const path = [...ancestors, key];
        options.push({ value: [topic.name, ...path].join("/"), label: path.join(" / "), count: countItems(child) });
        collectOptions(child, path);
      }
    };
    collectOptions(topicNode, []);

    return (
      <section class="dc-qi-topic-panel" key={topic.name} data-topic={topic.name} hidden={topic.name !== effectiveTopic}>
        <section class="dc-qi-results" aria-label={`${scopeLabel} questions`}>
          <div class="dc-qi-head">
            <h2>{scopePath.split("/").pop()}</h2>
            <select
              id={selectId}
              aria-label="Subtopic"
              value={scopePath}
              onChange={(event) => setSelectedPath(event.currentTarget.value)}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>{option.label} ({option.count})</option>
              ))}
            </select>
          </div>
          {isDeepScope ? <p class="dc-qi-path">{scopeLabel}</p> : null}
          {!done && countItems(tree) === 0 ? (
            <p class="dc-qi-loading">Loading questions…</p>
          ) : scopeCount === 0 ? (
            <p class="dc-qi-empty">No questions in this topic yet.</p>
          ) : null}
          {renderSections(topicNode, topic.name, scopePath)}
        </section>
      </section>
    );
  };

  if (!topicHubs.length) {
    return (
      <div class="dc-questions-index">
        <p class="dc-qi-empty">No topic folders are available.</p>
      </div>
    );
  }

  return (
    <div class="dc-questions-index" aria-busy={done ? "false" : "true"}>
      <QuestionTopics
        topics={topicHubs.map((topic) => ({
          ...topic,
          count: countItems(tree.children[topic.name]),
        }))}
        selection={effectiveTopic}
        onSelect={(name) => {
          setSelectedTopic(name);
          setSelectedPath(name);
        }}
      >
        {topicHubs.map(renderTopic)}
      </QuestionTopics>
    </div>
  );
}
```
