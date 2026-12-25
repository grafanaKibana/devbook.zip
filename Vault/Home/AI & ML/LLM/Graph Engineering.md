---
topic: [AI & ML]
subtopic: [LLM]
level: ["3"]
priority: Medium
status: In Progress
publish: true
qard-deck: "AI & ML"
qard-topic: "LLM/Graph Engineering"
flashcard_uid: "ef968013"
created: "2026-08-24T16:37:16.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-08-24T16:11:29.262Z"
---

Graph engineering is an emerging name for designing an agentic system as an executable graph: which units perform work, which transitions are legal, what state crosses each boundary, and where execution can stop, pause, or recover. The label is new; the mechanics come from established workflow engines, state machines, and graph-processing runtimes.

This is an **execution graph**, not a knowledge graph. GraphRAG and graph databases model relationships in data. An execution graph models control flow: what runs next and under which condition.

A graph places model judgment inside an application-owned structure. Known rules remain deterministic edges or code. Semantic decisions can remain model-driven inside a node or routing function. This constrains the possible paths without pretending that model output is deterministic.

The boundary with adjacent disciplines is responsibility, not a rigid hierarchy. [[Home/AI & ML/LLM/Prompt Engineering/Prompt Engineering|Prompt Engineering]] shapes one model request. [[Home/AI & ML/LLM/Context Engineering/Context Engineering|Context Engineering]] shapes what a node's model can see. [[Home/AI & ML/LLM/Harness Engineering/Harness Engineering|Harness Engineering]] supplies tools, permissions, and runtime policy. [[Home/AI & ML/LLM/Loop Engineering/Loop Engineering|Loop Engineering]] controls progress, verification, budgets, and termination across repeated work. Graph engineering composes those units into a larger topology. A loop is one possible directed cycle inside that graph.

# The Graph Contract

An executable graph has three core parts:

- **Nodes do work.** A node can be ordinary code, a tool call, one model call, a complete agent loop, or a nested graph. A graph is not necessarily multi-agent.
- **Edges route work.** A fixed edge always selects the same successor. A conditional edge inspects an outcome or current state. Dynamic routing can create a runtime-dependent fan-out, while a terminal edge ends the run.
- **State records progress.** Nodes read a defined state and return updates. The schema determines what crosses boundaries, and merge rules determine how concurrent updates combine.

![[Assets/Excalidraw/Graph Engineering.excalidraw|900|center]]

This topology fixes the high-level contract: research precedes writing, review is mandatory, and only an accepted draft may publish. The nodes can still contain different kinds of work. Research might be an agent with search tools, writing a single model call, review deterministic checks plus a model evaluator, and publishing ordinary code behind an authorization gate.

The same shapes recur across [[Home/AI & ML/LLM/Agents/Workflow Patterns|Workflow Patterns]]: sequences, routing, parallel branches, orchestrator-workers, and evaluator-optimizer loops. Graph engineering turns one of those shapes into explicit state, transition, synchronization, and recovery contracts.

## State and Merging

State is more than the conversation history. It may contain the request, gathered evidence, intermediate artifacts, validation results, retry counts, approvals, and the version of the workflow that owns the run. Model context is a projection of that state, not the whole state.

Each field needs an update rule. A scalar status may use last-write-wins. Parallel researchers may append findings. A reviewer verdict may replace an earlier verdict but must not silently erase the draft it evaluated. Frameworks express these rules differently: LangGraph uses reducers on state fields, while Microsoft Agent Framework exposes private and shared workflow state with superstep-based visibility. The portable requirement is explicit ownership, merge behavior, and visibility timing.

Transient dependencies such as model clients and database connections stay outside serialized state, and checkpointed run state stays separate from long-term memory shared across runs. Conflating them makes retention, privacy, and recovery behavior difficult to reason about.

# Execution and Recovery

Arrows describe topology, but the runtime decides when work becomes runnable and when its updates become visible.

LangGraph and Microsoft Agent Framework both document Pregel-inspired **supersteps**. Nodes or executors triggered in the same superstep run concurrently. A synchronization barrier waits for that group before the next superstep begins, then routes the resulting messages and state updates. This produces stable checkpoint boundaries and a consistent view of state, but a slow parallel branch can delay later work. Other graph runtimes may use different scheduling semantics; bulk-synchronous execution is a framework choice, not a property of graphs in general.

Cycles need the same safeguards as any [[Home/AI & ML/LLM/Loop Engineering/Agent Loop|Agent Loop]]: a checkable exit condition, an iteration or cost limit, an unrecoverable-error path, and an explicit result when the budget is exhausted. Drawing a back edge does not solve termination.

