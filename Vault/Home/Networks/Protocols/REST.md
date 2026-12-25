---
topic: [Networks]
subtopic: [Protocols]
level: ["3"]
priority: High
status: In Progress
publish: true
qard-deck: "Networks"
qard-topic: "Protocols/REST"
created: "2026-02-10T01:40:47.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.362Z"
---

REST is an architectural style for networked systems, not a synonym for JSON over HTTP. It constrains interactions around stable resource identities, a uniform interface, and explicit cache/representation behavior so clients, servers, and intermediaries can evolve with fewer assumptions.

REST fits broad interoperability, stable resource contracts, and cacheable reads. GraphQL fits clients that need flexible projections and can support query governance. GRPC fits schema-coupled service calls and streaming between controlled peers.

# REST Constraints and Method Semantics

REST is defined by contract boundaries rather than framework syntax:

- Client-server separation
- Stateless request handling
- Cacheable responses
- Uniform interface and media semantics
- Layered intermediaries
- Optional code on demand

```http
PUT /orders/42 HTTP/1.1
Content-Type: application/json
If-Match: "order-v7"

{"id":42,"status":"shipped"}
```

`PUT` is idempotent and may be retried after a communication failure. With `If-Match`, however, a successful first attempt can advance the entity tag so the retry returns `412 Precondition Failed`. That response does not prove the first attempt failed. Reconcile the current representation before deciding the next action.

Status codes should describe the boundary that actually failed or succeeded:

- `201` plus `Location` for creation
- `409` for state conflict
- `412` for failed preconditions
- `422` for syntactically valid content whose instructions the server cannot process
- `429`/`503` when retry policy applies

# API Design and Compatibility Surface

Resource naming is the external boundary. Framework choice is local.

| Intent | HTTP contract | Boundary rule |
| --- | --- | --- |
| Create a cart | `POST /carts` with `Idempotency-Key` | Persist idempotency key, request fingerprint, and prior result with the created resource |
| Read a cart | `GET /carts/{cartId}` | Authorize the specific resource and emit validators like `ETag` |
| Replace known data | `PUT /carts/{cartId}/items/{sku}` | Preserve intended meaning through idempotent contracts |
| Patch mutable fields | `PATCH ...` with defined patch format and `If-Match` | Reject stale payloads with `412` |
| Delete cart | `DELETE /carts/{cartId}` | Define idempotent behavior and tombstone policy |
| Search carts | `GET /carts?owner=42&status=open&limit=50&after=...` | Bind pagination and filter state to authorization and principal |

A creation response uses `201 Created` and `Location` when the server creates a resource. Error responses use `application/problem+json` with stable problem type identifiers and avoid leaking whether another tenant's resource exists.

Idempotency keys solve an ambiguous retry only when their store is durable and scoped. The server must reject the same key with a different request fingerprint, return the original result for a completed request, and define expiry longer than the client's maximum retry window.

Compatibility strategy:

Additive fields and new optional capabilities usually preserve compatibility. A new version is earned when the old and new contracts cannot coexist safely.

| Strategy | Strength | Cost |
|---|---|---|
| Path version (`/v2/carts`) | Visible and easy to route | Duplicates resource lifetimes and links |
| Media type or header | Keeps resource URI stable | Harder discovery, gateway, and cache configuration |
| New resource or operation | Makes a genuinely new capability explicit | Clients may coordinate across old and new workflows |

One strategy should govern each API surface, with published deprecation, migration, and removal dates. Adding `v1` before a real breaking change creates a permanent compatibility surface without solving a compatibility problem.

REST and GraphQL expose different control surfaces:

| Dimension | REST | [[GraphQL]] |
|---|---|---|
| Contract owner | Server owns resources and representations | Server owns schema. Clients own operation documents |
| Cache key | Method, URL, and `Vary` work with generic caches | Arbitrary operations need persisted IDs or GraphQL-aware caches |
| Authorization | Checked per endpoint and resource | Checked through nested field and object resolution |
| Cost control | Endpoint work is comparatively predictable | Depth, aliases, list sizes, and resolver fan-out need budgets |
| Strong fit | Stable resource interactions and broad HTTP reach | Multiple clients need different graph projections |

Neither removes backend fan-out. Choose GraphQL only when selectable graph projections repay the schema governance and execution controls.

![[Networks/Networks-REST-18120000.jpg|theme-aware]]

The visual is a design prompt, not a protocol mandate. `POST` becomes retry-safe only with durable idempotency handling, path versioning is one compatibility option, and action resources are legitimate when the operation is not a collection mutation.

# Offset, Keyset, and Cursor Pagination

Pagination limits response size and does not imply snapshot consistency.

