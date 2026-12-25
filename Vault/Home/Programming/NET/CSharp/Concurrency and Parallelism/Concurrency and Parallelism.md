---
topic: [Programming]
subtopic: [NET]
priority: High
status: New
tags: [FolderNote]
publish: true
level: ["4"]
qard-deck: "Programming"
qard-topic: "NET/CSharp/Concurrency and Parallelism/Concurrency and Parallelism"
flashcard_uid: "4b1835fe"
created: "2026-02-18T20:04:43.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.321Z"
---

Concurrency describes program structure: several operations can be in progress during the same period. Parallelism describes execution: several operations run at the same instant. A single core can interleave concurrent work but cannot execute it in parallel.

That distinction drives the .NET choices in this folder. Asynchronous composition keeps I/O waits from occupying threads. Controlled parallelism gives CPU work access to multiple cores. Mixing the two models usually adds threads without making the workload finish sooner.

```datacorejsx
const { FolderStructureMap } = await dc.require("Assets/components/devbook-folder-map.jsx");
return FolderStructureMap;
```

# Composition versus Simultaneous Execution

A single thread can compose overlapping I/O without running two instructions at once:

1. At 0 ms, request A sends an HTTP call and registers its continuation with `await`. The thread returns to the scheduler.
2. At 1 ms, the same thread starts request B and yields at its `await`.
3. At 40 ms, B's socket completion makes its continuation runnable. The thread processes it.
4. At 52 ms, A becomes runnable and the thread resumes it.

Both requests were in flight together. The thread still executed one continuation at a time because the overlap came from the operating system and network.

CPU work crosses a different boundary. This loop partitions the pixels and schedules workers through the [[Home/Programming/NET/CSharp/Concurrency and Parallelism/ThreadPool|ThreadPool]]. Multiple workers can execute `Sharpen` simultaneously on different cores:

```csharp
Parallel.For(
    fromInclusive: 0,
    toExclusive: pixels.Length,
    new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount },
    i => pixels[i] = Sharpen(pixels[i]));
```

That is useful only when `Sharpen` does enough computation to repay partitioning and scheduling overhead. For socket waits, adding worker threads consumes resources without making the remote service respond sooner.

![[Programming/Programming-Concurrency and Parallelism-18120000.png|theme-aware]]

> [!WARNING] Diagram caveat
> The “not concurrent, parallel” quadrant does not fit these definitions. Simultaneous execution is necessarily concurrent. The visual is useful only for contrasting interleaving with simultaneous execution.

# Choosing the Execution Model

## Mental Model

- I/O-bound work usually needs asynchronous APIs rather than more worker threads.
- CPU-bound work may benefit from partitioning across a measured degree of parallelism.
- Cancellation belongs to the operation's full ownership chain.
- Shared mutable state needs an ownership rule before it needs a faster lock.

## Choosing Options for the Same Requirement

The workload and failure boundary come first. The primitive comes after that.

| Requirement | Viable options | Prefer | Avoid |
|---|---|---|---|
| Many independent external I/O calls with low latency target | Sequential `await`, `Task.WhenAll`, bounded fan-out (`SemaphoreSlim` + `WhenAll`) | `Task.WhenAll` for moderate fan-out. Bounded fan-out when dependency limits or connection pools can saturate | Unbounded `WhenAll` over large sets. `Parallel.ForEachAsync` for pure I/O without explicit limit rationale |
| CPU-heavy per-item processing on large datasets | Sequential loop, `Parallel.For` / `Parallel.ForEach`, `Parallel.ForEachAsync`, PLINQ | `Parallel.For` / `Parallel.ForEach` for synchronous CPU work. `Parallel.ForEachAsync` only when each body is asynchronous. PLINQ for declarative batch transforms | Running heavy CPU loops directly in a hot request path without limits |
| Serialize access to shared mutable state | `lock`, `SemaphoreSlim`, `Channel<T>` single-consumer pipeline, immutable snapshots | `lock` for short synchronous sections. `SemaphoreSlim` for async call chains. `Channel<T>` when buffering or backpressure is also required | Mixing `lock` with async waiting patterns. Coarse global locks around I/O |
| Stop work on timeout or caller disconnect | Caller token only, `CancelAfter`, linked tokens | Caller token by default. Linked token when combining caller cancellation and local SLA timeout | Creating nested linked token sources inside tight loops |
| Run work beyond request lifetime | `Task.Run`, in-process queue (`Channel<T>` + `BackgroundService`), isolated worker with a durable broker | In-process bounded queue when admission control is enough and shared process capacity is acceptable. Isolated worker when request-serving capacity needs protection | Fire-and-forget `Task.Run`. Treating an in-process queue as durable or resource-isolated |