## Checkpoints and Human Input

A checkpoint persists enough execution state to resume a run after a failure or interruption. It enables long-running work, inspection, time-travel debugging, and human approval before a consequential action. It also changes the programming model.

When checkpointing is configured, the graph runtimes in LangGraph and Microsoft Agent Framework capture state at superstep boundaries. Recovery after a process restart also requires a durable checkpoint backend; in-memory storage survives only the current process. If execution stops inside work that was not committed, resuming may run that work again. Side effects therefore need an idempotent operation or atomic deduplication; a separate read-before-write check alone is insufficient. Sending an email, charging a card, or publishing a document cannot rely on the checkpoint to provide exactly-once behavior.

Human-in-the-loop control also needs a real resume protocol. The runtime persists state, records the pending request, waits without holding the model call open, validates the response, and resumes from an authorized continuation. An instruction such as “ask before publishing” is not equivalent to an interrupt enforced by the runtime.

Checkpoint storage is a trust boundary because it may contain prompts, tool results, approvals, and intermediate artifacts. Live runs also make graph changes a migration problem: renaming a node or changing a state field can strand an execution paused under the old definition.

# When a Graph Earns Its Cost

An explicit graph is useful when the work has structure worth enforcing:

- the allowed paths and approval gates must be inspectable or auditable;
- stages need different models, tools, permissions, or failure policies;
- independent work must fan out and later join;
- retry, revision, escalation, or human-review cycles need explicit bounds;
- a long-running process must pause, checkpoint, and recover;
- node or subgraph boundaries materially improve isolation and testing.

Ordinary code or one agent loop is usually better when the flow is a short sequence, a simple `if`, or one coherent task with a clear verifier. Open-ended research is another warning sign: if useful next steps cannot be anticipated, forcing them into many predefined nodes can make the graph fight the agent. Anthropic's practical distinction is useful here: workflows follow predefined code paths, while agents choose their own process. A system can use both by fixing policy-critical transitions and leaving discovery inside an agent node.

Complexity should be paid for by a real boundary. A node that adds no distinct tools, policy, parallelism, state ownership, recovery behavior, or test surface is probably just a function wearing a box in a diagram.

# Testing the Graph

Graph tests separate structural correctness from model quality:

1. **Topology validation** checks reachability, input/output type compatibility, duplicate or missing edges, bounded cycles, and at least one legal terminal path.
2. **Node and guard tests** cover routers, merge functions, policy gates, and deterministic transforms, which stay independently testable.
3. **Path and recovery tests** exercise acceptance, rejection, fan-out/fan-in, timeout, retry exhaustion, interruption, resume, and repeated side effects.
4. **Stochastic evaluation** measures final outputs, individual model decisions, and the path across nodes on a representative dataset. [[Home/AI & ML/LLM/Agents/Evaluation/Trajectory Evaluation|Trajectory Evaluation]] covers the last case.

Exact-path assertions fit compliance workflows where only one route is valid. Agentic work may have several correct routes, so tests should often check invariants: required evidence was gathered, a dangerous action passed approval, the retry budget held, and the terminal artifact passed its evaluator.

Production traces need node identity, edge decisions, state and workflow versions, latency, errors, retries, and checkpoint events. Sensitive state still follows the system's logging and retention policy; observability is not permission to record every prompt or tool result.

# Questions