Keyset traversal keeps cursor positions stable under concurrent writes when ordering is strict and total:

```sql
SELECT id, created_at, total
FROM orders
WHERE tenant_id = @tenantId
  AND status = @status
  AND (created_at, id) < (@createdAt, @id)
ORDER BY created_at DESC, id DESC
LIMIT 51;
```

```http
GET /orders?status=open&limit=50&after=eyJjcmVhdGVkQWQiOiIyMDI2LTA3LTE2VDEwOjAwOjAwWiIsImlkIjo5MDF9.sig
```

Encode cursor scope and policy (tenant, sort order, direction, filters, page-size limits). A cursor from one query shape must not be reused for another.

Fetch one extra row to determine whether another page exists. The unique `id` tie-breaker prevents an ambiguous boundary when rows share a timestamp. The index should begin with equality filters and then the ordered keys, for example `(tenant_id, status, created_at DESC, id DESC)`.

Encode and integrity-protect the cursor rather than exposing an editable database token. Bind it to tenant, principal or authorization scope, filters, sort order, direction, page-size policy, and expiry.

## What a Cursor Does Not Snapshot

A cursor identifies a position, not a snapshot. With live keyset traversal:

- Later inserts before the cursor may not appear in subsequent pages.
- Deletes can remove rows the client has not reached.
- An update to the sort key can move a row across the boundary.

If exact snapshot traversal matters, include a snapshot or version boundary, or query storage that can retain a snapshot for the traversal lifetime. That costs storage and retention and needs an expiry response when the snapshot is gone.

For backward traversal, encode direction and boundary explicitly. Query in the direction that uses the index, then reverse returned rows if the presentation order requires it.

| Need | Offset or page number | Keyset cursor |
|---|---|---|
| Direct jump to page 20 | Natural | Not natural |
| Stable deep traversal under inserts | Rows can shift | Stable relative boundary |
| Deep query cost | Often scans or skips earlier rows | Seeks from indexed boundary |
| Human-readable navigation | Easy | Cursor is opaque |

Offset pagination fits small, stable administrative lists and approximate page jumps. Keyset pagination fits large or changing collections. Both need independent limits for page size and total backend work.

# Enforcing ETags and Pagination in ASP.NET Core

Framework mapping is mechanical. Contract enforcement is architectural:

```csharp
app.MapGet("/api/orders/{id:int}", async (
    int id,
    AppDbContext db,
    CancellationToken ct) =>
    await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id, ct) is { } order
        ? Results.Ok(order)
        : Results.NotFound());

app.MapPost("/api/orders", async (
    CreateOrderDto request,
    AppDbContext db,
    CancellationToken ct) =>
{
    var order = new Order
    {
        CustomerId = request.CustomerId,
        Total = request.Total,
        Currency = request.Currency
    };

    db.Orders.Add(order);
    await db.SaveChangesAsync(ct);
    return Results.Created($"/api/orders/{order.Id}", order);
});
```

A missing resource returns `404`. Creation returns `201` and a `Location` value. Production creation also needs authorization, input validation, problem details, and an idempotency contract before a caller may retry it.

```csharp
app.MapPut("/api/orders/{id:int}", async (
    int id,
    UpdateOrder request,
    HttpRequest http,
    AppDbContext db,
    CancellationToken ct) =>
{
    if (!http.Headers.TryGetValue("If-Match", out var raw) ||
        !long.TryParse(raw.ToString().Trim('"'), out var expectedVersion))
    {
        return Results.StatusCode(StatusCodes.Status428PreconditionRequired);
    }

    var affected = await db.Database.ExecuteSqlInterpolatedAsync($"""
        UPDATE orders
        SET shipping_address = {request.ShippingAddress}, version = version + 1
        WHERE id = {id} AND version = {expectedVersion}
        """, ct);

    return affected == 1
        ? Results.NoContent()
        : Results.StatusCode(StatusCodes.Status412PreconditionFailed);
});
```

Optimistic concurrency is the server-side boundary. Zero rows changed means the caller must reread and reconcile before retry.

Operational boundaries remain part of the resource contract:

- Pass request cancellation through database and dependency calls.
- Set request-body size and JSON-depth limits before deserialization work grows without bound.
- Return RFC 9457 problem details without exception traces or secret values.
- Measure dependency time and queue time separately from serialization time.
- Keep retries in the caller or a clearly owned resilience layer. A handler must not replay a non-idempotent downstream operation blindly.

# Uniform Interface and Richardson Levels

The REST uniform interface has four parts:

1. Stable URI references identify resources independently of one representation.
2. A client manipulates a resource through a transferred representation.
3. Method, target, fields, media type, content, and status make messages self-descriptive.
4. Hypermedia controls can expose valid next transitions.

