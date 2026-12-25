---
topic: [Software Design]
subtopic: [Principles]
level: ["4"]
priority: High
status: In Progress
publish: true
qard-deck: "Software Design"
qard-topic: "Principles/SOLID"
created: "2026-02-10T01:40:47.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.467Z"
---

SOLID names five principles for managing change, dependencies, and behavioral contracts in object-oriented design. They are diagnostic tools, not a demand for an interface around every class. Each principle identifies a different failure mode:

| Principle | Question it asks |
| --- | --- |
| Single Responsibility | Which actor or policy causes this module to change? |
| Open/Closed | Can the expected variant be added without reopening stable policy? |
| Liskov Substitution | Does every subtype preserve the contract its callers rely on? |
| Interface Segregation | Does each client depend only on the operations it needs? |
| Dependency Inversion | Do source dependencies point toward policy or toward details? |

# S — Single Responsibility Principle

**A module should have one reason to change.** A reason is tied to an actor: a group whose requirements change together. SRP is about cohesive change, not about limiting a class to one method.

When one class serves independent actors, their changes collide. The `OrderService` below combines persistence policy, notification formatting, and invoice generation even though those concerns evolve for different reasons.

**Violation — one class, three actors:**

```csharp
// ⚠️ Three reasons to change: persistence logic, email templates, PDF formatting
public class OrderService
{
    private readonly ShopDbContext _db;
    private readonly SmtpClient _smtp;
    public OrderService(ShopDbContext db, SmtpClient smtp) { _db = db; _smtp = smtp; }

    public async Task PlaceOrderAsync(Order order)
    {
        // Actor 1: warehouse — storage rules
        order.Status = OrderStatus.Placed;
        _db.Orders.Add(order);
        await _db.SaveChangesAsync();

        // Actor 2: marketing — email content and design
        var body = $"<h1>Thank you, {order.Customer.Name}</h1>";
        await _smtp.SendMailAsync(new MailMessage("noreply@shop.com",
            order.Customer.Email, "Order Confirmed", body));

        // Actor 3: finance — invoice format, tax rules
        var pdf = GenerateInvoicePdf(order);
        await File.WriteAllBytesAsync($"invoices/{order.Id}.pdf", pdf);
    }

    private byte[] GenerateInvoicePdf(Order order) =>
        Encoding.UTF8.GetBytes($"INVOICE #{order.Id}\n{order.Customer.Name}\nTotal: {order.Total:C}");
}
```

An email-formatting failure can occur after `SaveChangesAsync` has persisted the order. The method then reports failure despite partial completion, so a retry may repeat already-completed work. The failure crosses responsibility boundaries because persistence and notification share one execution unit.

**Fix — each actor gets its own class:**

```csharp
// ✅ Each class changes for exactly one actor
public class OrderRepository
{
    private readonly ShopDbContext _db;
    public OrderRepository(ShopDbContext db) => _db = db;
    public async Task SaveAsync(Order order)
    {
        order.Status = OrderStatus.Placed;
        _db.Orders.Add(order);
        await _db.SaveChangesAsync();
    }
}

public class OrderConfirmationMailer
{
    private readonly SmtpClient _smtp;
    public OrderConfirmationMailer(SmtpClient smtp) => _smtp = smtp;
    public async Task SendAsync(Order order) =>
        await _smtp.SendMailAsync(BuildMessage(order));
    private MailMessage BuildMessage(Order order) =>
        new("noreply@shop.com", order.Customer.Email, "Order Confirmed",
            $"<h1>Thank you, {order.Customer.Name}</h1><p>Order #{order.Id}</p>");
}

public class InvoiceGenerator
{
    public byte[] Generate(Order order) =>
        Encoding.UTF8.GetBytes($"Invoice #{order.Id} | {order.Customer.Name} | {order.Total:C}");
}
```

