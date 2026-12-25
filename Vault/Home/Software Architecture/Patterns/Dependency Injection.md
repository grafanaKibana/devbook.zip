---
topic: [Software Architecture]
subtopic: [Patterns]
level: ["4"]
priority: High
status: In Progress
publish: true
qard-deck: "Software Architecture"
qard-topic: "Patterns/Dependency Injection"
flashcard_uid: "a63c0ae6"
created: "2026-02-10T01:40:47.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.427Z"
---

Dependency Injection (DI) moves object construction to a composition boundary. A class declares the services it needs, and something outside the class supplies them. This is a practical form of Inversion of Control (IoC): business code describes the collaboration while the application decides which implementations participate. The result is explicit dependencies and components that can be replaced without rewriting their consumers.

DI does not require a container. The composition root is the application startup boundary, typically `Program.cs` in .NET, where object graphs are assembled. It may connect objects directly with constructors and factories or delegate that work to a container. ASP.NET Core uses its built-in container at this boundary. [[Home/Programming/NET/ASP NET Web API/Dependency Injection|ASP.NET Core Dependency Injection]] covers the framework-specific mechanics.

# How It Works
The container has three jobs: record registrations, build object graphs, and release the instances it owns.

## 1) Registration (`builder.Services.Add*`)

Registration says which implementation satisfies a service type and how long its instances live.

```csharp
var builder = WebApplication.CreateBuilder(args);

// Registration
builder.Services.AddScoped<IOrderRepository, SqlOrderRepository>();
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddTransient<IEmailSender, SmtpEmailSender>();
```

Each call adds a service descriptor containing the service type, its implementation, and its lifetime. Registration usually records a recipe. It does not create the service yet.

## 2) Resolution (Constructor Injection, `[FromServices]`, `IServiceProvider`)

Resolution follows constructor dependencies recursively and builds the required object graph.

```csharp
public class OrderService(IOrderRepository repo, IClock clock)
{
    public async Task<Order> PlaceOrder(CreateOrderDto dto)
    {
        var order = new Order(dto.CustomerId, clock.UtcNow);
        await repo.SaveAsync(order);
        return order;
    }
}
```

```csharp
app.MapGet("/time", ([FromServices] IClock clock) => Results.Ok(clock.UtcNow));
```

Constructor injection fits business logic because the constructor exposes every required collaborator. `[FromServices]` is useful at framework boundaries such as endpoint handlers. Direct `IServiceProvider` access belongs in factories, middleware, or infrastructure code that manages scopes. Application and domain services should keep their dependencies visible.

## 3) Disposal

The container disposes the `IDisposable` and `IAsyncDisposable` instances it creates at their lifetime boundary:

- `Transient`: disposed when the owning scope is disposed (if container-created)
- `Scoped`: disposed when the scope ends (request end in ASP.NET Core)
- `Singleton`: disposed when host/root provider shuts down

An injected service is not owned by its consumer, so a controller or application service should not dispose it.

# Service Lifetimes (Mechanics + Usage)

## Transient

`AddTransient<TService, TImpl>()`: new instance every resolution.

Good fits include:

- Lightweight stateless services
- Pure mappers/formatters/strategies without cross-request state

The important mechanics are simple:

- Every resolve call gets a fresh instance.
- A transient captured by a singleton constructor remains attached to that singleton and effectively gains the singleton's lifetime.

## Scoped

`AddScoped<TService, TImpl>()`: one instance per scope.

Good fits include:

- `DbContext`
- Unit-of-work/request-consistent operations

Within a web application:

- ASP.NET Core creates one scope per HTTP request.
- All scoped resolutions in the same request share the same object.
- Background services have no request scope, so scoped work needs an explicit scope.

## Singleton

`AddSingleton<TService, TImpl>()`: one instance for app lifetime.

Good fits include:

- Thread-safe caches
- Configuration/time abstractions
- `IHttpClientFactory` (factory is singleton)

The lifetime changes the design constraints:

- The root provider owns the instance and shares it across requests.
- Concurrent callers require thread-safe behavior.
- Capturing a scoped dependency breaks the shorter lifetime.

# Lifetime Scope Diagram

```mermaid
flowchart TD
    Root[Root Provider]
    Singleton[Singleton instance]
    ReqA[Request Scope A]
    ReqB[Request Scope B]
    ScopedA[Scoped instance A]
    ScopedB[Scoped instance B]
    TransientA[Transient instance]
    TransientB[Transient instance]
    TransientC[Transient instance]

    Root --> Singleton
    Root --> ReqA
    Root --> ReqB
    ReqA --> ScopedA
    ReqB --> ScopedB
    ReqA --> TransientA
    ReqA --> TransientB
    ReqB --> TransientC
```

The root provider owns the singleton. Each request scope gets its own scoped instance, while transient services are created on demand.

# Captive Dependency (Critical Pitfall)

Captive dependency occurs when a long-lived service, usually a singleton, stores a shorter-lived service such as a scoped dependency.

That capture breaks the shorter lifetime's guarantees:

- Request state can cross its intended boundary.
- A shared `DbContext` may expose stale tracking state to concurrent work.
- Cleanup moves from the end of the scope to the end of the longer lifetime.

ASP.NET Core's default Development configuration enables scope validation, which rejects a scoped service resolved from the root provider or injected into a singleton with `InvalidOperationException`.

## Anti-pattern: Singleton Directly Depends on Scoped Service

```csharp
public sealed class CacheWarmupService(AppDbContext db) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        // BAD: hosted service is singleton, AppDbContext is scoped
        var count = await db.Orders.CountAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
```

## Fix: Resolve the Scoped Service inside an Explicit Scope

```csharp
public sealed class CacheWarmupService(IServiceScopeFactory scopeFactory) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var count = await db.Orders.CountAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
```

# Service Locator Anti-pattern

Service Locator replaces declared dependencies with runtime lookups from `IServiceProvider` (`GetService<T>()` or `GetRequiredService<T>()`).

Inside business logic, this causes three concrete problems:

- The constructor no longer describes what the class needs.
- Missing registrations fail during execution rather than when the object graph is checked.
- Unit tests must reproduce container setup instead of passing collaborators directly.

```csharp
public sealed class CheckoutService(IServiceProvider provider)
{
    public async Task ProcessAsync()
    {
        var repo = provider.GetRequiredService<IOrderRepository>();
        var sender = provider.GetRequiredService<IEmailSender>();
        await repo.SaveChangesAsync();
        await sender.SendAsync("done");
    }
}
```

Application and business services should declare their collaborators in constructors.

Runtime lookup still has a narrow place:

- Factory patterns choosing implementation at runtime
- Middleware/infrastructure activation code
- Explicit scope management in background jobs

# Keyed Services (.NET 8+)

Keyed services register several implementations of one abstraction under distinct keys. The key makes the selection explicit at the resolution boundary.

```csharp
builder.Services.AddKeyedScoped<ICache, RedisCache>("redis");
builder.Services.AddKeyedScoped<ICache, MemoryCacheAdapter>("memory");

app.MapGet("/cache/ping", ([FromKeyedServices("redis")] ICache cache) =>
{
    return Results.Ok(new { cache = cache.GetType().Name, status = "ok" });
});
```

Keys work well when the set of choices is small and stable. Once domain code starts branching on strings and resolving services itself, the design has slipped back toward Service Locator.

# Pitfalls

## 1) Registering `DbContext` as Singleton

`DbContext` is a short-lived unit of work and is not thread-safe. A singleton registration shares its change tracker across concurrent operations and delays cleanup. The default scoped registration from `AddDbContext<TContext>()` should be kept. Workers should create a scope per operation.

## 2) Circular Dependencies (`A -> B -> A`)

The container cannot construct a graph in which `A` requires `B` and `B` requires `A`. The cycle usually exposes a confused responsibility boundary. It can be broken by moving the shared work to one side or by replacing the direct callback with a message.

# Tradeoffs

- **Built-in or external container:** the built-in container covers the normal lifetime and constructor-injection model with no extra operational surface. An external container earns its place only when a required feature is missing.
- **Constructor injection or runtime resolution:** constructor injection keeps dependencies visible and makes tests ordinary object construction. Method injection (`[FromServices]`) fits endpoint boundaries, while locator-style resolution stays in infrastructure.

# Questions

<!-- qard-id: 054c3b3d-950b-41f2-998e-d94e7620506a -->
> [!qard]- What is dependency injection?
> Dependency injection (DI) means a class receives the objects it depends on from outside, usually through its constructor, instead of creating them itself. It is a form of Inversion of Control: the class declares what it needs, and the application decides which implementations to supply.
>
> 1. The class lists its dependencies as constructor parameters, for example an `IEmailSender`.
> 2. At the composition root, typically `Program.cs`, the application chooses the implementation, either by constructing the object graph directly or by registering it in a container.
> 3. When a container is used, it builds dependencies recursively and manages the lifetime and disposal of the instances it creates.
>
> DI does not require a container; the container automates wiring and lifetime management.
>
> [.NET dependency injection overview](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview)

<!-- qard-id: 50e43a76-cb2e-4bbc-b069-9844c2e3fc1c -->
> [!qard]- What coupling does dependency injection remove from a class?
> A class that constructs `new SmtpEmailSender()` knows both which implementation to use and how to build it. Changing the sender requires editing the class, and a unit test cannot supply a fake.
>
> When the class instead receives `IEmailSender`, the composition root owns the construction decision. The consumer keeps only the collaboration it needs, so implementations can change without editing it and tests can pass collaborators directly. Depending on an abstraction, rather than merely receiving a concrete object, is what allows unrelated implementations to be substituted.
>
> [.NET dependency injection overview](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview)