```json
{
  "id": 42,
  "status": "awaiting-payment",
  "links": [
    { "rel": "self", "href": "/orders/42", "method": "GET" },
    { "rel": "pay", "href": "/orders/42/payment", "method": "POST" },
    { "rel": "cancel", "href": "/orders/42/cancellation", "method": "PUT" }
  ]
}
```

The client still needs the media type and link-relation contract. Hypermedia reduces hard-coded workflow URLs. It does not eliminate versioning, authorization, or schema evolution.

The Richardson maturity model is a teaching model, not the definition of REST or a universal score:

| Level | Capability | Example | Missing boundary |
|---|---|---|---|
| 0 | One endpoint used as a message tunnel | `POST /api` with an action field | Resource identity and standard method semantics |
| 1 | Resource-oriented URI references | `/orders` and `/orders/42` | Methods and statuses may still be used as a tunnel |
| 2 | Methods, statuses, fields, and representations carry intent | `GET`, conditional `PUT`, `201`, `412` | Valid next transitions remain out-of-band |
| 3 | Hypermedia controls advertise available transitions | `pay`, `cancel`, and `track` links by order state | Client and server still share media-type and relation semantics |

Level 2 is common because it works with ordinary tooling and generated clients. Level 3 earns its cost when runtime discoverability, long-lived workflow evolution, or generic clients matter. A closed application whose client and server release together may get little value from hypermedia controls.

# Performance and Error Tradeoffs

Performance gains are not free. Each one adds a contract:

- Cache: speedups with freshness/invalidation cost
- Compression: saves bandwidth, adds CPU
- Asynchronous work: hides latency, increases eventual-consistency and duplicate risk
- Queues/pools: control backpressure, require bounded retries and timeouts

![[Networks/Networks-REST-18120000-1.png|theme-aware]]

Treat the visual as a technique inventory. Deep offset pagination can become slower, asynchronous logging needs a loss policy, caches need authorization-safe keys and invalidation, compression spends CPU, and pools need bounds and refresh behavior.

# API Style Comparison

| Style | Strong fit | Cost |
|---|---|---|
| REST | External or cross-team APIs with stable resources | Representation design, compatibility, and caching discipline |
| [[GraphQL]] | Selective projections for evolving clients | Query cost control, resolver load, authorization complexity |
| [[gRPC]] | Controlled service meshes with typed streaming | Schema/toolchain coupling and browser bridge needs |

No style removes governance. It changes where the cost is paid.

# Questions

