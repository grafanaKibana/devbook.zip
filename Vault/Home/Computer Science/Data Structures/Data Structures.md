---
topic: [Computer Science]
subtopic: [Data Structures]
tags: [FolderNote]
publish: true
level: ["4"]
priority: High
status: New
qard-deck: "Computer Science"
qard-topic: "Data Structures/Data Structures"
created: "2026-02-10T01:40:47.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.344Z"
---

A data structure decides which operations are cheap and which are expensive. .NET already supplies the common choices through types such as `List<T>`, `Dictionary<TKey, TValue>`, `HashSet<T>`, `Queue<T>`, and `PriorityQueue<TElement, TPriority>`. Collection choice usually changes performance more than tuning the loop around a poor choice.

The workload picks the structure. Positional access points to an array or `List<T>`. Key lookup points to `Dictionary<TKey, TValue>`, membership to `HashSet<T>`, and FIFO work to `Queue<T>`. Ordered traversal may need a `SortedSet<T>` or a sorted array, depending on how often the data changes. A repeated linear scan over a `List<T>` is usually a representation problem, not a slow implementation of `List<T>`.

# Choose by Workload and Access Pattern

Start from the operation that dominates the workload, then account for ordering, memory layout, and concurrency. A structure with the right asymptotic lookup can still lose when it adds indirection to a small, scan-heavy collection.

| Workload | Default structure | What it buys | Cost or boundary |
| --- | --- | --- | --- |
| Dense positional access and iteration | Array or `List<T>` | O(1) indexing and contiguous storage | Middle insertions shift elements |
| Key-to-value lookup | `Dictionary<TKey, TValue>` | Expected O(1) lookup by a stable key | Hashing, resizing, and no sorted traversal |
| Membership and set algebra | `HashSet<T>` | Expected O(1) containment. Linear-time set algebra over the participating inputs | Stores no associated value or order. Collision patterns affect worst-case lookup cost |
| FIFO work | `Queue<T>` or `Channel<T>` | Preserves arrival order. A bounded channel in `Wait` mode adds asynchronous coordination and backpressure | Unbounded channels do not apply backpressure. Bounded drop modes discard or replace items instead of waiting |
| Repeated minimum or maximum selection | `PriorityQueue<TElement, TPriority>` | O(1) peek and O(log n) enqueue/dequeue | Iteration is not globally sorted |
| Ordered range queries | Sorted array or balanced tree | Binary search or ordered traversal | Updates are expensive in arrays. Trees add pointer overhead |
| Prefix lookup | Trie | Work scales with key length rather than entry count | High node and reference overhead |
| Relationships and paths | Graph adjacency list | Stores sparse edges without an `n × n` matrix | Traversal needs visited-state and cycle handling |
| Adaptive spatial range or nearest-neighbor queries | [[Home/Computer Science/Data Structures/Trees/Quadtree|Quadtree]], R-tree, or spatial database index | Prunes regions that cannot intersect the query | Choice depends on data distribution and persistence model |
| Spatial candidates on a one-dimensional index | [[Home/Computer Science/Data Structures/Geohash|Geohash]] | Turns fixed-grid cells into sortable prefixes | Adjacent points can cross a prefix boundary. Exact filtering is still required |
| Cheap negative membership tests | Bloom filter | Avoids expensive downstream lookups with compact state | False positives are possible. Deletions need a variant |

![[Computer Science/Computer Science-Data Structures-18120000.png|theme-aware]]

The visual is an example inventory, not a selector. The table above is authoritative because the same structure can be right or wrong depending on the dominant operation and storage boundary.

```datacorejsx
const { FolderStructureMap } = await dc.require("Assets/components/devbook-folder-map.jsx");
return FolderStructureMap;
```

# Questions

> [!qard]- How should a data structure be chosen for a problem?
> A data structure should be chosen by the operation that takes most of the program's work, which is often the most frequent one. Every structure makes some operations fast at the expense of others, so the right one is fast at that main operation and slow only at things the program rarely does.
>
> For example, a program that constantly finds sessions by ID needs a hash map, because a list would have to be scanned on every lookup. The hash map keeps no sorted order, but this program never needs one.
>
> | Main operation | Typical structure | What it gives up |
> |---|---|---|
> | Read by position | Array | Cheap inserts in the middle, because later elements must shift. |
> | Look up a value by key | Hash map | Sorted order. |
> | Check whether an item is present | Hash set | Sorted order. |
> | Process items in arrival order | Queue | Fast search by value. |
> | Repeatedly take the smallest item | Heap | Full sorted order. |
> | Read a range in sorted order | Balanced tree | Average O(1) lookup, because each lookup takes O(log n). |
> | Follow relationships between items | Graph as adjacency lists | A direct check whether two items are connected, because a neighbor list must be scanned. |
>
> Three details can change the choice:
>
> - **Small data:** scanning a small array can be faster than hashing, because its elements sit next to each other in memory.
> - **Rare updates:** a sorted array also serves ranges well when data rarely changes, while a balanced tree handles frequent inserts better.
> - **Two frequent operations:** structures can be combined. An LRU cache uses a hash map to find an entry and a doubly linked list to keep the order of use.
>
> [Microsoft: Collections and data structures](https://learn.microsoft.com/en-us/dotnet/standard/collections/) · [[Home/Computer Science/Data Structures/Data Structures#Choose by Workload and Access Pattern|Choose by workload and access pattern]]

# References

- [Collections and data structures](https://learn.microsoft.com/en-us/dotnet/standard/collections/)