<!-- qard-id: bf90539b-c090-4d3b-b48e-5219ddb070e3 -->
> [!qard]- What does an explicit execution graph define in an agent workflow?
> An explicit execution graph defines an agent workflow's control flow: the units of work, the transitions allowed between them and the state carried from step to step.
>
> - **Nodes** do the work. A node can be ordinary code, a tool call, one model call, a complete agent loop or a nested graph.
> - **Edges** route execution. A fixed edge always leads to the same successor, a conditional edge chooses the successor from an outcome or the current state, and a terminal edge ends the run.
> - **State** records progress. Nodes read defined state and return updates, and the runtime's merge rules decide how concurrent updates combine.
> 
> A loop can run inside one node or appear as a cycle across nodes. The graph models control flow, not relationships in data as a knowledge graph does. The framework decides when nodes run, when their updates become visible and where checkpoints are taken.
>
> Sources: [Microsoft Agent Framework: Workflows](https://learn.microsoft.com/en-us/agent-framework/journey/workflows) · [Microsoft Agent Framework: Checkpoints](https://learn.microsoft.com/en-us/agent-framework/workflows/checkpoints)

<!-- qard-id: ad089c51-706a-42b4-b12d-78e34c2f7e5e -->
> [!qard]- Why does an explicit graph not make an agentic system deterministic?
> An explicit graph fixes which paths are legal, not what happens along them. Fixed edges and deterministic guards make parts of the control flow repeatable, but other sources of variation remain:
>
> - **Model calls** inside nodes can return different outputs, and a model-driven routing decision can choose a different legal edge.
> - **External services and mutable inputs** can return different data on different runs.
> - **Concurrent work** can interleave differently from run to run.
> 
> The graph constrains the application's routing and makes it easier to inspect, but it does not guarantee repeatable results. Reproducing or debugging a run therefore depends on recording its inputs, state, node outputs and routing decisions.
>
> Sources: [Microsoft Agent Framework: Workflow edges](https://learn.microsoft.com/en-us/agent-framework/concepts/workflows/edges)

<!-- qard-id: c08da6b5-68fd-4421-a99e-9c001e20e156 -->
> [!qard]- Why does checkpointing require idempotent node design?
> Resuming from a checkpoint can run a node's work again, so any external side effect in that node must be safe to repeat. In Microsoft Agent Framework, checkpoints are taken when a superstep completes. Work done after the last saved checkpoint is not part of any saved state, so resuming can repeat it.
>
> 1. The checkpoint after superstep N is saved.
> 2. A node in superstep N+1 sends an email.
> 3. The process stops before the checkpoint after superstep N+1 is saved.
> 4. Resuming from the superstep N checkpoint runs the node again, and a second email is sent.
> 
> An idempotent operation prevents the duplicate. If the email service accepts an idempotency key, the node sends a key that identifies this one logical operation. The key stays the same on every retry or replay, so the service recognizes the repeat and does not send again. The key is built from checkpointed values, such as the run, the node and the loop iteration, rather than generated fresh inside the node, because a fresh value would differ on replay. A later send that is meant to happen, such as a reminder in a later iteration, gets a different key.
>
> When the side effect is itself a database write, atomic deduplication also works. A unique constraint on the operation's key makes a replayed insert fail instead of creating a second record. A separate check-then-write does not work, because the process can stop after the effect but before recording that it happened. Checkpointing provides resumable state, not exactly-once side effects.
>
> Sources: [Microsoft Agent Framework: Checkpoints](https://learn.microsoft.com/en-us/agent-framework/workflows/checkpoints) · [Amazon Builders' Library: Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)

> [!qard]- How does an agent graph pause for human approval and resume safely?
> An agent graph pauses by saving its state and stopping before the risky action, then resumes from that saved state when a valid decision arrives. The runtime has to enforce the pause, because a model can ignore an instruction such as "ask before sending".
>
> For an agent that sends an email:
>
> 1. **Prepare:** a node writes the exact text and recipient to approve.
> 2. **Pause:** the runtime saves a checkpoint in durable storage and records the pending request. No model call or process has to stay open, so the wait can last for days.
> 3. **Decide:** the application shows the email to a person, who approves or rejects it.
> 4. **Validate:** the application checks that this person may approve, that the request is still open and that the decision matches the saved email.
> 5. **Resume:** the runtime loads the checkpoint and follows the approved or rejected path.
>
> Resuming can repeat work. In LangGraph, for example, the paused node starts again from its beginning, so an email sent earlier in that node would be sent twice. Sending therefore belongs after the approval, preferably in its own node, with an idempotency key in case that node is retried.
>
> A long wait adds two risks. The data may have changed, so the action checks current data before it runs. The graph may also have changed, and a renamed node or state field can make the old checkpoint impossible to resume.
>
> Sources: [LangGraph: Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) · [Microsoft Agent Framework: Human-in-the-loop](https://learn.microsoft.com/en-us/agent-framework/workflows/human-in-the-loop)

# References

- [3 Years of Graph Engineering with LangGraph](https://www.langchain.com/blog/3-years-of-graph-engineering-with-langgraph)
- [Graph Engineering Guide (2026)](https://www.aibuilderclub.com/blog/graph-engineering-guide-2026)
- [LangGraph Graph API overview](https://docs.langchain.com/oss/python/langgraph/graph-api)
- [Microsoft Agent Framework workflow concepts](https://learn.microsoft.com/en-us/agent-framework/concepts/workflows/)
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- [State Chart XML (SCXML): State Machine Notation for Control Abstraction](https://www.w3.org/TR/scxml/)
- [Pregel: a system for large-scale graph processing](https://research.google/pubs/pregel-a-system-for-large-scale-graph-processing/)