> [!qard]- What is the difference between POST, PUT and PATCH?
> `POST` asks the server to process the sent data, most often to create a resource. `PUT` creates or replaces the resource at a URL the client already knows, using the complete version sent. `PATCH` changes only the described parts of a resource. Repeating a `PUT` leaves the same state, while `POST` and `PATCH` do not promise that.
>
> ```text
> # Create a user. The server chooses the URL, such as /users/42.
> POST /users       {"name": "Ann", "email": "ann@example.com"}
>
> # Replace user 42. A field that is left out is not kept from the old version.
> PUT /users/42     {"name": "Ann", "email": "new@example.com"}
>
> # Change only the email of user 42.
> PATCH /users/42   {"email": "new@example.com"}
> ```
>
> A request is idempotent when repeating it leaves the same state as sending it once:
>
> - **`POST` is not idempotent.** Sending it twice can create two users.
> - **`PUT` is idempotent.** The second request writes the same complete version again.
> - **`PATCH` is not guaranteed to be.** Setting an email can be repeated safely, but adding 10 points to a balance cannot.
>
> This matters when a request times out and the client does not know whether it succeeded. A `PUT` can be sent again, while a blind retry of `POST` can duplicate the work unless the API supports idempotency keys.
>
> [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) · [RFC 5789: PATCH Method for HTTP](https://www.rfc-editor.org/rfc/rfc5789)

> [!qard]- How does `If-Match` prevent one client from overwriting another client's change?
> `If-Match` prevents the overwrite because it lets the server apply an update only if the resource is still at the version the client last read. If another client has changed the resource since then, the server rejects the update with `412 Precondition Failed`.
>
> 1. The client reads user 42 and receives the version in the `ETag` header, such as `"v7"`.
> 2. The client sends its `PUT` or `PATCH` with `If-Match: "v7"`.
> 3. The server checks the version and applies the update in one atomic step, so no other change can slip in between. The user then gets a new version, and any other update that still carries `"v7"` is rejected.
>
> A `412` does not always mean that another client made the change. If the first attempt succeeded but its response was lost, a retry can also get `412`, because the first attempt already changed the version. The client should therefore read the current version before deciding what to do.
>
> [RFC 9110: If-Match](https://www.rfc-editor.org/rfc/rfc9110.html#name-if-match)

> [!qard]- What is the difference between offset and cursor pagination?
> Offset pagination tells the database how many rows to skip, while cursor pagination asks for the rows that come after the last one already received. Skipping is simple but gets slower on deep pages and shifts when data changes. A cursor avoids both problems but cannot jump to an arbitrary page.
>
> ```sql
> -- Offset: read and discard 1,000 rows, then return 50
> SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 50 OFFSET 1000;
>
> -- Cursor: continue after the last row of the previous page
> SELECT * FROM orders
> WHERE (created_at, id) < (:last_created_at, :last_id)
> ORDER BY created_at DESC, id DESC LIMIT 50;
> ```
>
> | Aspect | Offset | Cursor |
> |---|---|---|
> | Deep pages | Slower, because the skipped rows usually still have to be read. | Stay fast when an index matches the sort order, because the database goes straight to the position. |
> | Row added at the top between requests | The last item of page 1 moves to page 2 and appears twice. | The next page still starts after the last row received. |
> | Earlier row deleted between requests | The first item of page 2 moves to page 1 and is missed. | The next page still starts after the last row received. |
> | Navigation | Can jump directly to page 20. | Moves only to the next or previous page. |
> | Good fit | Small, fairly stable lists such as admin tables. | Large or frequently changing lists such as feeds. |
>
> The cursor needs a sort order with no ties, which is why the example adds the unique `id` to the timestamp. Without it, rows that share a timestamp at the page boundary could be skipped or repeated. A cursor marks a position and not a snapshot, so a row whose sort value changes during paging can still be missed or seen twice.
>
> [Slack Engineering: Evolving API pagination](https://slack.engineering/evolving-api-pagination-at-slack/)

> [!qard]- What does it mean for a REST API to be stateless, and why does it matter?
> A REST API is stateless when every request carries all the information the server needs to handle it, so the server does not have to remember earlier requests from that client. This matters because any server instance can then handle any request. Instances can be added or removed without moving sessions, and another instance can take over when one fails.
>
> Stateless does not mean that the system stores nothing. Orders and users still live in a database, and the rule covers only the state of the conversation, such as which page a client is reading.
>
> For example, a request for the next page sends the access token and the cursor, so any instance can answer it. If one server kept "user 7 is on page 3" in its own memory instead, the next request would fail or misbehave when it reached another server.
>
> Gateways and monitoring tools benefit too, because they can understand a request without seeing the ones before it. The cost is that the same information is sent with every request, and the server has less control over state that the client keeps.
>
> [Fielding: Representational State Transfer](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)

> [!qard]- How can an API change without breaking its clients?
> An API can change safely by only adding optional things to the current version. A change that would break clients goes into a new version, which runs beside the old one until clients have moved.
>
> | Change | Effect on existing clients |
> |---|---|
> | Add an endpoint | Safe, because nobody calls it yet. |
> | Add an optional request field | Safe if leaving the field out keeps the old behavior. |
> | Add a response field | Safe if clients ignore fields they do not know. |
> | Remove a field | Breaks clients that use the field. |
> | Rename a field | Breaks clients that use the old name. |
> | Change the type of a field | Breaks clients that expect the old type. |
> | Make an optional field required | Breaks clients that do not send the field. |
> | Change the meaning of a field | Breaks clients silently, for example when `price` starts to include tax. |
>
> A breaking change is released in steps:
>
> 1. Publish the new version, such as `/v2/orders`, and keep `/v1/orders` working.
> 2. Announce that the old version is deprecated, with a removal date and a migration guide. The `Deprecation` and `Sunset` response headers can carry these dates.
> 3. Measure who still calls the old version and help those clients move.
> 4. Remove the old version after the announced date.
>
> Every extra version has to be maintained, so a new one is worth creating only for a real breaking change. A rename, for example, can start by returning both the old and the new field.
>
> [Google AIP-180: Backwards compatibility](https://google.aip.dev/180) · [Google AIP-185: API versioning](https://google.aip.dev/185) · [RFC 9745: Deprecation header](https://www.rfc-editor.org/rfc/rfc9745.html) · [RFC 8594: Sunset header](https://www.rfc-editor.org/rfc/rfc8594.html)

# References

- [Architectural Styles and the Design of Network-based Software Architectures](https://www.ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)
- [Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457)
- [Microsoft REST API Guidelines](https://github.com/microsoft/api-guidelines)
- [PostgreSQL row constructor comparison](https://www.postgresql.org/docs/current/functions-comparisons.html#ROW-WISE-COMPARISON)
- [Richardson Maturity Model](https://martinfowler.com/articles/richardsonMaturityModel.html)