# Coordination Patterns

A coordination mechanism must make ownership and failure visible. Merely removing the immediate race is not enough.

| Mechanism | Workload | Backpressure | Ownership | Cancellation | Starvation | Failure behavior |
|---|---|---|---|---|---|---|
| [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Channels\|`Channel<T>`]] | Async producer-consumer handoff | A bounded channel waits or drops by policy | Writers submit. Readers drain. A single reader can own mutable state | Each wait accepts a token. `Complete` ends the stream | FIFO items do not imply fair writers or readers | `Complete(error)` exposes a terminal error. An uncaught item failure can stop the consumer pump |
| [[Home/Programming/NET/CSharp/Concurrency and Parallelism/ThreadPool\|ThreadPool]] / [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Tasks\|`Task`]] | Scheduled work and async composition. CPU partitioning belongs to [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Parallelism\|parallelism]] | None: callers must bound fan-out or queueing | The pool owns worker threads. The caller owns task observation | Cooperative through a token passed into the operation | Blocking pool workers can starve unrelated continuations | Exceptions are captured by `Task` and surface when observed or awaited |
| [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Tasks\|`TaskCompletionSource<T>`]] | Adapt one callback, event, or external completion into a task | None: it represents one completion, not a work queue | The adapter owns `TrySetResult`, `TrySetException`, and `TrySetCanceled` | The adapter must register cancellation explicitly | No contender-fairness guarantee. `RunContinuationsAsynchronously` avoids running continuations inline on the completing thread | The producer chooses exactly one terminal result. Later `TrySet*` calls lose the race |
| [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Locking\|`lock` / `Monitor`]] | Short synchronous access to shared state | `Monitor.Wait` can gate a condition, but it does not bound incoming work | The entering thread owns the monitor and must exit it | `lock` has no token. A timed `Monitor.TryEnter` covers waits that must be bounded | No strict acquisition fairness. Long holders can starve contenders and form [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Deadlocks\|deadlocks]] | Exit occurs during stack unwinding, but partial state mutations are not rolled back |
| `Barrier` | Fixed participants meeting at phase boundaries | None: every participant waits for the phase | Each registered participant must signal exactly once per phase | `SignalAndWait` accepts a token, but cancellation does not complete work for other participants | One delayed or missing participant stalls the phase | Post-phase callback failures surface as `BarrierPostPhaseException` |
| `ReaderWriterLockSlim` | Read-heavy synchronous state with rare writes | None: queued callers only wait for ownership | The entering thread owns its read, upgradeable-read, or write lock | No token. `TryEnter*Lock` can impose a timeout | Writers are favored over new readers, but strict fairness is not promised | Recursion and ownership errors throw. Failed mutations still require application-level recovery |

[[Home/Programming/NET/CSharp/Concurrency and Parallelism/Semaphore|`SemaphoreSlim`]] fits a concurrency limit rather than exclusive ownership. [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Mutex|Mutex]] pays for an operating-system handle when ownership must cross a process boundary. Neither provides durable queueing or removes deadlock risk from a multi-lock design.