The split isolates change and test setup, but it does not by itself make the workflow atomic. A coordinator still owns ordering, idempotency, and recovery across the repository, mailer, and invoice generator.

**Evidence of an SRP problem:** unrelated actors repeatedly edit the same module, a focused test requires unrelated infrastructure, or one concern cannot change without retesting several independent policies. The word “and” is only a prompt to inspect cohesion, not proof of a violation.

# O — Open/Closed Principle

**Software entities should be open for extension and closed for modification.** Closure is always relative to a predicted axis of change. A module can stabilize its dispatch policy while allowing new variants through an established abstraction. It cannot be closed against every future requirement.

The problem appears when every new variant edits the same selection logic. That file becomes both the registry of variants and the policy that executes them, so unrelated additions compete in one change surface.

**Violation — switch statement that grows with every new shipping carrier:**

```csharp
// ⚠️ Adding FedEx means modifying this method and retesting UPS + DHL paths
public class ShippingCostCalculator
{
    public decimal Calculate(Order order, string carrier) => carrier switch
    {
        "UPS" => order.TotalWeight * 1.5m + 4.99m,
        "DHL" => order.TotalWeight * 1.8m + 2.99m,
        // Every new carrier: edit this file, retest everything
        _ => throw new NotSupportedException($"Unknown carrier: {carrier}")
    };
}
```

**Refactor — stable dispatch with carrier strategies:**

```csharp
// ✅ Adding FedEx = adding one new class. Zero changes to existing code.
public interface IShippingCostStrategy
{
    string Carrier { get; }
    decimal Calculate(Order order);
}

public class UpsShipping : IShippingCostStrategy
{
    public string Carrier => "UPS";
    public decimal Calculate(Order order) => order.TotalWeight * 1.5m + 4.99m;
}

public class DhlShipping : IShippingCostStrategy
{
    public string Carrier => "DHL";
    public decimal Calculate(Order order) => order.TotalWeight * 1.8m + 2.99m;
}

public class ShippingCostCalculator
{
    private readonly IEnumerable<IShippingCostStrategy> _strategies;
    public ShippingCostCalculator(IEnumerable<IShippingCostStrategy> strategies)
        => _strategies = strategies;

    public decimal Calculate(Order order, string carrier)
        => _strategies.First(s => s.Carrier == carrier).Calculate(order);
}
```

The strategy version keeps calculation policy stable while new carrier implementations vary independently. The composition root or registration data may still change to make a carrier available. OCP removes recurring edits from the stable policy, not every edit from the system.

**Evidence of an OCP problem:** the same dispatch method changes for every new variant, unrelated additions create merge conflicts, or one branch addition requires retesting all existing branches. A `switch` is not automatically wrong. A small, stable, non-duplicated switch can be clearer than a speculative hierarchy.

# L — Liskov Substitution Principle

**Subtypes must preserve the contract of the type they replace.** A subtype cannot require more from callers, promise less in return, violate invariants, or introduce failures that the base contract excludes. The rule concerns observable behavior, not shared syntax or inheritance mechanics.

These violations compile because C# checks type compatibility, not the full behavioral contract.

**Violation — a caching repository that silently drops writes:**

```csharp
// ⚠️ Base contract: Save persists the product. Subtype silently breaks this.
public class ProductRepository
{
    protected readonly ShopDbContext Db;
    public ProductRepository(ShopDbContext db) => Db = db;
    public virtual async Task<Product> GetByIdAsync(int id)
        => await Db.Products.FindAsync(id);

    public virtual async Task SaveAsync(Product product)
    {
        Db.Products.Update(product);
        await Db.SaveChangesAsync(); // ← caller relies on this persisting
    }
}

public class CachedProductRepository : ProductRepository
{
    private readonly IMemoryCache _cache;
    public CachedProductRepository(ShopDbContext db, IMemoryCache cache) : base(db) => _cache = cache;

    public override async Task SaveAsync(Product product)
    {
        // ⚠️ Only updates cache, skips database entirely
        _cache.Set($"product:{product.Id}", product);
        // No call to base.SaveAsync — writes are silently lost
    }
}
```

