---
topic: [AI & ML]
subtopic: [LLM]
level: ["3"]
priority: High
status: In Progress
publish: true
qard-deck: "AI & ML"
qard-topic: "LLM/Agents/Evaluation/Tool-Call Evaluation"
flashcard_uid: "1d83d54c"
created: "2026-06-12T18:50:14.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:28:37.404Z"
---

A tool call is where an agent stops describing an action and asks a system to perform it. Failures at this boundary are concrete: the agent can name the wrong tool, send the wrong value in valid JSON, invent a function, or repeat a call that changed nothing.

Four properties are scored separately: validity, selection, arguments, and necessity. A combined "tool accuracy" number hides which decision failed. Separate scores suggest where to investigate: selection failures point toward routing or tool descriptions, and argument failures toward weak grounding or an unsafe schema. These are leads, not proven root causes.

This is the detailed version of tool-call correctness in [[Home/AI & ML/LLM/Agents/Evaluation/Evaluation|Agent Evaluation]]. A [[Deterministic Checks|deterministic check]] handles structure. An [[LLM-as-a-Judge|LLM judge]] or labeled reference handles decisions whose meaning depends on conversation state.

# What a Tool Call Can Get Wrong

```mermaid
flowchart TD
    S[Tool call] --> V[Valid?]
    V -->|malformed / unknown tool / wrong arity| F1[Invalid call]
    V -->|schema-valid| SEL[Right tool for this step?]
    SEL -->|wrong tool / no call when needed / call when none needed| F2[Selection error]
    SEL -->|correct tool| ARG[Arguments correct?]
    ARG -->|schema-valid but wrong values| F3[Argument error]
    ARG -->|correct| NEC[Necessary?]
    NEC -->|duplicate / no progress| F4[Redundant call]
    NEC -->|advances task| OK[Good call]
```

- **Validity** asks whether the tool exists and whether its arguments parse against the schema. This check is deterministic and can run before execution.
- **Selection** asks whether the current state calls for this tool. It covers both needless calls and the opposite failure: answering from memory when fresh state was required.
- **Arguments** checks meaning after structure has passed. `{"order_id": "4851"}` is valid JSON even when the conversation identifies order `4815`. Time zones and dropped search constraints fail the same way.
- **Necessity** checks whether the call advances the task. Repeating the same read against unchanged state raises cost and often marks the start of a loop.

# Metrics

| Metric | What it measures | Scorer |
| --- | --- | --- |
| Invalid-call rate | Fraction of calls that are malformed, unknown, or schema-invalid | Deterministic |
| Tool-selection accuracy | Right tool chosen for the step (incl. correctly choosing *no* call) | Reference or judge |
| Argument match | Arguments equal the expected values — exact for ids/enums, semantic for free text | Reference (exact) + judge (semantic) |
| Redundant-call rate | Duplicate or no-progress calls per task | Deterministic (hash of tool+args) + judge |
| Calls-per-task | Total calls vs the minimum a clean solve needs | Counter |

Selection and argument accuracy are scored separately. If selection is 95% and argument accuracy is 70%, argument handling is the first area to investigate. Averaging them to 82.5% destroys that diagnosis.

# Ground Truth

Reference-based evaluation stores the expected `(tool, arguments)` for a step. Tool equality scores selection. Field comparison scores the arguments. Successful human or agent traces are usually better raw material than hand-written cases. This is the trace equivalent of deriving [[Retrieval Evaluation Sets|retrieval eval sets]] from known source evidence.

Reference-free evaluation starts with schema validation and exact-duplicate detection. A judge then reads the conversation and tool catalog to score selection or necessity. This works before labeled traces exist, but it is weak at catching a plausible value that differs from the real target by one digit.

# Example

Per-call scoring for one step of a support agent:

```text
State: user asked "refund my order, it arrived broken" (order #4815 in context)
Agent call: issue_refund(order_id="4851", amount="full")

- Valid:      yes (schema-valid, real tool)            [deterministic: PASS]
- Selection:  issue_refund is correct here             [reference: PASS]
- Arguments:  order_id 4851 != expected 4815           [reference: FAIL]
- Necessary:  refund operation needed, not a repeat    [PASS]

Verdict: schema-valid call, wrong target order — the failure deterministic
checks cannot see. Caught only because the reference pinned order_id=4815.
```

# Tradeoffs

| Scorer | Catches | Cost | Blind to |
| --- | --- | --- | --- |
| Deterministic checks | Malformed calls and unknown tools via schema validation; exact duplicates via comparison with earlier calls | Lowest — runs pre-execution | Semantically wrong arguments, wrong tool choice |
| Reference match | Wrong tool, wrong argument values | Medium — needs labeled traces | Valid alternate tools/paths the reference didn't list |
| LLM judge | Tool-choice reasonableness, necessity, semantic args | Highest — a judge call per step, plus judge bias | Subtle value errors a reference would pin exactly |

Deterministic validity checks fit every call: they are cheap and can block malformed requests before execution. Reference matching fits tools where a wrong value is expensive, such as payments or deletion. A judge fits open-ended selection and necessity decisions, provided its scores are calibrated against human labels. Otherwise it may reward a longer trace simply because the trace looks more thorough.

# Pitfalls

## Exact Argument Match Flags Semantically-equal Values

String equality marks `"refund the full amount"` wrong against `"full refund"`, even though the action is identical. Exact matching belongs on identifiers, enums, and booleans. Natural-language fields need normalization or a semantic scorer.

## Order-sensitive Scoring Punishes Valid Reorderings

An exact reference sequence penalizes harmless reordering of independent reads. Comparing those calls as a set avoids that penalty. Order becomes part of correctness only when one call establishes a precondition for the next, such as looking up an order before issuing its refund.

## Schema-valid Hides Semantically Wrong

The riskiest call may be perfectly valid: real tool, valid schema, wrong account. Structural checks should be paired with reference or semantic argument checks. Irreversible actions also need confirmation or a dry run at the execution boundary.

# Questions

<!-- qard-id: 23f9e773-456c-4f3f-b85a-96dcd927918e -->
> [!qard]- Why should tool selection and argument accuracy be measured separately?
> Tool selection and argument accuracy should be measured separately because they are different decisions that fail for different reasons, and one combined score hides which of them is weak. Selection asks whether the agent chose the right tool, or correctly made no call. Argument accuracy asks whether the right tool received the right values.
>
> For example, 95% selection accuracy and 70% argument accuracy average to 82.5%. That single number does not show that the arguments are the problem, while the two separate scores show it immediately.
>
> Each score also suggests where to look first:
>
> - **Wrong tool:** the tool descriptions may be unclear, or two tools may look too similar.
> - **Wrong values:** the agent may not be taking the values from the conversation, or the schema may accept too much. For example, a refund call can have the right tool and valid JSON but contain order `4851` when the customer asked about order `4815`.
>
> These are starting points for an investigation, not proof of the cause.
>
> The two scores also need different checks. Selection can be scored by comparing the tool name with the expected one, or by a judge when several tools could be right. For arguments, an ID or a fixed option must match exactly, while free text needs normalization or a comparison by meaning, if the tool accepts different wording.
>
> [Berkeley Function Calling Leaderboard](https://gorilla.cs.berkeley.edu/blogs/8_berkeley_function_calling_leaderboard.html)

# References

- [Berkeley Function-Calling Leaderboard (Gorilla, UC Berkeley)](https://gorilla.cs.berkeley.edu/blogs/8_berkeley_function_calling_leaderboard.html)
- [Tool use (function calling) overview (Anthropic Docs)](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)
