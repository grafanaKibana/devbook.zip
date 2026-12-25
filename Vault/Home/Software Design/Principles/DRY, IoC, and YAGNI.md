---
topic: [Software Design]
subtopic: [Principles]
aliases: [DRY, YAGNI, IoC (Holywood Principle), IoC (Hollywood Principle)]
level: ["4"]
priority: High
status: In Progress
publish: true
qard-deck: "Software Design"
qard-topic: "Principles/DRY, IoC, and YAGNI"
created: "2026-08-10T10:51:19.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-08-10T08:06:35.019Z"
---

DRY, Inversion of Control, and YAGNI control different design costs. **DRY** keeps one authoritative representation of knowledge that must change together. **Inversion of Control (IoC)** lets a framework or composition root decide when application code is created and called. **YAGNI** defers features and flexibility that have no current requirement.

They are checks, not absolute laws. DRY does not require extracting every repeated line, IoC does not require an interface for every class, and YAGNI does not forbid tests or deliberate design at expensive-to-change boundaries.

# DRY

DRY means *Don't Repeat Yourself*: each piece of knowledge should have one authoritative representation. The target is duplicated business rules or decisions, not visual similarity.

Two validators can contain identical code and still represent different knowledge. User names and product names may both reject blanks today but evolve under different policies tomorrow. Merging them creates accidental coupling. The same tax calculation copied into checkout and invoicing is different: it creates two authorities for one rule and makes partial updates likely.

```csharp
// Same knowledge in two workflows belongs behind one rule.
public static class EmailRules
{
    public static bool IsValid(string value) =>
        !string.IsNullOrWhiteSpace(value) && value.Contains('@');
}
```

The boundary is intent. A shared helper is justified when its callers must change together for the same reason. Local duplication is safer when meanings may diverge. Premature extraction often produces flag-heavy helpers, low-cohesion `Utils` classes, or shared domain models that couple independent bounded contexts.

# Inversion of Control (IoC)

IoC moves control over construction or invocation out of application classes. Instead of `OrderService` constructing a repository and email sender, a composition root registers implementations and the framework supplies them when it creates the service. The “Hollywood Principle” summarizes the callback direction: *don't call us, we'll call you*.

```csharp
public sealed class OrderService(IOrderRepository repository, IEmailSender emailSender)
{
    // Required collaborators are explicit in the constructor.
}

builder.Services.AddScoped<IOrderRepository, SqlOrderRepository>();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
```

IoC is the principle. [[Home/Software Architecture/Patterns/Dependency Injection|Dependency Injection]] is its common implementation technique. The [[Home/Software Design/Principles/SOLID|Dependency Inversion Principle]] is different: it says high-level policy should depend on abstractions. Manual composition can follow DIP without a container, while a container can still produce a poor design if dependencies are hidden or lifetimes are wrong.

Constructor injection keeps required dependencies visible. Service Locator hides them behind global resolution and leaves runtime configuration as the only way to discover what a class needs. Large constructors and circular dependency graphs are not reasons to hide dependencies. They expose responsibilities or boundaries that need repair.

# YAGNI

YAGNI means *You Aren't Gonna Need It*: a hypothetical future requirement does not justify a feature, abstraction, configuration system, or extension point today. Unused flexibility still has to be understood, tested, migrated, secured, and maintained.

```csharp
// One required report format needs one direct implementation.
public sealed class ReportService
{
    public Report Generate(ReportRequest request) => GeneratePdf(request);
}
```

An interface, factory, registry, and plugin configuration become justified when a real second format arrives and its differences are known. Designing that abstraction earlier guesses at variation and often bakes the first implementation's assumptions into a supposedly generic contract.

YAGNI applies to speculative features, not engineering practices that protect current behavior. Tests, refactoring, validation, and security controls serve present requirements. Expensive-to-change contracts also deserve earlier thought: public APIs, database schemas, wire protocols, and security boundaries can make later correction materially harder than a local refactor.