## Decision Walkthroughs

### Fan out 500 HTTP calls

The dependency's capacity sets the useful fan-out, not the size of the input collection. The cap starts conservative and is tuned from latency and rejection data. When output order matters, `Task.WhenAll` already preserves it: its results follow the order of the supplied tasks even though completion order will vary.

```csharp
public async Task<IReadOnlyList<UserDto>> LoadUsersBoundedAsync(
    IReadOnlyList<int> ids,
    int maxConcurrency,
    CancellationToken cancellationToken)
{
    using var gate = new SemaphoreSlim(maxConcurrency);

    var tasks = ids.Select(async id =>
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            return await _client.GetUserAsync(id, cancellationToken);
        }
        finally
        {
            gate.Release();
        }
    });

    return await Task.WhenAll(tasks);
}
```

### Improve throughput of CPU transforms

`Parallel.For` or `Parallel.ForEach` fits synchronous CPU work. `Parallel.ForEachAsync` earns its async machinery only when each body awaits. PLINQ can keep a pure batch transform readable.

In a server, an in-process bounded queue limits admission but still consumes the same CPU and memory as request handling. Sustained CPU work needs an isolated worker process or service when request-serving capacity must be protected.

### Protect shared state in an async flow

A short synchronous critical section belongs behind a [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Locking|lock]]. If ownership must span an `await`, `SemaphoreSlim.WaitAsync` can represent the gate, though holding any gate across I/O widens the contention window. A single-consumer [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Channels|channel]] is often clearer when ordered mutation and buffering are both part of the requirement.

# Questions

<!-- qard-id: beccd0f9-7a5c-4599-a9b4-146afaadd095 -->
> [!qard]- What is the difference between concurrency and parallelism in practice?
> Concurrency means several operations are in progress during the same period, even if only one runs at any instant. Parallelism means several operations run at the same instant on different cores. Parallel execution is always concurrent, but concurrent work need not be parallel.
>
> | Aspect | Concurrency | Parallelism |
> |---|---|---|
> | What it describes | How work is structured: operations overlap in time, and their steps can interleave | How work executes: operations run simultaneously |
> | Hardware required | Possible on a single thread or core | Requires multiple cores |
> | Typical .NET use | Asynchronous I/O: a thread starts an operation, yields at `await` and runs other work while the operating system waits | CPU-bound work split across cores, such as `Parallel.For` over independent items |
> | What it improves | Progress continues during waits, without a thread held for each wait | Elapsed time of computation that divides into independent parts |
>
> For example, one thread can start two HTTP requests, yield at each `await` and resume each request when its response arrives. Both requests are in flight together, yet the thread runs one continuation at a time. Extra threads would not make the remote service respond sooner. Parallelism pays off only when there is enough independent CPU work to repay the cost of partitioning and scheduling it.
>
> [Microsoft: Asynchronous programming](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/) · [Microsoft: Parallel programming in .NET](https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/) · [Microsoft: Task-based asynchronous programming](https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/task-based-asynchronous-programming)

