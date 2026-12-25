---
topic: [Data Persistence]
subtopic: [SQL]
publish: true
level: ["4"]
priority: High
status: In Progress
qard-deck: "Data Persistence"
qard-topic: "SQL/Indexes"
created: "2026-02-10T16:03:55.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.352Z"
---

An index trades storage and write work for a cheaper access path. It can locate or order data without scanning every base row, but “add an index” is still incomplete advice: B+ trees, hash tables, inverted indexes, spatial trees, block summaries, LSM-based layouts, and columnstores accelerate different operators and impose different costs.

The measured query plan supplies the starting point. Equality probes, ordered ranges, text terms, containment, nearest-neighbor search, and large analytical scans do not share one best structure. Rowstore favors selective navigation and ordering. Columnstore compresses columns for broad analytical work. Statistics or physical maintenance matter only after the plan identifies the failing boundary.

# Structure Inventory

| Structure | Physical idea | Strong query fit | Cost or boundary |
|---|---|---|---|
| B-tree / B+ tree | Balanced, ordered pages | Equality, ranges, prefix order, ordered scans | Page splits and write amplification across every maintained index |
| Hash | Key-to-bucket mapping | Equality probes when the engine and workload support it | No useful key ordering or range scan. Collisions and resizing still cost work |
| Inverted index / GIN | Term or element to posting list | Full text, arrays, document containment | Larger posting structures and expensive updates |
| GiST / SP-GiST | Extensible spatial or partitioned search tree | Geometry, nearest neighbor, ranges, tries | Behavior depends on the operator class. Candidates may require recheck |
| BRIN | Summary per consecutive heap-page range | Very large tables correlated with physical order | Weak pruning when row order is uncorrelated with the indexed value |
| LSM tree | Buffer, flush, and compact sorted runs | Sustained writes with point/range reads through run indexes and filters | Compaction and read amplification. It is a storage organization, not a PostgreSQL index method |
| Columnstore | Compressed values grouped by column | Large scans and aggregates over a subset of columns | Point updates and single-row OLTP access |

![[Data Persistence/Data Persistence-Indexes-18120000.jpg|theme-aware]]

The image is a vocabulary map, not a universal engine diagram. A Bloom filter answers probable membership rather than locating a row. An LSM tree combines several structures, while spatial and inverted indexes expose engine-specific operators.

# B+ Tree Boundary

Conventional SQL Server disk-based clustered and nonclustered rowstore indexes use B+ trees. Root and intermediate pages contain separator keys and child-page pointers. Leaf pages contain the table rows for a clustered index, or nonclustered keys plus row locators and included values for a nonclustered index. A heap has no clustered key order. Its nonclustered indexes locate base rows by RID.

An index on `(TenantId, CreatedAt)` is ordered first by tenant and then by time within each tenant. It can seek an equality tenant and scan a time range without sorting the entire table. It is not an efficient general index for `CreatedAt` across all tenants because the leading key is missing.

PostgreSQL also defaults to B-tree for equality and ordering operators, but its heap and index implementation differs from SQL Server's clustered-rowstore model. SQL Server leaf-layout and key-lookup claims therefore do not transfer automatically to another engine.

# Rowstore Indexes

Rowstore design translates a recurring query shape into an ordered B+ tree. Key columns control navigation and order, included columns cover output from the nonclustered leaf, and a filter limits which rows enter the index. The useful design is the smallest one that supports the required predicates and ordering while earning its write cost.

```sql
SELECT OrderNumber, Total, CreatedAt
FROM Orders
WHERE TenantId = @tenantId
  AND Status = @status
  AND CreatedAt >= @from
ORDER BY CreatedAt DESC;

CREATE INDEX IX_Orders_Tenant_Status_CreatedAt
    ON Orders (TenantId, Status, CreatedAt DESC)
    INCLUDE (OrderNumber, Total);
```

The equality predicates establish a tenant/status prefix, `CreatedAt` bounds the range and supplies output order, and the included values cover the projection without widening upper tree levels. The index cannot efficiently serve a general `Status` query because that query omits the leading tenant key.

## SARGability and Key Order

SARGability means the optimizer can turn a predicate into a search argument. `CreatedAt >= @from` normally supplies a range. `YEAR(CreatedAt) = @year` usually does not unless the expression is rewritten as a date interval or exposed through an indexable computed column.

- Columns that bound a seek or preserve required order belong in the key.
- Equality predicates usually precede the first range predicate.
- “Most selective first” is not universal. Reusable query prefixes, tenant or partition boundaries, and required ordering can matter more. Estimates and actual plans settle the choice.
- A `GROUP BY`, `ORDER BY`, or join column belongs in the key only when its position supplies useful navigation or order.

## Covering and Filtered Indexes

A nonclustered index covers a query when all required values can be returned from the index. `INCLUDE` fits output or residual values whose order does not help a seek, join, grouping, or sort. Included values still widen leaf rows, consume cache, and add write work.

