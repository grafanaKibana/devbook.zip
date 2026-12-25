---
topic: [Software Design]
subtopic: [Testing]
level: ["2"]
priority: High
status: New
publish: true
qard-deck: "Software Design"
qard-topic: "Testing/Testing Pyramid"
created: "2026-08-10T10:51:19.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-08-10T14:00:19.745Z"
---

The testing pyramid arranges checks by feedback speed, fidelity, and maintenance cost. Narrow tests near the code are usually cheap and diagnostic. Broad tests across deployed boundaries prove more wiring but fail for more possible reasons. The shape is a heuristic rather than a fixed ratio, so the useful mix follows architecture and the cost of each missed defect.

![[Assets/Excalidraw/Testing Pyramid.excalidraw|800|center]]

| Layer | Purpose | Relative quantity | Speed | Cost and failure diagnosis |
| --- | --- | --- | --- | --- |
| Unit | Verify branching rules and small behaviors without real I/O | Many | Fastest. Normally milliseconds | Cheapest to run and maintain. Failures usually identify one behavior |
| Integration / service | Verify components and real boundaries such as persistence, serialization, messaging, or an in-process API | Fewer | Slower. Setup and I/O dominate | More environment and data management. Failures can span several components |
| End-to-end / UI | Verify a critical user journey through the assembled system | Few | Slowest | Highest setup, runtime, and maintenance cost. Failures have the widest diagnostic surface |

Move an assertion downward only when the lower layer can expose the same failure. A price rule belongs in a unit test. A database constraint needs the actual relational boundary. Checkout routing through browser, API, identity, and payment needs a small number of end-to-end checks. A service dominated by SQL or protocol adapters may reasonably contain more integration tests than unit tests without violating the model.

An inverted suite asks broad UI tests to cover branches that a lower boundary could verify more cheaply. The result is slow feedback and a wide diagnostic surface. Keep end-to-end coverage for critical journeys, integration coverage for real boundaries, and local tests for decisions. Duration, rerun rate, maintenance effort, and escaped defects are better signals than layer percentages.

# Questions

> [!qard]- Why does the testing pyramid have more unit tests than end-to-end tests?
> The testing pyramid has more unit tests because they are the cheapest way to check most behavior. A unit test runs in milliseconds and its failure usually points to one behavior, while an end-to-end test is slow, costly to maintain and can fail for many unrelated reasons.
>
> The number of cases also matters. A pricing rule may have ten combinations of inputs, and ten unit tests can check them almost instantly. Checking the same combinations through a browser would repeat login, navigation and checkout ten times, and a failure could come from the price rule, the network, the test data or the page itself.
>
> End-to-end tests are still needed because only they show that the assembled system works. A few of them cover critical journeys such as checkout, and integration tests in the middle layer check real boundaries such as the database or a message format. Each check belongs in the lowest layer that can still expose the failure.
>
> [Ham Vocke: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) · [[Home/Software Design/Testing/Testing Pyramid|Testing Pyramid]]

> [!qard]- When is the testing pyramid the wrong shape for a test suite?
> The testing pyramid is the wrong shape when most bugs would appear where components connect, such as in database queries or messages between services, and there is little logic to test in isolation. Such a system reasonably has more integration tests than unit tests.
>
> For example, a service that mainly reads and writes a database has few rules of its own. A unit test with a mocked database passes even if the SQL is wrong, so only a test against a real database can catch the mistake. A service that calculates prices is the opposite case, because its many rules can be checked without a database, so the usual pyramid fits.
>
> This is not a reason to check business rules through the UI. A suite made mostly of UI tests gives slow feedback, and its failures are hard to trace to a cause.
>
> The pyramid is a guide to cost, not a required ratio. A mix needs changing when the suite is slow, tests are often rerun because they fail randomly, maintenance takes too much time or defects still reach production.
>
> [Martin Fowler: On the Diverse And Fantastical Shapes of Testing](https://martinfowler.com/articles/2021-test-shapes.html) · [[Home/Software Design/Testing/Testing Pyramid|Testing Pyramid]]

# References

- [The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
