---
topic: [AI & ML]
subtopic: [LLM]
tags: [FolderNote]
publish: true
level: ["3"]
status: New
priority: High
qard-deck: "AI & ML"
qard-topic: "LLM/Agents/Agents"
flashcard_uid: "ef9c99bb"
created: "2026-02-10T16:03:55.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:28:37.403Z"
---

An agentic system gives an LLM control over part of a workflow: calling tools, making decisions, or directing other LLMs. The term "agent" is used loosely, so system design starts with one practical boundary:

- **Workflows** are systems where LLMs and tools are orchestrated through predefined code paths. The developer controls the sequence. The LLM handles individual steps.
- **Agents** are systems where the LLM dynamically directs its own process and tool usage, deciding what to do next based on results so far.

The simplest design that meets the need is usually the better choice. A single LLM call with good prompting and retrieval is the simplest starting point. Workflow orchestration belongs next, once a single call falls short. Autonomous agents earn their extra complexity only when the task is genuinely open-ended and unpredictable.

An agent joins the four steering disciplines of the [[Home/AI & ML/LLM/LLM|engineering ladder]]: precise instructions ([[Home/AI & ML/LLM/Prompt Engineering/Prompt Engineering|Prompt Engineering]]), a curated window ([[Home/AI & ML/LLM/Context Engineering/Context Engineering|Context Engineering]]), a capability surface ([[Home/AI & ML/LLM/Harness Engineering/Harness Engineering|Harness Engineering]] — [[Tool Design]] and [[Model Context Protocol|MCP]]), and a controlled runtime ([[Home/AI & ML/LLM/Loop Engineering/Loop Engineering|Loop Engineering]] — the [[Agent Loop]] and [[Multi-Agentic Systems|multi-agent topologies]]). The design question is how much control to place in code and how much to give the model. Measuring the result is [[Home/AI & ML/LLM/Agents/Evaluation/Evaluation|Agent Evaluation]].

```datacorejsx
const { FolderStructureMap } = await dc.require("Assets/components/devbook-folder-map.jsx");
return FolderStructureMap;
```

# The Augmented LLM

An augmented LLM can use retrieval, [[Tool Design|tools]], and memory. The model decides what to say or which tool to request. The surrounding harness builds the context, validates and runs tool calls, enforces operational limits, and carries selected state into later calls. [[Agent Loop]] follows that boundary across repeated decisions. This single-agent unit should work well before orchestration is added. Model choice, prompts, and clear tool contracts usually matter more than another control layer.

[[Model Context Protocol|Model Context Protocol (MCP)]] standardizes how an augmented LLM connects to external tools and data sources.

# Workflow Patterns

When one augmented LLM is not enough and full autonomy is excessive, five workflow patterns cover the middle ground: **prompt chaining**, **routing**, **parallelization**, **orchestrator-workers**, and **evaluator-optimizer**. The first pattern that fits is usually enough. Orchestrator-workers decides subtasks at runtime, making it a useful bridge into [[Multi-Agentic Systems]] for complex coding or research.

[[Home/AI & ML/LLM/Agents/Workflow Patterns|Workflow Patterns]] describes each pattern, its control flow, and the conditions that make it fit.

# Autonomous Agents

Autonomy fits tasks whose steps cannot be predicted and whose control flow cannot be expressed as a fixed workflow. The model uses tools in a loop: observe the latest result, choose an action, execute it, and repeat.

```mermaid
flowchart TD
    H[Human task] --> A[Agent plans next step]
    A --> T[Execute tool or action]
    T --> E[Observe result]
    E --> C{Task complete?}
    C -->|No| A
    C -->|Yes| R[Return result to human]
    E -->|Blocked| HI[Ask human for input]
    HI --> A
```

That flexibility costs more model calls and introduces compounding error. A small mistake can become the premise for every later step. Three design principles contain the risk:

1. **Simplicity** — the control loop stays small. Extra branches make failures harder to isolate.
2. **Transparency** — the runtime records decisions, tool calls, results, and validation outcomes. A useful trace shows where the run diverged without depending on hidden model reasoning.
3. **Tool quality** — tool descriptions, parameters, errors, and outputs form an API contract. Ambiguous tools produce ambiguous actions.

Agents work best when progress is observable. Tests constrain coding tasks, resolution criteria constrain support work, and cited evidence constrains research. Without a checkable success signal, the loop has no reliable way to distinguish progress from drift. Measuring task success, trajectory quality, tool-call correctness, and reliability across stochastic runs is [[Home/AI & ML/LLM/Agents/Evaluation/Evaluation|Agent Evaluation]].

For patterns on coordinating multiple agents, see [[Multi-Agentic Systems]].

# Memory Systems

Agent memory is durable state with explicit rules for storage and reuse. It is more than a transcript replayed on every turn or a vector index. Raw messages, tool calls, and results remain trace evidence. A promotion step chooses which observations become durable records, adds scope and provenance, and rejects unverified or duplicate entries. Later calls rebuild a bounded context from applicable rules, stable preferences, relevant memories, and recent state.

A useful design separates five kinds of record. This is an architectural choice, not a universal standard. The separation makes one problem visible: each kind of memory needs a different read path.

| Memory | Represents | Read path |
| --- | --- | --- |
| Policy | Authoritative constraints and procedures | Exact, exhaustive lookup |
| Preference | Stable user or tenant parameters | Exact, exhaustive lookup |
| Fact | Durable assertions with provenance | Scoped lexical, semantic, or hybrid retrieval |
| Episode | A completed task or reusable experience | Scoped retrieval over a compact summary |
| Trace | Raw execution and conversation events | Replay, audit, and extraction source |

Durable records need rules for status, supersession, retention, and deletion. When a record changes, derived indexes and caches must be invalidated. Embeddings are a rebuildable search projection over canonical content, not the only copy of a fact. Authorization scope must be checked before ranking. Relevance metadata cannot enforce access.

Memory systems usually repeat three operations: `record → recall → consolidate`. Consolidation turns raw observations into smaller durable records. Scheduled summaries are another form of derived state. Neither changes model weights or makes answers more accurate by itself. Promoted facts still need provenance, privacy controls, and evaluation.

# Questions