A filtered index stores only rows satisfying a stable predicate:

```sql
CREATE INDEX IX_Orders_Open_CreatedAt
    ON Orders (TenantId, CreatedAt DESC)
    INCLUDE (OrderNumber, Total)
    WHERE Status = 'Open';
```

This works when open orders are a small, frequently queried subset. The query predicate must imply the filter, and parameterization can prevent the optimizer from proving that implication. Actual and estimated rows, logical reads, lookups, sorts, write rate, size, and overlap with existing prefixes determine whether the index stays.

# Columnstore Indexes

A SQL Server columnstore stores each column separately in compressed rowgroups and can execute eligible operators in batches. Broad queries that scan millions of rows but project a few columns read less data. Point lookups, narrow seeks, and frequent single-row changes usually favor rowstore, although columnstore supports transactional changes and mixed operational-analytics designs.

```sql
CREATE CLUSTERED COLUMNSTORE INDEX CCI_SalesFact
ON dbo.SalesFact;

SELECT ProductCategory, SUM(Revenue)
FROM dbo.SalesFact
WHERE OrderDate >= '2026-01-01'
GROUP BY ProductCategory;
```

A clustered columnstore is the table's primary storage. A nonclustered columnstore is an analytical copy over a rowstore table. Segment metadata can eliminate rowgroups whose value ranges cannot satisfy a predicate, and batch mode moves groups of values through eligible operators.

| Workload | Better default | Reason |
| --- | --- | --- |
| Warehouse fact table with large scans | Clustered columnstore | Compression, segment elimination, and batch aggregates |
| OLTP table with occasional analytics | Rowstore plus selective nonclustered columnstore | Preserves the point-write path while adding an analytical copy |
| Primary-key lookup and small update | Rowstore B+ tree | Direct seek and cheaper single-row maintenance |

Small inserts first land in delta stores, background tuple movement compresses closed rowgroups, and updates become delete-plus-insert work. Columnstore pays off when the measured analytical savings exceed those maintenance costs.

# Index Maintenance

Maintenance repairs a measured problem. It does not follow a universal fragmentation threshold. Page density, logical fragmentation, statistics quality, query shape, storage, and the operation's own cost all matter.

Logical fragmentation measures whether leaf pages follow key order. Page density measures how full those pages are. On SSD and cloud storage, sparse pages can matter more than out-of-order reads because a range scan must read more pages. A rebuild may appear to fix a plan only because it refreshed statistics. Test that hypothesis first:

```sql
UPDATE STATISTICS dbo.Orders IX_Orders_Tenant_Status_CreatedAt
WITH FULLSCAN;
```

| Operation | What it changes | Cost or limit |
| --- | --- | --- |
| `REORGANIZE` | Incrementally compacts and orders leaf pages | Does not refresh statistics |
| `REBUILD` | Recreates the index and refreshes its statistics | Log, CPU, I/O, locking, and online-operation limits |
| `UPDATE STATISTICS` | Refreshes cardinality distribution | Does not repair page density or ordering |

Fill factor reserves free space during build or rebuild. A lower value is justified only when measured page splits on non-sequential inserts outweigh the permanent cost of reading and caching more pages. The decision sequence is: capture the slow plan and reads, compare estimates with actuals, refresh relevant statistics, measure density and fragmentation for the used partition, then reorganize or rebuild only when the expected read benefit exceeds log, blocking, CPU, and I/O cost.

# Choose by Operator

The right index is the narrowest structure that supports the dominant operator and produces a net workload benefit:

1. The baseline captures the actual plan, row estimates, logical reads, elapsed time, and write rate.
2. The expensive operator is identified: scan, lookup, sort, text match, containment, or aggregation.
3. The candidate structure must support that operator in the target engine.
4. Reads and writes are measured again. An index that speeds one query but doubles write cost or duplicates an existing prefix may be a net loss.

Low cardinality alone does not disqualify an index. A filtered index on a rare status, a covering ordered scan, or a bitmap-capable plan can still be useful. Conversely, a high-cardinality column is not automatically useful when queries do not filter, join, or order by it. Distribution, correlation, result size, and the surrounding plan determine whether the optimizer prefers the index.

# Tradeoffs

- Every secondary index consumes storage and makes inserts, deletes, and indexed-column updates maintain another structure.
- A narrow index may require base-row lookups. A wide covering index reduces lookups but increases leaf size, cache pressure, and write cost.
- Statistics and physical condition affect plan choice. A rebuild can appear to fix a query because it refreshed statistics, so the cause needs evidence before maintenance becomes scheduled work.
- Specialized structures narrow the supported operator set. The advantage is worthwhile only when the workload repeatedly uses that operator.

# Questions