<!-- qard-id: 3bf659b3-17cf-4180-b64e-412fee53115f -->
> [!qard]- What is the difference between CPU-bound and I/O-bound work?
> Both terms say where an operation spends its time. CPU-bound work spends the time computing, so the processor is busy executing the method's own instructions throughout. I/O-bound work spends the time waiting for a reply from something outside the program, such as a disk, a database or a remote server, so the method has nothing to execute until the reply arrives.
>
> | Aspect | CPU-bound | I/O-bound |
> |---|---|---|
> | Example | Resizing an image already in memory. | Running a database query. |
> | How to tell | A faster processor finishes the work sooner. | A faster processor changes almost nothing, because the time goes to waiting. |
> | Fitting tool | Another thread, because computing occupies the thread that runs it. Separate cores let several computations run at once. | `async` and `await`, because the thread is free for other work until the reply arrives. |
>
> [Microsoft: Asynchronous programming scenarios](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/async-scenarios) · [Microsoft: Implementing the Task-based Asynchronous Pattern](https://learn.microsoft.com/en-us/dotnet/standard/asynchronous-programming-patterns/implementing-the-task-based-asynchronous-pattern)

<!-- qard-id: 5c09ef7b-cd74-4db0-949e-ea7e4e8605db -->
> [!qard]- What should be checked before choosing `Task`, `lock`, `Parallel`, or `Channel`?
> Three checks drive the choice: whether the work waits on I/O or uses CPU, whether threads share mutable state, and which code owns completion, cancellation and failure.
>
> | Check | Fits | Reason |
> |---|---|---|
> | The work mostly waits on I/O | `Task` with `await` | The thread is released while the operation waits, and more threads would not make the I/O finish sooner |
> | The work is independent CPU computation large enough to split | `Parallel` with a measured degree of parallelism | Several cores compute at once, but small or contended work may not repay partitioning and scheduling |
> | Threads change shared mutable state in a short synchronous step | `lock` | Only one thread at a time performs the change, but a `lock` cannot be held across `await` |
> | Producers hand work to separate consumers | Bounded `Channel<T>` | It buffers items and fixes an overload policy: producers wait or items are dropped |
>
> Ownership applies to every option. Some code must await or otherwise observe each task so that its exceptions surface. That code also passes a cancellation token into the operation and, for a channel, calls `Complete` after the last write. Without such an owner, a task can fail unnoticed and a channel reader can wait forever for items that will never arrive.
>
> [Microsoft: Asynchronous programming](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/) · [Microsoft: Task-based asynchronous programming](https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/task-based-asynchronous-programming) · [Microsoft: Parallel programming in .NET](https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/) · [Microsoft: `lock` statement](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/lock) · [Microsoft: Channels](https://learn.microsoft.com/en-us/dotnet/core/extensions/channels)

> [!qard]- How does a single-threaded event loop handle many I/O operations at once?
> A single-threaded event loop handles many I/O operations at once because its thread does not stop to wait for each one. The thread starts an operation, moves on to other work and returns when the operating system reports that the reply has arrived. Most of an I/O operation's time is waiting, so one thread can serve many operations in turn.
>
> For example, a web server receives two requests that both need the database:
>
> 1. The loop runs request A until it needs data. Request A sends its query without blocking, registers the code that should run after the reply and gives control back to the loop.
> 2. The thread is free, so the loop runs request B in the same way. Both queries are now in progress.
> 3. No code is ready to run, so the loop asks the operating system to wake it when any reply arrives.
> 4. The reply for B arrives first, so the loop finishes B. It finishes A when the reply for A arrives.
>
> Only one piece of code runs at any moment, so this is concurrency without parallelism. A waiting connection needs only a small record instead of its own thread, which saves memory and thread switching. Computation does not get faster, because all code on the loop shares one thread.
>
> File access often has no equivalent non-blocking operation, so many runtimes hand it to a small pool of worker threads that report back to the loop.
>
> [libuv: Design overview](https://docs.libuv.org/en/v1.x/design.html) · [Node.js: Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop) · [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Concurrency and Parallelism#Composition versus Simultaneous Execution|Composition versus simultaneous execution]]

> [!qard]- What blocks an event loop, and how is that prevented?
> An event loop is blocked by any code that keeps its only thread busy or waiting without giving control back. Blocking is prevented by using asynchronous I/O, moving heavy work off the loop's thread and limiting how much input one request can send. The effect reaches every request, because a calculation that takes one second can delay all other tasks by up to one second.
>
> | Cause | Example | Prevention |
> |---|---|---|
> | Synchronous I/O | A database driver that holds the loop's thread until the query returns. | Use an asynchronous version of the call, or run the blocking call on a worker thread. |
> | Heavy computation | Image processing on the loop's thread. | Move the work to another thread or process that can use a separate core. |
> | Unbounded input | Parsing a very large JSON document sent by a client. | Limit the input size. |
>
> Marking a function as asynchronous is not enough. Control returns to the loop only when the function ends or waits for something unfinished, and a calculation never waits. A calculation that must stay on the loop can be split into small steps so that other tasks run in between, although its total time does not get shorter.
>
> A blocked loop shows up as slow responses on all requests at once, including simple ones, and measuring how late scheduled callbacks run confirms it.
>
> [Node.js: Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop) · [Python: Developing with asyncio](https://docs.python.org/3/library/asyncio-dev.html) · [[Home/Programming/NET/CSharp/Concurrency and Parallelism/Concurrency and Parallelism#Choosing the Execution Model|Choosing the execution model]]

> [!qard]- What is the difference between a process and a thread?
> A process is a running program with its own memory, while a thread is one line of execution inside a process. Processes are isolated from each other, but all threads of a process share its memory. Threads therefore exchange data more easily, while processes contain failures better.
>
> | Aspect | Process | Thread |
> |---|---|---|
> | Memory | Has its own address space, which other processes normally cannot access. | Shares the memory of its process but has its own stack for local variables. |
> | Exchanging data | Goes through the operating system, for example through a pipe or a socket. | Reads and writes the same objects directly. |
> | Main risk | Sending data between processes adds work and delay. | Two threads can change the same data at once, so access needs coordination, such as a lock. |
> | Crash | Usually leaves other processes running. | A fault such as an invalid memory access usually ends the whole process with all its threads. |
> | Cost | Heavier to create and switch between. | Lighter, because the memory and open files are already there. |
>
> For example, a browser can run pages in separate processes, so a page that crashes does not close the whole browser. A web server can instead handle requests on several threads, which lets all of them use the same in-memory cache.
>
> Every process has at least one thread. The operating system schedules threads, so threads of one process can run at the same time on different cores.
>
> [Microsoft: About processes and threads](https://learn.microsoft.com/en-us/windows/win32/procthread/about-processes-and-threads) · [Linux manual: pthreads](https://man7.org/linux/man-pages/man7/pthreads.7.html) · [Chromium: Multi-process architecture](https://www.chromium.org/developers/design-documents/multi-process-architecture/)

> [!qard]- What is backpressure?
> Backpressure is a signal from an overloaded consumer that makes the producer slow down or stop sending. It is needed because work that arrives faster than it can be processed has to wait somewhere, and that waiting work keeps growing.
>
> For example, a service receives 100 images per second but can resize only 60. The queue grows by 40 images every second, so after one minute 2,400 images are waiting and a new image waits 40 seconds. Without a limit, memory eventually runs out, and many results arrive after the user has already given up.
>
> The usual solution is a queue with a maximum size. When the queue is full, the system has to choose what happens next:
>
> - **Block:** the producer waits for free space. This fits a producer that can pause, such as a job reading a file.
> - **Reject:** the producer gets an error at once, such as `429` or `503`, and can try again later. This fits a public API, whose clients cannot simply be paused.
> - **Drop:** the oldest or newest item is discarded. This fits data that can be lost, such as frequent position updates. Dropping protects the consumer, but unlike the other two it does not tell the producer to slow down.
>
> A larger queue helps only with short bursts. If the producer stays faster on average, any queue fills up, so the consumer needs more capacity or the producer has to send less.
>
> [Reactive Manifesto: Back-pressure](https://www.reactivemanifesto.org/glossary) · [Google SRE: Addressing cascading failures](https://sre.google/sre-book/addressing-cascading-failures/)

# References

- [Concurrency Is Not Parallelism](https://go.dev/talks/2012/concurrency.slide)
- [Managed threading best practices](https://learn.microsoft.com/en-us/dotnet/standard/threading/managed-threading-best-practices)
- [Threading in C#](https://www.albahari.com/threading/)