<!-- qard-id: ddb3e38c-cabb-4743-ac37-f7414aa541dd -->
> [!qard]- What do the `Transient`, `Scoped`, and `Singleton` service lifetimes mean in .NET dependency injection?
> The lifetime controls how often the container creates a service and which consumers share an instance.
>
> | Lifetime | Instances and sharing | Disposal of container-created instances |
> |---|---|---|
> | `Transient` | A new instance every time the service is resolved, even twice within the same scope. | When the scope that resolved it ends. |
> | `Scoped` | One instance per scope, shared by everything resolved in that scope. ASP.NET Core creates a scope for each HTTP request. | When the scope ends, such as at the end of the request. |
> | `Singleton` | One instance per registration and root provider, shared by its scopes and concurrent callers. | When the root provider is disposed, usually at application shutdown. |
>
> [.NET: service lifetimes](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/service-lifetimes) · [.NET DI guidelines: thread safety](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines#thread-safety)

<!-- qard-id: d5116671-6bed-4278-9be2-9ad9f2be9b0f -->
> [!qard]- How should a .NET service lifetime be chosen?
> The service's state, sharing requirements, and cleanup determine its lifetime.
>
> - **Transient:** lightweight stateless services such as mappers or formatters, when each resolution should receive a fresh instance.
> - **Scoped:** request- or unit-of-work state such as an EF Core `DbContext`, which `AddDbContext` registers as scoped by default.
> - **Singleton:** intentionally shared services safe for concurrent use, such as a clock abstraction or a thread-safe, size-bounded cache.
>
> These are typical fits, not guarantees from the container. A singleton must itself be thread-safe. It cannot capture a scoped service beyond the scope's lifetime. A transient captured by a longer-lived service remains attached to that owner, so its effective lifetime, thread safety, and eventual disposal must suit that owner rather than just its transient registration.
>
> [.NET: service lifetimes](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/service-lifetimes) · [.NET DI guidelines: thread safety](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines#thread-safety)

<!-- qard-id: 023bd48a-3a64-4c74-a852-7f2cc4f897af -->
> [!qard]- What is a captive dependency?
> A captive dependency occurs when a longer-lived service holds a shorter-lived one, so the shorter-lived instance stays in use beyond its intended lifetime. The typical case is a singleton, such as a hosted service, that receives a scoped `DbContext` through its constructor.
>
> **Consequences:**
>
> - Request- or operation-specific state carries over into later, unrelated work.
> - A scoped service that is not designed for concurrent use, such as `DbContext`, can be shared by concurrent operations and expose stale tracked state.
> - Cleanup moves from the end of the scope to the end of the longer lifetime.
>
> **Detection:** when the host is built in the Development environment, scope validation rejects a scoped service injected into a singleton or resolved from the root provider. It does not catch every lifetime mistake. A transient captured by a singleton, for example, also lives as long as the singleton, and its transient registration does not make it thread-safe when concurrent callers share it.
>
> [.NET: use scoped services within a BackgroundService](https://learn.microsoft.com/en-us/dotnet/core/extensions/scoped-service) · [.NET DI guidelines](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines) · [.NET service lifetimes](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/service-lifetimes) · [.NET dependency injection overview](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview)

<!-- qard-id: 439bfeeb-86d9-4fc8-80e5-aa4d9547b2ea -->
> [!qard]- How can a singleton safely use a scoped service?
> The singleton depends on `IServiceScopeFactory` instead of capturing the scoped service. For each unit of work, it creates a scope, resolves the scoped service from that scope, uses it and disposes the scope. A worker that processes independent items creates a new scope per item rather than one scope for its whole lifetime.
>
> ```csharp
> await using var scope = scopeFactory.CreateAsyncScope();
> var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
> await ProcessItemAsync(db, item, cancellationToken);
> ```
>
> [.NET: use scoped services within a BackgroundService](https://learn.microsoft.com/en-us/dotnet/core/extensions/scoped-service) · [.NET DI guidelines](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines) · [.NET service lifetimes](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/service-lifetimes) · [.NET dependency injection overview](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview)

<!-- qard-id: db549601-9d45-4507-8f1d-3b368e8c920a -->
> [!qard]- Why is Service Locator considered an anti-pattern in business code?
> Service Locator hides a class's dependencies. Instead of declaring them in its constructor, the class asks a container such as `IServiceProvider` for them at runtime with `GetService<T>()` or `GetRequiredService<T>()`. In business code, this causes three problems:
>
> - **Hidden requirements:** the constructor no longer shows what the class needs, so its dependencies are discovered only by reading the implementation.
> - **Late failures:** a missing registration fails when that code path runs, not when the object graph is built or validated.
> - **Harder tests:** a unit test must configure a container or fake provider instead of passing collaborators to the constructor.
> 
> ```csharp
> public sealed class CheckoutService(IServiceProvider provider)
> {
>     public Task ProcessAsync() =>
>         provider.GetRequiredService<IOrderRepository>().SaveChangesAsync();
> }
> ```
>
> Runtime lookup still has a narrow place in infrastructure: factories that choose an implementation at runtime, middleware or framework activation code, and background services that create explicit scopes. Application and domain services declare their collaborators in their constructors instead.
>
> [.NET DI guidelines](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines) · [[Home/Software Architecture/Patterns/Dependency Injection#Service Locator Anti-pattern|Service Locator anti-pattern]]

# References

- [Dependency injection in .NET](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection)