> [!qard]- How does a database index speed up a query?
> An index speeds up a query because the database can search a sorted structure for the matching entries instead of reading every row in the table. Without a usable index, finding one customer's orders means scanning the whole table, and that scan gets slower as the table grows.
>
> Most databases use some form of B-tree by default. It keeps the indexed values in sorted order and is searched from the top down:
>
> 1. The root page shows which child page covers the wanted value.
> 2. The search follows one pointer per level until it reaches a leaf page. Each page holds many keys, so even a table with millions of rows needs only a few levels.
> 3. The leaf entry leads to the matching row. If the leaf already contains every column the query needs, the index covers the query and the separate row lookup can usually be skipped.
>
> Because the entries are sorted, the same index also helps with range conditions such as "orders since January", and it can return rows in the requested order without a separate sort.
>
> [PostgreSQL: Introduction to indexes](https://www.postgresql.org/docs/current/indexes-intro.html)

> [!qard]- What are the downsides of adding a database index?
> The downsides of adding an index are slower writes and more storage and memory use, because an index is a separate structure that the database must update together with the table.
>
> - **Slower writes:** an insert, a delete or an update of an indexed column has to change the index as well as the row. With five ordinary secondary indexes, every insert maintains five extra structures.
> - **Storage and memory:** the index takes disk space, and its pages compete with table data for the database's memory cache.
>
> Both costs grow with every column in the index. Extra columns can let the index answer a query without reading the table row, but they make it larger, and changes to those columns must update it too.
>
> An index is worth keeping when the reads it speeds up matter more than these costs. An index that no important query uses is usually only a cost. The same is true of a non-unique index on `(customer_id)` when another one on `(customer_id, status)` already exists, because the second can serve the same searches. Comparing the query plan, read time and write time before and after the change shows whether the index pays for itself.
>
> [PostgreSQL: Introduction to indexes](https://www.postgresql.org/docs/current/indexes-intro.html)

> [!qard]- Why does column order matter in a composite index?
> Column order matters because a composite index is sorted by its first column, then by the second column within each value of the first, and so on. The database can usually narrow the search efficiently only when the query restricts the leading columns. A phone book works the same way: it is sorted by last name and then first name, so it helps little when only the first name is known.
>
> A B-tree index on `(customer_id, status, created_at)` keeps its entries in this order:
>
> ```text
> customer_id | status | created_at
> 7           | open   | 2026-01-05
> 7           | open   | 2026-02-10
> 7           | paid   | 2026-01-02
> 8           | open   | 2026-01-20
> 8           | paid   | 2026-03-01
> ```
>
> | Filter | How well the index helps |
> |---|---|
> | Customer | Well. All entries for one customer sit together. |
> | Customer, status and date range | Best. The matches form one block that is already sorted by date. |
> | Customer and date range | Partly. Dates start over within each status, so the date may not narrow the search further. |
> | Status only | Usually poorly. Open orders are scattered across all customers. |
>
> Some databases can still serve the last case by skipping from customer to customer, which pays off only when there are few distinct customers.
>
> Columns compared with equality usually come before the first range column, because columns after a range no longer reliably narrow the search. "Put the most selective column first" is not a dependable rule. The order should follow the filters and sorting that the important queries share.
>
> [PostgreSQL: Multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html)

> [!qard]- Why might a database not use an available index?
> A database skips an available index for one of two reasons: the index does not match how the query is written, or the optimizer estimates that another plan is cheaper.
>
> **The index does not match the condition:**
>
> - **A function wraps the column.** `YEAR(created_at) = 2026` cannot search an index on `created_at`, because the index stores dates rather than years. Writing the condition as a date range, from 1 January 2026 up to 1 January 2027, makes the index usable. An index on the expression itself also works where the database supports it.
> - **The leading column is missing.** An index on `(customer_id, status)` gives little help to a query that filters only by `status`.
> - **A text search starts with a wildcard.** `LIKE '%son'` gives no known prefix to look up in a sorted index.
>
> **Another plan looks cheaper:**
>
> - **Many rows match.** Looking up a large share of the table row by row through an index can cost more than reading the table once from start to end.
> - **The table is small.** Reading its few pages directly is already cheap.
> - **Statistics are out of date.** The optimizer then misjudges how many rows match and can choose the wrong plan.
>
> The execution plan shows which case applies. If its estimated row counts are far from the actual ones, refreshing statistics is the first step. If the estimates are accurate, the full scan may simply be the faster choice.
>
> [PostgreSQL: Examining index usage](https://www.postgresql.org/docs/current/indexes-examine.html) · [PostgreSQL: Indexes on expressions](https://www.postgresql.org/docs/current/indexes-expressional.html)

# References

- [SQL Server index architecture and design guide](https://learn.microsoft.com/sql/relational-databases/sql-server-index-design-guide?view=sql-server-ver17)
- [PostgreSQL index types](https://www.postgresql.org/docs/current/indexes-types.html)