The base contract says that `SaveAsync` persists a product. The override stores only a cached value, so callers observe success without durable state. A later cache miss or process restart exposes the lost write.

**Fix — composition instead of inheritance, explicit contracts:**

```csharp
// ✅ Cache is a decorator that preserves the persistence contract
public sealed record ProductSnapshot(int Id, string Name, decimal Price);

public interface IProductRepository
{
    Task<ProductSnapshot?> GetByIdAsync(int id);
    Task SaveAsync(Product product);
}

public class SqlProductRepository : IProductRepository
{
    private readonly ShopDbContext _db;
    public SqlProductRepository(ShopDbContext db) => _db = db;
    public async Task<ProductSnapshot?> GetByIdAsync(int id)
    {
        var product = await _db.Products.FindAsync(id);
        return product is null
            ? null
            : new ProductSnapshot(product.Id, product.Name, product.Price);
    }
    public async Task SaveAsync(Product product)
    {
        _db.Products.Update(product);
        await _db.SaveChangesAsync();
    }
}

public class CachedProductRepository : IProductRepository
{
    private readonly IProductRepository _inner;
    private readonly IMemoryCache _cache;
    public CachedProductRepository(IProductRepository inner, IMemoryCache cache) { _inner = inner; _cache = cache; }

    public async Task<ProductSnapshot?> GetByIdAsync(int id)
    {
        if (_cache.TryGetValue<ProductSnapshot>($"product:{id}", out var cached))
            return cached;

        var product = await _inner.GetByIdAsync(id);
        if (product is not null)
            _cache.Set($"product:{id}", product);
        return product;
    }

    public async Task SaveAsync(Product product)
    {
        await _inner.SaveAsync(product); // ✅ Persistence contract honored
        _cache.Remove($"product:{product.Id}");
    }
}
```

The decorator preserves the persistence postcondition and adds caching as a separate behavior. Cached reads are detached immutable snapshots, and a successful write invalidates them; mutable EF-tracked entities are never shared through the process cache. Composition is not inherently safer than inheritance. It works here because the wrapper explicitly delegates the original contract before adding its own effect.

**Evidence of an LSP problem:** a subtype throws `NotSupportedException` for a promised operation, strengthens input requirements, weakens output guarantees, or makes callers branch on the runtime type. Calling `base.Method()` is neither required nor sufficient. Substitutability is judged from externally visible behavior.

# I — Interface Segregation Principle

**No client should be forced to depend on methods it does not use.** Interfaces are shaped around client roles, not around the complete capability list of one implementation. Smallness is a consequence of that boundary, not the objective by itself.

A broad interface couples clients and implementers to operations outside their role. Changes to those operations then propagate through code that neither calls nor supports them.

**Violation — one interface forces every implementation to handle everything:**

```csharp
// ⚠️ Notification service must implement SMS even if it only handles email
public interface IOrderService
{
    Task<Order> CreateOrderAsync(OrderRequest request);
    Task CancelOrderAsync(int orderId);
    Task RefundOrderAsync(int orderId, decimal amount);
    Task SendConfirmationEmailAsync(int orderId);
    Task SendShippingNotificationSmsAsync(int orderId);
    Task<byte[]> GenerateInvoicePdfAsync(int orderId);
    Task SyncInventoryAsync(int orderId);
}

// ⚠️ This class only needs to send notifications, but must implement 7 methods
public class NotificationHandler : IOrderService
{
    private readonly IEmailClient _email;
    private readonly ISmsClient _sms;
    public NotificationHandler(IEmailClient email, ISmsClient sms) { _email = email; _sms = sms; }
    public Task<Order> CreateOrderAsync(OrderRequest r) => throw new NotSupportedException();
    public Task CancelOrderAsync(int id) => throw new NotSupportedException();
    public Task RefundOrderAsync(int id, decimal a) => throw new NotSupportedException();
    public Task SendConfirmationEmailAsync(int id) => _email.SendAsync($"Order {id} confirmed");
    public Task SendShippingNotificationSmsAsync(int id) => _sms.SendAsync($"Order {id} shipped");
    public Task<byte[]> GenerateInvoicePdfAsync(int id) => throw new NotSupportedException();
    public Task SyncInventoryAsync(int id) => throw new NotSupportedException();
}
```