# How the principles interact

| Tension | Decision |
| --- | --- |
| DRY suggests extraction. YAGNI suggests waiting | Extract when repeated code represents the same knowledge and must change together. Wait when only the syntax matches or future variation is speculative. |
| IoC suggests a seam. YAGNI resists extra abstractions | Keep framework-owned construction at real boundaries. Do not add an interface or factory solely because a container can register it. |
| DRY increases reuse. Independence limits coupling | Share stable rules within one ownership boundary. Duplicate small adapters when separate contexts must evolve independently. |
| YAGNI defers flexibility. Irreversible choices need foresight | Defer cheap internal extension points. Design public, persistent, wire, and security contracts against known change costs. |

A practical sequence starts with the current requirement. Identify the knowledge that must remain consistent, then decide who owns construction and control flow. YAGNI removes hypothetical work, DRY removes competing authorities, and IoC places the remaining runtime coordination at an explicit boundary.

# Questions

<!-- qard-id: 3aa3de63-2283-4ec6-b660-1efb6e83b3b0 -->
> [!qard]- When does applying DRY do more harm than good?
> Applying DRY ("Don't Repeat Yourself") does more harm than good when the repeated code only looks the same but represents different rules. DRY is about keeping each rule in one place, so merging unrelated rules ties together code that needs to change for different reasons.
>
> For example, user names and product names may both reject blank values today. If they share one validator and product names later need different rules, the validator gets a flag and an extra branch. More differences add more flags, until a change for one caller can break the other, while two small separate validators would have stayed easy to change.
>
> A useful test is whether all copies must change together for the same reason. A tax calculation used in checkout and invoicing passes this test and belongs in one place, because updating only one copy would produce inconsistent totals. When the answer is unclear, keeping the duplication for a while is usually cheaper than undoing a wrong abstraction.
>
> A wrong abstraction can be undone by copying its code back into each caller and deleting what that caller does not use. Only the rules that really match are then extracted again.
>
> [Sandi Metz: The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction) · [[Home/Software Design/Principles/DRY, IoC, and YAGNI#DRY|DRY]]

<!-- qard-id: 96c43eda-2d6b-46b9-b884-51252ab4d8c9 -->
> [!qard]- How is YAGNI balanced against designing for change?
> YAGNI ("You Aren't Gonna Need It") is balanced against designing for change by asking how expensive a decision would be to change later. Features and flexibility that are cheap to add later should wait until they are needed, while decisions that are hard to reverse deserve careful design early.
>
> - **Cheap to change later:** if only one report format is required, a direct implementation is enough. When a second format arrives, its real differences are known, so the shared interface does not have to be guessed.
> - **Expensive to change later:** public APIs, database schemas, message formats and security boundaries need early thought, because other systems or stored data come to depend on them.
>
> Waiting pays off because unused flexibility has to be understood, tested and maintained even if the guess was right, and it has to be reworked if the guess was wrong.
>
> YAGNI is not a reason to skip tests, refactoring, validation or security controls, because they serve current needs. Tests and refactoring also keep later changes cheap, which is what makes waiting safe.
>
> [Martin Fowler: Yagni](https://martinfowler.com/bliki/Yagni.html) · [[Home/Software Design/Principles/DRY, IoC, and YAGNI#YAGNI|YAGNI]] · [[Home/Software Design/Principles/DRY, IoC, and YAGNI#How the principles interact|How the principles interact]]

# References

- [The Pragmatic Programmer](https://pragprog.com/titles/tpp20/the-pragmatic-programmer-20th-anniversary-edition/)
- [Inversion of Control Containers and the Dependency Injection Pattern](https://martinfowler.com/articles/injection.html)
- [Extreme Programming Explained](https://www.pearson.com/en-us/subject-catalog/p/extreme-programming-explained-embrace-change/P200000000118/9780321278654)
