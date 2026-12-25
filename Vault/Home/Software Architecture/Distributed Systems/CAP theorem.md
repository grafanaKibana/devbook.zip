---
topic: [Software Architecture]
subtopic: [Distributed Systems]
level: ["2"]
priority: High
status: In Progress

publish: true
qard-deck: "Software Architecture"
qard-topic: "Distributed Systems/CAP theorem"
created: "2026-02-10T01:40:47.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.368Z"
---

CAP describes the choice forced by a network partition. A replicated data system can preserve **strong consistency** or guarantee a non-error response in finite time to every request received by a non-failing node, but it cannot guarantee both while the replicas cannot communicate.

A partition is a partial failure. Some nodes are still running and can receive requests, yet messages between groups are lost or delayed long enough that neither side can know the other's current state. CAP is therefore a way to define failure behavior for each operation: reject work whose correctness cannot be proved, or accept it and reconcile divergent state later.

# What CAP Actually Means

## Definitions in Operational Terms

- **Consistency (C):** every successful read observes the most recent successful write, as if one current value existed. Otherwise the operation returns an error. This is linearizability, not the constraint-preservation meaning of C in [[Home/Data Persistence/ACID]].
- **Availability (A):** Every request received by a non-failing node must receive a non-error response in finite time.
- **Partition tolerance (P):** consistency and availability guarantees are evaluated while the network may lose an arbitrary number of messages between nodes.

"Pick any two" is the wrong mental model for a replicated system. Once replicas communicate over a network, partitions are part of the failure model. During one, the actual choice is:

- preserve **C** by rejecting or delaying operations that cannot be coordinated.
- preserve **A** by responding from reachable state and accepting possible staleness or conflict.

Outside the partition window, the same system may provide both properties. CAP does not describe ordinary latency or steady-state availability.

# Why Consistency and Availability Diverge During a Partition

Consider two replicas, `R1` and `R2`, that serve the same key.

1. Client writes `x=5` to `R1`.
2. A network partition isolates `R1` from `R2`.
3. Another client reads from `R2`.

If `R2` answers, it may return the old value `x=4`. That preserves availability and breaks linearizability. If it waits for `R1` or refuses the read, it protects consistency by making this request path unavailable.

No local test can tell `R2` whether `R1` is unreachable or merely slow. Without communication, it cannot always answer and also prove that its value is current.

```mermaid
flowchart TD
    A[Replica groups cannot communicate] --> B{Request arrives}
    B --> C[CP path]
    B --> D[AP path]
    C --> E[Require quorum or leader confirmation]
    E --> F[If quorum unavailable then reject or timeout]
    F --> G[State remains strongly consistent]
    D --> H[Accept request on reachable replica]
    H --> I[Return possibly stale or conflicting value]
    I --> J[Reconcile later via repair or conflict resolution]
```

# CP Vs AP With Concrete Systems

## CP Behavior (Consistency First During a Partition)

Coordination services such as ZooKeeper or etcd commonly take this posture. Majority-quorum relational deployments can do the same for protected operations.

- A leader or quorum must confirm a protected write.
- A node without that confirmation rejects or delays the write.
- Linearizable reads may also require leader or quorum contact.

The system avoids split-brain writes, which is the right trade for locks and leader election. The isolated side stops serving some operations. Its rule is blunt: an unprovable write is rejected.

## AP Behavior (Availability First During a Partition)

The original Amazon Dynamo design is the standard example. Some Cassandra configurations and other multi-writer topologies can also accept work through reachable replicas.

- Reachable replicas accept a write without full coordination.
- Versions may diverge during the partition.
- Repair and conflict policy reconcile them later.

Traffic continues, but clients may observe stale data or the result of conflict resolution. Accepting the write is only half the design. The other half is a deterministic repair rule.

# CAP Is About Partition Time, Not Normal Time

A CP system can look consistent and available while its quorum is healthy. An AP system can also look fully current when replication is fast. CAP constrains the failure window, not the happy path. The useful design question is what each operation does when the network splits.

## Partition-time Choice and the False CA Option

| Partitioned operation | Preserve CAP consistency | Preserve CAP availability |
|---|---|---|
| `ReserveInventory` cannot reach a quorum | Reject or wait. Do not confirm an unprovable reservation | Accept locally and reconcile competing reservations later |
| `GetRecommendations` loses the fresh replica | Reject rather than return stale data | Return a reachable replica's stale result |

"CA" is not a third partition-time mode for replicated data. If both isolated sides answer, neither can learn the other's latest write or prove that its own value is current. A single-node database can be consistent and normally available while reachable, but there is no second replica to continue through a network split.

CAP availability is stricter than an uptime SLO. Every request to every non-failed node must receive a non-error response in finite time. A service may still meet `99.99%` monthly uptime while rejecting a small set of partitioned writes. Those operations are CP even though the service is not considered down by its operational dashboard.

# Normal-time Tradeoffs

CAP covers partition-time behavior. PACELC adds the ordinary case: after choosing availability or consistency under partition, a system still trades latency against consistency while the network is healthy. Database configuration affects both. Classify the operation and its selected consistency level instead of assigning one `CP` or `AP` label to a product.

| Operation | Correctness requirement | Reasonable posture |
| --- | --- | --- |
| Reserve inventory | Do not confirm overlapping reservations | Quorum or leader confirmation. Reject when safety cannot be proved |
| Read product recommendations | A stale result is acceptable | Read a nearby replica and repair asynchronously |
| Read own profile after update | The user should see their write | Session guarantee without global linearizability |
| Append a ledger entry | Preserve ordering and uniqueness | Strong write coordination, idempotency, and an authoritative store |