**Fix — interfaces split by client need:**

```csharp
// ✅ Each interface represents one capability
public interface IOrderManager
{
    Task<Order> CreateOrderAsync(OrderRequest request);
    Task CancelOrderAsync(int orderId);
    Task RefundOrderAsync(int orderId, decimal amount);
}

public interface IOrderNotifier
{
    Task SendConfirmationEmailAsync(int orderId);
    Task SendShippingNotificationSmsAsync(int orderId);
}

public interface IInvoiceGenerator
{
    Task<byte[]> GenerateInvoicePdfAsync(int orderId);
}

// ✅ NotificationHandler only implements what it actually does
public class NotificationHandler : IOrderNotifier
{
    private readonly IEmailClient _email;
    private readonly ISmsClient _sms;
    public NotificationHandler(IEmailClient email, ISmsClient sms) { _email = email; _sms = sms; }
    public Task SendConfirmationEmailAsync(int id) => _email.SendAsync($"Order {id} confirmed");
    public Task SendShippingNotificationSmsAsync(int id) => _sms.SendAsync($"Order {id} shipped");
}
```

The split lets order management, notification, and invoicing evolve for their own clients. A class may legitimately implement several interfaces when it serves several roles. ISP prevents those roles from being bundled into every client contract.

**Evidence of an ISP problem:** implementations contain unsupported-operation stubs, clients mock members they never call, or an interface change forces unrelated consumers to rebuild and retest. Many one-method interfaces can be the opposite failure when all clients use the same cohesive operation set.

# D — Dependency Inversion Principle

**High-level policy should not depend on low-level details. Both should depend on abstractions.** The policy side owns the contract it needs, and infrastructure implements that contract. Runtime calls can still flow from policy to infrastructure while source-code dependencies point back toward policy.

Without DIP, the `OrderProcessor` chooses SQL persistence, a payment provider, and email infrastructure itself. Those construction decisions make volatile details part of the business module.

**Violation — business logic hardcoded to infrastructure:**

```csharp
// ⚠️ Changing payment provider means rewriting the business class
public class OrderProcessor
{
    private readonly SqlOrderRepository _repo = new();
    private readonly StripePaymentClient _stripe = new(Environment.GetEnvironmentVariable("STRIPE_SECRET_KEY")!);
    private readonly SmtpEmailSender _mailer = new("smtp.company.com");

    public async Task ProcessAsync(Order order)
    {
        await _stripe.ChargeAsync(order.Total, order.Customer.CardToken);
        await _repo.SaveAsync(order);
        await _mailer.SendAsync(order.Customer.Email, "Order confirmed");
    }
}
```

**Fix — depend on abstractions, inject implementations:**

```csharp
// ✅ Business logic depends on interfaces. Infrastructure plugs in from outside.
public class OrderProcessor
{
    private readonly IOrderRepository _repo;
    private readonly IPaymentGateway _payment;
    private readonly INotificationService _notifier;

    public OrderProcessor(
        IOrderRepository repo,
        IPaymentGateway payment,
        INotificationService notifier)
    {
        _repo = repo;
        _payment = payment;
        _notifier = notifier;
    }

    public async Task ProcessAsync(Order order)
    {
        await _payment.ChargeAsync(order.Total, order.Customer.PaymentToken);
        await _repo.SaveAsync(order);
        await _notifier.SendOrderConfirmationAsync(order);
    }
}
```