<!-- qard-id: ea50cefb-21a2-42d5-8eed-b2ddc02f1151 -->
> [!qard]- When is a workflow a better choice than an agent?
> A workflow is a better choice when the steps and branches can be defined in advance. Code then controls which paths are possible, and the model does the work inside each step or picks one of the prepared branches. An agent is worth its extra cost and risk only when the next step depends on results that nobody can predict.
>
> Processing an invoice is a typical workflow, because every invoice goes through the same steps: extract the fields, check the totals and send unclear cases to a person. Nothing is gained by letting a model choose that order.
>
> | Aspect | Workflow | Agent |
> |---|---|---|
> | Next step | Code follows a defined path. | The model decides from the results so far. |
> | Testing | Each path can be tested before release. | Two runs of the same task can take different routes. |
> | Cost | Easier to predict, because the possible calls are known. | Depends on how many calls the agent makes. |
> | Latency | Easier to estimate from the calls on each path. | Grows with each call the agent has to wait for. |
> | Errors | Code can check the result of each known step. | An early mistake can affect every later step. |
>
> The usual approach is to start with the simplest design that works. That means one well-written prompt first, then a workflow if one call is not enough, and an agent only when no fixed path can handle the task.
>
> [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

<!-- qard-id: 33550e71-28d8-4ee2-b8c5-28bc5fc1d793 -->
> [!qard]- How can errors compound during an autonomous agent run?
> Errors compound because each step builds on what earlier steps produced. An agent reasons over earlier observations, acts, and feeds the new result into its next decision. A wrong assumption or misread tool result therefore does not stay one bad output: it becomes the premise for later actions. For example, an agent that looks up the wrong order can then refund, email and log against that order, with every step consistent with the original mistake.
>
> [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) · [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

<!-- qard-id: f6a67188-4d13-48df-b393-da35198dd063 -->
> [!qard]- How can errors be kept from spreading during an agent run?
> Errors are kept from spreading by checking each important result before the agent builds on it, and by stopping the run when it is no longer making progress. This is needed because every step uses earlier results, so one wrong result can mislead all the steps after it.
>
> - **Checks:** code or tests verify a result before the next step uses it. For example, a support agent's refund goes through only after code confirms that the order belongs to the customer.
> - **Limits:** a maximum number of steps, a time limit or a budget ends a run that keeps going without finishing, so a mistake has a limited cost.
> - **A safe way out:** when a check fails or the agent is stuck, it stops with a report or asks a person instead of guessing.
> - **Traces:** a record of decisions, tool calls and results shows where the run first went wrong. A trace does not stop the error, but it makes the cause possible to find and fix.
>
> The checks and limits are enforced by the application, because the model could ignore the same rules written in a prompt. They lower the risk, but they do not guarantee a correct result.
>
> [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) · [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

<!-- qard-id: c989c5db-9cf9-4d2e-ae61-774921321d33 -->
> [!qard]- When is a task a good fit for an autonomous agent?
> A task is a good fit for an autonomous agent when the steps cannot be listed in advance, each result helps decide the next step, and success can still be checked.
>
> Fixing a bug in a codebase with good tests meets all three conditions:
>
> - **The path is unknown:** nobody can say beforehand which files must be read or how many attempts the fix will take.
> - **Results guide the next step:** an error message or a failing test tells the agent where to look next.
> - **Success can be checked:** the tests show whether the fix works, so the agent knows when to continue and when to stop.
>
> The last condition is the easiest to overlook. A goal such as "make the code better" gives the agent no way to tell progress from pointless changes, so it may stop too early or keep going without improving anything.
>
> A good fit also needs mistakes to be affordable, because the agent will sometimes take a wrong turn. It should work where actions can be undone, such as a separate branch, and have a limit on steps or cost. If the feedback arrives late, the run also needs a timeout and saved progress so that it can recover.
>
> [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

> [!qard]- What is the difference between short-term and long-term agent memory?
> Short-term memory holds what the agent needs in the current conversation or task, while long-term memory holds selected information that later conversations can use. The model itself does not remember earlier calls, so both kinds work only when the application puts the right content into the model's context.
>
> | Aspect | Short-term memory | Long-term memory |
> |---|---|---|
> | Content | Messages, tool results and progress of the current task. | Chosen facts, preferences and lessons from past tasks. |
> | Scope | One conversation. | Many conversations, usually of one user or project. |
> | How the model gets it | It is part of the context in each call. | The application searches the store, or the model requests a search through a tool, and only the relevant entries are added. |
> | Main problem | It outgrows the context window, so older parts are trimmed or summarized. | Entries become wrong or outdated, so they have to be updated and deleted. |
>
> For example, a travel assistant is told "make it one day later". Short-term memory tells the assistant which flight is meant. Long-term memory tells it, weeks later, that the user prefers aisle seats.
>
> The difference is the scope and not the storage. A conversation can also be saved in a database and resumed the next day, and it is still short-term memory.
>
> Long-term memory needs rules for what is worth saving, because storing everything makes the useful entries harder to find. Each entry also belongs to a user or team, and the application checks that before loading the entry, so that one user's data does not reach another.
>
> [LangChain: Memory overview](https://docs.langchain.com/oss/python/concepts/memory) · [Claude: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)

# References

- [Building Effective Agents (Anthropic Engineering)](https://www.anthropic.com/engineering/building-effective-agents)
- [Microsoft Agent Framework — Overview (Microsoft Learn)](https://learn.microsoft.com/en-us/agent-framework/overview/)
