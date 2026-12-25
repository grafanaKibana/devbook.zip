---
topic: [AI & ML]
subtopic: [LLM]
level: ["3"]
priority: Medium
status: New
publish: true
qard-deck: "AI & ML"
qard-topic: "LLM/Agents/Workflow Patterns"
flashcard_uid: "27b2b0a4"
created: "2026-07-13T19:23:03.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-13T19:05:02.499Z"
---

Five workflow patterns cover the space between one [[Home/AI & ML/LLM/Agents/Agents|augmented LLM]] call and an autonomous loop. Application code still owns the outer control flow. The model handles bounded decisions inside it. This middle of the [[Home/AI & ML/LLM/Agents/Agents|agentic]] spectrum is usually easier to test and operate because the allowed paths remain visible.

The patterns differ in where the next step is chosen. Prompt chaining fixes every stage in code. Routing chooses among predefined branches. Parallelization fixes the work but runs it concurrently. Orchestrator-workers lets a model decide the decomposition at runtime, while evaluator-optimizer adds a feedback loop. The smallest pattern that solves the task is normally the most reliable one.

## Prompt Chaining

```mermaid
flowchart LR
    In[Input] --> S1[Step 1 LLM] --> G1{Gate} --> S2[Step 2 LLM] --> G2{Gate} --> Out[Output]
```

Prompt chaining passes one model output into the next fixed stage. Programmatic gates between calls reject a bad intermediate result before it contaminates later work.

It fits tasks with a stable sequence, such as drafting an outline, validating required sections, and expanding the accepted outline. Chaining adds latency, so it earns its place only when narrower calls or early gates improve reliability.

## Routing

```mermaid
flowchart LR
    In[Input] --> R[Router LLM]
    R --> P1[Prompt or Model A]
    R --> P2[Prompt or Model B]
    R --> P3[Prompt or Model C]
```

Routing classifies the input and sends it to one predefined path. Each branch can use a different prompt, tool set, or model. A refund path can become stricter without changing general question answering. Applying the same decision to model choice produces [[Home/AI & ML/LLM/Model Selection and Routing|model routing]].

It fits distinct categories with different handling. General questions might use a small model, technical cases a larger one, and refunds a constrained workflow with explicit policy checks. The router now becomes a failure boundary: a perfect specialist cannot recover a request sent to the wrong branch.

## Parallelization

```mermaid
flowchart LR
    In[Input] --> A[LLM Call A] & B[LLM Call B] & C[LLM Call C]
    A --> Agg[Aggregator]
    B --> Agg
    C --> Agg
    Agg --> Out[Output]
```

Parallelization starts several model calls together and combines their outputs. Sectioning assigns independent pieces of work to different calls. Voting runs the same decision more than once and aggregates the answers.

It reduces wall-clock time when subtasks are independent, for example separate code-review concerns. Voting can reduce variance when disagreement is meaningful. Both variants spend more tokens, and sectioning fails when workers silently depend on shared intermediate state.

## Orchestrator-Workers

```mermaid
flowchart LR
    In[Input] --> O[Orchestrator LLM]
    O --> W1[Worker 1] & W2[Worker 2] & W3[Worker 3]
    W1 --> S[Synthesize]
    W2 --> S
    W3 --> S
    S --> Out[Output]
```

An orchestrator reads the task, decides how to decompose it, delegates the pieces, and synthesizes the results. The worker count and assignments do not exist until runtime. That is the boundary from parallelization, where application code defines every branch in advance.

Anthropic reports this design in its Research system: a lead agent starts three to five subagents in parallel and improved an internal research evaluation by 90.2% over a single-agent setup. The number belongs to that system and evaluation, not to the pattern in general. Runtime decomposition makes orchestrator-workers useful for complex coding or research, and it is the simplest pattern here that crosses into [[Multi-Agentic Systems]].

## Evaluator-Optimizer

```mermaid
flowchart LR
    In[Input] --> G[Generator LLM]
    G --> D[Draft]
    D --> E[Evaluator LLM]
    E -->|Revise| G
    E -->|Accepted| Out[Final Output]
```

One model produces a draft and another evaluates it against explicit criteria. Rejected drafts return to the generator with feedback. Approval or an iteration cap ends the loop.

This pattern fits work where feedback improves the output and the evaluator can recognize improvement. Code review and policy checking often qualify. A vague rubric produces a confident loop with no stable stopping condition, so both criteria and the cap are part of the design.

# Questions

<!-- qard-id: 6d82467a-87cc-4efd-b831-9eeab32bdbc5 -->
> [!qard]- How do the five LLM workflow patterns differ?
> The five patterns differ in who decides what happens next. In prompt chaining and parallelization, code decides everything in advance. In routing, a classifier picks one of the prepared branches. In orchestrator-workers, a model plans the subtasks, and in evaluator-optimizer, a model decides whether to repeat the work.
>
> | Pattern | How the next step is chosen | Example |
> |---|---|---|
> | Prompt chaining | Code runs the steps in a fixed order and can stop after a failed check. | Write an outline, check it, then write the document. |
> | Routing | A classifier, often an LLM, picks one prepared branch. | Send a refund request to the refund process. |
> | Parallelization | Code starts a fixed set of calls together. | Review code for security and performance at the same time. |
> | Orchestrator-workers | A model splits the task differently for each input, then combines the results. | Work out which files a feature affects and assign the changes. |
> | Evaluator-optimizer | A separate model call accepts the draft or returns it with feedback. | Translate a text, review it and revise it. |
>
> Parallelization can also run the same task several times and combine the answers by voting. Evaluator-optimizer needs clear acceptance criteria and a maximum number of rounds, because otherwise the loop may never end.
>
> The more a model decides, the harder it is to predict the cost and reproduce a failure. The simplest pattern that fits the task is therefore usually the best choice.
>
> [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

<!-- qard-id: c1c8ac97-e367-45a7-9727-9a1da6e9a126 -->
> [!qard]- Why is orchestrator-workers harder to operate than parallelization?
> Orchestrator-workers is harder to operate because a model decides how to split the work and how to combine the results during each run, while in parallelization code defines both in advance. The plan therefore cannot be reviewed or tested before the run starts.
>
> For example, a parallel code review always starts the same three calls: security, performance and style. An orchestrator that is asked to add a feature may create two workers for one request and six for another.
>
> This causes three practical problems:
>
> - **Cost is harder to predict**, because the number of workers and calls changes from run to run.
> - **Testing covers less**, because the model can miss a subtask or give two workers the same one, and this may happen only for some inputs.
> - **Failures are harder to explain**, because the cause can be the split, one worker or the way the results were combined. The trace has to record all three.
>
> Parallelization is not fully predictable either, because its workers are also model calls and their answers can vary. Its structure stays the same, however, so there is less to investigate.
>
> The extra difficulty is worth accepting when the subtasks depend on the input and cannot be listed in advance.
>
> [Building Effective AI Agents](https://www.anthropic.com/engineering/building-effective-agents)

# References

- [Patterns for Basic Agent Workflows — cookbook (Anthropic)](https://platform.claude.com/cookbook/patterns-agents-basic-workflows)