The dependency direction flips:

```mermaid
flowchart LR
    subgraph Before
        A1[OrderProcessor] --> B1[SqlRepository]
        A1 --> C1[StripeClient]
        A1 --> D1[SmtpSender]
    end
    subgraph After
        A2[OrderProcessor] --> I1[IOrderRepository]
        A2 --> I2[IPaymentGateway]
        A2 --> I3[INotificationService]
        B2[SqlRepository] -.-> I1
        C2[StripeClient] -.-> I2
        D2[SmtpSender] -.-> I3
    end
```

Dependency injection supplies the implementations, but it is not DIP by itself. DIP is the source-dependency rule shown in the diagram: the business policy knows its abstractions, while infrastructure and the composition root know the concrete details.

**Evidence of a DIP problem:** business policy imports provider SDK types, constructs infrastructure dependencies, or changes whenever a storage or transport detail changes. Constructing concrete classes is expected inside a composition root and harmless inside self-contained leaf code. Location and dependency direction determine the design cost.

# How the Principles Reinforce Each Other

The principles overlap without becoming interchangeable. SRP identifies change axes. OCP can stabilize an extension point along one of those axes. ISP keeps a contract aligned with its clients. LSP requires every implementation of that contract to remain substitutable. DIP places those abstractions on the policy side so infrastructure changes do not pull business logic with them.

A single design smell may therefore have several causes. An interface full of unsupported members is both an ISP warning and evidence that implementations cannot satisfy one substitutable contract. A frequently edited policy class may need a clearer responsibility boundary before it needs polymorphism.

# Tradeoffs

| Principle | Useful pressure | Over-application signal |
| --- | --- | --- |
| SRP | Independent actors change independently | Cohesive behavior is scattered across tiny classes |
| OCP | A recurring variant can extend a stable policy | An abstraction predicts variants that have not appeared |
| LSP | One contract supports honest substitution | The hierarchy exists only for code reuse and needs exceptions |
| ISP | Clients see role-specific contracts | Interfaces are split more finely than any client requires |
| DIP | Volatile details depend on stable policy contracts | Every leaf class receives an interface and container registration |

SOLID pays for itself at observed change seams: repeated edits, unstable dependencies, dishonest contracts, or tests dominated by unrelated setup. Concrete, cohesive code remains the simpler choice where no such seam exists. LSP is different from the other tradeoffs: once a subtype relationship is declared, violating its contract is a correctness defect rather than a simplification.

# Pitfalls

- **One method per class.** SRP concerns cohesive change for one actor, not method count.
- **An abstraction for every class.** DIP protects a policy/detail boundary. It does not require indirection around stable leaf code.
- **No switches anywhere.** OCP targets recurring extension pressure. A local, stable switch can express a closed set clearly.
- **Inheritance for reuse.** Shared implementation does not establish behavioral substitutability. Composition often exposes the real contract more honestly.
- **Tiny interfaces by default.** ISP starts from client needs. Splitting a contract without a client boundary only increases navigation and wiring.

# Questions