Product names do not settle these choices. SQL Server Availability Groups with synchronous commit favor consistency for protected writes, but failover mode and read routing change the behavior. Cosmos DB exposes several consistency levels. Cassandra quorum values and topology determine which replicas must overlap. Redis used as a cache often tolerates staleness because an authoritative database remains the source of truth. The architecture record needs the actual topology, quorum, read mode, region, and fallback policy.

In a multi-region profile service, a write can go to the primary region and return a session token. The next read carries that token, giving the same client read-your-writes without waiting for every region. Anonymous recommendation reads may use the nearest replica with a five-minute freshness budget. One product now makes two different consistency choices because the operations protect different things.

# Pitfalls

## Pitfall 1: Treating CAP as "Pick Two of Three"

This framing suggests that a replicated system can permanently choose C and A while ignoring P. The network makes that choice unavailable. State the partition policy instead: which operations reject work to preserve consistency, and which keep serving with a repair rule.

## Pitfall 2: Treating CAP Choice as System-wide and Static

An architecture labeled entirely `CP` or `AP` hides operation-level decisions. A ledger append and a recommendation read have different correctness budgets. Record the invariant and allowed stale window for each path.

## Pitfall 3: Ignoring Reconciliation Design in AP Paths

An AP write path without a conflict strategy merely postpones the failure. Duplicate orders or lost preference updates surface later, after both writes were acknowledged. Define the merge rule, [[Home/Software Architecture/Distributed Systems/Idempotency|idempotency keys]], version metadata, and repair telemetry before accepting partitioned writes.

# Questions

> [!qard]- What choice does the CAP theorem force during a network partition?
> During a network partition, the CAP theorem forces a replicated system to give up either consistency or availability. Consistency means that a read returns the latest successful write, and availability means that every request to a working node gets a non-error response. The system cannot keep both, because replicas that cannot exchange messages cannot know whether the other side has accepted a newer write.
>
> Suppose two groups of replicas lose contact while one item is left in stock, and a customer orders it on each side:
>
> - **Consistency first (CP):** a replica that cannot reach a quorum or the leader rejects the order or waits. The item is not sold twice, but that customer is not served, and waiting for the network to recover also counts as unavailable.
> - **Availability first (AP):** both sides accept the order, so the item is sold twice. The system then needs a rule for resolving the conflict after the network recovers.
>
> The choice can differ per operation. Reserving stock usually needs CP, while product recommendations can use AP because a stale list does little harm.
>
> The summary "pick two of three" is misleading because partitions happen whether or not the design allows for them. Replicated data therefore has to tolerate partitions, and the only real choice is between consistency and availability while one lasts.
>
> [Brewer's Conjecture and the Feasibility of Consistent, Available, Partition-Tolerant Web Services](https://doi.org/10.1145/564585.564601)

> [!qard]- What does PACELC add to the CAP theorem?
> PACELC adds the trade-off between latency and consistency that a replicated system faces when the network is healthy. CAP covers only the choice during a partition, but keeping replicas in agreement takes time even when they can all communicate.
>
> The name spells out both cases: if there is a **P**artition, choose **A**vailability or **C**onsistency, **E**lse choose **L**atency or **C**onsistency.
>
> - **Choosing consistency:** a write waits for other replicas to confirm it, and a read may have to contact the leader or a quorum. Across regions, that adds network round trips to each request.
> - **Choosing latency:** the nearest replica answers and changes are copied in the background, so a read can miss a recent write.
>
> The second choice often matters more in daily use, because it affects every request while partitions are rare. Like the first, it can differ per operation. A user who has just edited their profile should see the change, while a list of recommendations can be a few minutes old.
>
> [Consistency Tradeoffs in Modern Distributed Database System Design](https://www.cs.umd.edu/~abadi/papers/abadi-pacelc.pdf)

> [!qard]- What is eventual consistency?
> Eventual consistency means that copies of the same data may differ for a while after a write, but if no new writes arrive, all copies end up with the same latest value. Systems accept this delay because a write does not have to wait for every copy, which keeps the system fast and lets it work while some copies are unreachable.
>
> For example, a user changes a profile photo. Someone reading from another region may still see the old photo for a moment, until the change reaches that copy.
>
> The guarantee is weaker than it sounds:
>
> - **No fixed deadline:** the delay is usually short, but it grows with load, network problems and failures.
> - **No current value in the meantime:** a read can return old data without any error, and two reads in a row can even go from the new value back to the old one.
>
> Eventual consistency is acceptable when a stale read does little harm, as with like counts, recommendations or search results. It is not enough for a decision that depends on the current value, such as selling the last item in stock, so that check needs a strongly consistent operation.
>
> A common middle ground is **read-your-writes**: users always see their own changes, while other users may see them later. One way to provide it is to send a user's reads to the primary copy, or to a replica that already has that user's latest write.
>
> [Werner Vogels: Eventually Consistent](https://www.allthingsdistributed.com/2008/12/eventually_consistent.html) · [[Home/Data Persistence/SQL/Replication|Replication]]

# References

- [Towards Robust Distributed Systems](https://people.eecs.berkeley.edu/~brewer/cs262b-2004/PODC-keynote.pdf)
- [Brewer's Conjecture and the Feasibility of Consistent, Available, Partition-Tolerant Web Services](https://doi.org/10.1145/564585.564601)
- [Consistency Tradeoffs in Modern Distributed Database System Design](https://www.cs.umd.edu/~abadi/papers/abadi-pacelc.pdf)