<!-- qard-id: b055cc3c-336f-4b23-8d92-15e0cc56686f -->
> [!qard]- What is the Single Responsibility Principle?
> The Single Responsibility Principle says that a module should have only one reason to change. In practice, this means that requests to change the module should come from one group of people, such as the finance team or the marketing team, and not from several groups with unrelated needs.
>
> For example, an order class that saves orders, builds the confirmation email and generates the invoice serves several groups at once. An email change requested by marketing can then break the invoice that finance relies on, and testing the invoice means setting up a database and a mail client. Splitting the class lets each part change and be tested alone, while a coordinating service still controls the order of the steps and what happens when one of them fails.
>
> The principle does not limit a class to one method. Behavior that always changes together should stay together, because splitting it scatters one idea across many small classes.
>
> [Robert C. Martin: The Single Responsibility Principle](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html) · [[Home/Software Design/Principles/SOLID#S — Single Responsibility Principle|SOLID: Single Responsibility Principle]]

<!-- qard-id: bc1cad1a-3008-4443-be2f-84d6ca477f40 -->
> [!qard]- What is the Open/Closed Principle?
> The Open/Closed Principle says that a module should be open for extension and closed for modification, which means that an expected kind of new behavior can be added as new code without editing code that already works.
>
> For example, a shipping calculator with one branch per carrier has to be edited and retested for all carriers whenever one is added. If each carrier implements the same "calculate cost" interface, the calculator depends only on that interface, so a new carrier is a new implementation. The place that registers the available carriers may still change, but the calculation flow does not.
>
> A module can be closed only against the kind of change it was designed for, so no design is closed against everything. The abstraction is worth adding when new variants keep arriving. For a small and stable set of cases, a simple conditional is clearer than an extension point that nobody uses.
>
> [Robert C. Martin: The Open Closed Principle](https://blog.cleancoder.com/uncle-bob/2014/05/12/TheOpenClosedPrinciple.html) · [[Home/Software Design/Principles/SOLID#O — Open/Closed Principle|SOLID: Open/Closed Principle]]

<!-- qard-id: 4201952f-bce5-463a-99f8-5356d644dac0 -->
> [!qard]- What is the Liskov Substitution Principle?
> The Liskov Substitution Principle says that code written for a base type must keep working correctly when it receives any subtype. Matching method signatures are not enough, because callers also rely on how the methods behave.
>
> A subtype violates the principle when it does one of these things:
>
> - **Requires more from callers:** the base account accepts any positive deposit, but the subtype rejects deposits below 100.
> - **Delivers less than promised:** the base `save` stores data permanently, but the subtype writes only to a cache, so the data can be lost.
> - **Breaks a rule that always holds:** the base account never has a negative balance, but the subtype allows one.
> - **Fails unexpectedly:** the base account promises that money can be withdrawn, but a fixed-term account always throws an error.
>
> A common sign of a violation is a caller that checks the concrete type before making a call. The usual fix is for the base type to promise only what every subtype can do. For example, if only accounts that support withdrawals implement a withdrawable interface, a transfer service can never receive an account that refuses every withdrawal.
>
> [Robert C. Martin: Solid Relevance](https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html) · [[Home/Software Design/Principles/SOLID#L — Liskov Substitution Principle|SOLID: Liskov Substitution Principle]] · [[Home/Software Design/Paradigms/OOP#Subtyping and Polymorphism|OOP: Subtyping and polymorphism]]

<!-- qard-id: 9087855d-43c2-4858-8941-61698b3fbc3e -->
> [!qard]- What is the Interface Segregation Principle?
> The Interface Segregation Principle says that a client should not be forced to depend on operations it does not use. An interface should therefore contain what one kind of client needs, instead of everything one class can do.
>
> For example, suppose one order interface covers refunds, notifications and invoices. A reminder job that only sends notifications still depends on the whole interface, so a change to the refund operation can force the job to be rebuilt and retested. A class that only delivers notifications also has to implement refunds and invoices, usually with stubs that throw an error. Separate interfaces for refunds, notifications and invoices solve both problems, and one class can still implement several of them when it really has several roles.
>
> Smaller is not always better, though. If all clients use the same operations together, splitting them only adds more types to navigate and wire together.
>
> [Robert C. Martin: Solid Relevance](https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html) · [[Home/Software Design/Principles/SOLID#I — Interface Segregation Principle|SOLID: Interface Segregation Principle]]

<!-- qard-id: 5ceb3536-e09b-4c5c-8b1f-cf1fdaa66aa3 -->
> [!qard]- What is the Dependency Inversion Principle?
> The Dependency Inversion Principle says that high-level business logic should not depend directly on low-level details, such as a particular database. Both should depend on an abstraction, usually an interface, that describes what the business logic needs.
>
> For example, if user registration calls a database library directly, replacing the database means editing the registration code, and testing its rules requires a real database. Instead, registration can define a user store interface with operations such as "find by email" and "save", and the database code implements that interface. The database can then be replaced, or a test can use an in-memory store, without changing the registration rules.
>
> The direction of the code dependency is what gets inverted. Before, registration depended on the database code. Now registration depends only on its own interface, and the database code depends on that interface because it implements it. At runtime, registration still calls the database through that interface.
>
> An interface is not worth adding around every class. It pays off between business logic and details that are likely to change or make testing hard, while a simple and stable helper can be used directly.
>
> [Martin Fowler's site: DIP in the Wild](https://martinfowler.com/articles/dipInTheWild.html) · [[Home/Software Design/Principles/SOLID#D — Dependency Inversion Principle|SOLID: Dependency Inversion Principle]]

<!-- qard-id: 9c826ad5-7f43-44d5-ac59-d71ea7188e67 -->
> [!qard]- What is the difference between dependency inversion and dependency injection?
> Dependency inversion is a design principle that says business logic should depend on an interface it defines, not on infrastructure details. Dependency injection is a technique in which an object receives its collaborators from outside instead of creating them. Inversion decides which way the code dependencies point, while injection decides how an object gets the collaborators it uses.
>
> In an order system, inversion means that order processing defines a payment gateway interface and the provider's client implements it, so changing the provider does not change the business logic. Injection means that the payment client is passed into the order processor's constructor, so a test can pass in a fake client instead.
>
> Each can exist without the other. If the constructor asks for one provider's concrete client, that is injection, but the business logic still depends on that provider. If the business logic uses its own interface but looks up the implementation through a service locator, that is inversion without injection. The two are often used together because injection is a convenient way to supply the implementation behind the interface.
>
> [Martin Fowler's site: DIP in the Wild](https://martinfowler.com/articles/dipInTheWild.html) · [[Home/Software Design/Principles/SOLID#D — Dependency Inversion Principle|SOLID: Dependency Inversion Principle]] · [[Home/Software Architecture/Patterns/Dependency Injection|Dependency Injection]]

<!-- qard-id: 4fb02c90-3b3e-4041-937b-7f35dd3a00d8 -->
> [!qard]- What is the difference between coupling and cohesion?
> Coupling is how much one module depends on other modules, while cohesion is how closely the things inside one module belong together. A good design has low coupling and high cohesion, because then most changes stay inside one module.
>
> Suppose an online shop has an order module and a payment module:
>
> - **High coupling:** the order module reads the payment module's database tables directly, so changing a table breaks orders. If the order module only calls an operation such as "charge this order", the payment module can change its tables freely.
> - **High cohesion:** the payment module contains charges and refunds, which belong to one purpose and change for the same reasons. A "utilities" module that mixes tax rules, emails and date formatting has low cohesion, because unrelated changes keep meeting in the same place.
>
> Low cohesion often leads to high coupling. When the payment rules are scattered across several modules, each of those modules is less cohesive, and one new rule means changing all of them at once.
>
> Coupling cannot be zero, because modules have to work together. The aim is to depend on a small and stable interface instead of another module's internal details. Splitting everything into tiny modules does not help either, because closely related code then has to communicate across module boundaries.
>
> [Microsoft: Use domain analysis to model microservices](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis) · [[Home/Software Architecture/Patterns/Design Patterns/GRASP#The Nine Principles|GRASP: Low Coupling and High Cohesion]]

# References

- [Architectural Principles](https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/architectural-principles)
- [Clean Architecture](https://www.pearson.com/en-us/subject-catalog/p/Martin-Clean-Architecture-A-Craftsman-s-Guide-to-Software-Structure-and-Design/P200000009528?view=educator)
