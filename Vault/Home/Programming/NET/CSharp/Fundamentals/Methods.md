---
topic: [Programming]
subtopic: [NET]
level: ["4"]
priority: Medium
status: In Progress
publish: true
qard-deck: "Programming"
qard-topic: "NET/CSharp/Fundamentals/Methods"
flashcard_uid: "a3e803d0"
created: "2026-02-15T16:27:13.000Z"
modified: "2026-11-28T20:47:13.855Z"
published: "2026-07-08T13:14:17.325Z"
---

Methods define where behavior begins and what data may cross the boundary. The parameter list is part of that contract. By-value parameters isolate the caller's variable, `ref` and `out` expose it for reassignment, and `in` exposes storage as readonly. `params` changes how an expanded argument list is collected at the call site.

Inheritance adds a separate question: which implementation runs? `virtual` and `override` use runtime dispatch. `new` hides a member and leaves selection to the compile-time type of the reference. Similar syntax, very different behavior.

# Input Parameters

## Ref

`ref` aliases the caller's storage rather than copying its current value into a new parameter variable.

- The caller must initialize the variable.
- The method can read and write the variable.

For reference types, `ref` allows the callee to replace the caller's reference rather than only mutate the referenced object:

```csharp
class MyClass {}

static void ModifyReference(ref MyClass obj)
{
    obj = new MyClass();
}

var myObj = new MyClass();
ModifyReference(ref myObj);
```

For value types, `ref` allows the callee to update the caller's variable:

```csharp
static void InitializeAndModify(ref int value)
{
    value = 10;
}

int num = 0;
InitializeAndModify(ref num);
```

## In

`in` is a readonly by-reference parameter. It can avoid copying a large struct, though the compiler may still create a temporary for argument expressions that are not variables.

- The caller must initialize the argument.
- The method can read, but cannot assign to the parameter.
- It is most useful when measurements show that copying a large readonly struct matters.

```csharp
static void ProcessData(in int value)
{
    // value = 10; // Compile-time error
    Console.WriteLine(value);
}
```

## Out

`out` also aliases caller storage, but the value flows outward. The caller need not initialize it, and every normal return path must assign it. This supports `Try*` APIs that separate success from the produced value.

```csharp
static bool TryDivide(int a, int b, out int result)
{
    if (b == 0) { result = 0; return false; }
    result = a / b;
    return true;
}

if (TryDivide(10, 2, out var quotient))   // 'quotient' declared inline
    Console.WriteLine(quotient);           // 5
```

`Dictionary.TryGetValue` shows the boundary well: a missing key is expected input, so a Boolean result is clearer than an exception.

## Params

`params` lets callers provide zero or more arguments without constructing the parameter collection explicitly. C# 13 extended the feature beyond arrays to recognized collection types.

- Must be the last parameter in the method signature.
- Individual arguments or no arguments use expanded form, which constructs the declared `params` collection at the call site.
- Normal form accepts one expression implicitly convertible to the declared parameter type. An array works only when that array-to-parameter conversion exists, including the applicable array-to-span conversion.

```csharp
static int Sum(params int[] numbers)
{
    int total = 0;
    foreach (var n in numbers)
        total += n;
    return total;
}

Sum(1, 2, 3);   // 6
Sum();           // 0
Sum(new[] { 4, 5 }); // 9 — explicit array also works
```

C# 13 permits collection types such as `Span<T>`, `ReadOnlySpan<T>`, and types with a suitable collection-builder shape. Allocation behavior still depends on the declared parameter type and whether the call uses expanded or normal form.

```csharp
static int Sum(params ReadOnlySpan<int> numbers)
{
    int total = 0;
    foreach (var n in numbers)
        total += n;
    return total;
}
```

# Inheritance Method Keywords

## Virtual

`virtual` marks a base implementation as an extension point. Calls through a base reference still select the most-derived override at runtime.

- Enables runtime polymorphism.
- Calls are resolved by the runtime type, not just the variable type.

```csharp
class Animal
{
    public virtual string Speak() => "...";
}
```

## Override

`override` supplies the derived implementation of a virtual or abstract member while keeping the same dispatch slot.

- Signature must match the base member.
- The derived method can still call the base implementation with `base.MethodName()`.

```csharp
class Dog : Animal
{
    public override string Speak() => "Woof";
}
```

## New

`new` declares a separate member that hides one inherited with the same name. It does not join the base member's dispatch slot.

- Behavior depends on the compile-time type of the variable.
- `new` is appropriate only as a deliberate choice when member hiding, rather than polymorphism, is the required behavior.

```csharp
class Animal
{
    public string Category() => "Animal";
}

class Dog : Animal
{
    public new string Category() => "Dog";
}
```

## Virtual Vs Override Vs New in One Example

```csharp
class Animal
{
    public virtual string Speak() => "...";
    public string Category() => "Animal";
}

class Dog : Animal
{
    public override string Speak() => "Woof";
    public new string Category() => "Dog";
}

Animal asAnimal = new Dog();
Dog asDog = new Dog();

Console.WriteLine(asAnimal.Speak());    // Woof (runtime dispatch)
Console.WriteLine(asDog.Speak());       // Woof
Console.WriteLine(asAnimal.Category()); // Animal (member hiding)
Console.WriteLine(asDog.Category());    // Dog
```

Both objects have the same runtime type. Only the lookup rule changes: runtime type for `Speak`, compile-time reference type for `Category`.

# Other Method Forms

- **`ref return` and `ref readonly return`** return an alias to existing storage. The writable form lets a caller update that storage. The readonly form avoids a copy without granting mutation. Ref-safety rules prevent the alias from outliving its source.
- **Local functions** name behavior inside another method. A `static` local function cannot capture outer state, and a direct call needs no delegate. A lambda is the natural form when the method must produce a `Func` or `Action` value.
- **Extension methods** are static methods whose first parameter has the `this` modifier. They participate in normal static overload resolution and do not modify the extended type.
- **Expression-bodied members** use shorter syntax for a single expression. Their call and dispatch semantics do not change.

A method's signature does not include its generic constraints, and `object` and `dynamic` cannot distinguish signatures. Methods differing only in either respect are duplicate declarations, not ambiguous choices at a call site.

**Overload resolution** compares the applicable candidates and their required conversions. Optional and named arguments affect applicability, while an unresolved tie is a compile error. Modern compilers can cache some static method-group conversions, but capturing lambdas and instance targets still need their own lifetime analysis.

# Pitfalls

- Optional defaults are copied into the caller at compile time. Changing a library's default does not affect an already compiled consumer, so a default-value change can create version-dependent behavior.
- An `in` parameter does not guarantee zero copies. Conversions and non-variable arguments can require temporaries, and readonly access to a mutable struct may trigger defensive copies.
- Member hiding with `new` makes the result depend on the reference's compile-time type. That split is hard to reason about in public APIs unless compatibility requires it.

# Tradeoffs

| Decision | Option A | Option B | When A | When B |
| --- | --- | --- | --- | --- |
| **By-value vs `in`** | By-value copies the value | `in` passes a readonly alias | Small values and ordinary APIs | Large readonly structs on a measured hot path |
| **`in` vs `ref`** | `in` forbids reassignment through the parameter | `ref` permits it | The callee only reads | Mutation or rebinding is part of the contract |
| **`override` vs `new`** | `override` uses runtime polymorphism | `new` uses compile-time hiding | Derived behavior must work through base references | A deliberate compatibility split requires a separate member |
| **`params T[]` vs `params ReadOnlySpan<T>`** | Array form is broadly compatible and can be retained by the callee | Span form is stack-only and cannot escape | The method or caller needs array semantics | Synchronous processing benefits from span-based calls |

By-value parameters and ordinary virtual dispatch are the default. By-reference semantics fit when aliasing is part of the API or profiling shows that struct copies matter. `new` fits only when compile-time hiding is the intended contract.

# Questions

<!-- qard-id: 7a461332-b5a3-46b1-8439-990ba5e3ab10 -->
> [!qard]- How do `ref`, `out`, and `in` parameters differ?
> All three pass the argument by reference instead of copying its value. For `ref` and `out`, the parameter always aliases the caller's variable. For `in`, it aliases the caller's variable when the argument is a variable of the parameter's type. An `in` argument that is not a variable, or that needs a conversion, can instead be copied into a temporary, and the parameter then refers to that temporary. The three modifiers differ in which direction data may flow through the reference.
>
> | Modifier | How data flows through the reference | Typical use |
> |---|---|---|
> | `ref` | Both ways. The caller must initialize the variable, and the method can read it and assign it. The caller sees any assignment | Updating or replacing the caller's variable |
> | `out` | Outward. The caller can pass an unassigned variable. The method cannot read it before assigning it and must assign it before every normal return | Returning an extra result, as in `Try` methods such as `Dictionary.TryGetValue` |
> | `in` | Inward and readonly. The caller must initialize the argument, and the method can read the parameter but cannot assign it | Avoiding copies of a large struct on a measured hot path |
>
> Without a modifier, the parameter is a copy, so assigning it never changes the caller's variable.
>
> [Microsoft: method parameters](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters)

<!-- qard-id: a16bf465-c1ae-4bca-909c-6f7462f37ca6 -->
> [!qard]- Why would a method need `ref` when the argument is already a reference type?
> A reference-type argument passes a copy of the reference. The method can mutate the shared object through that copy, but assigning a different object changes only its local copy. `ref` aliases the caller’s variable, allowing the method to replace the reference stored there. [Microsoft: method parameters](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters)

<!-- qard-id: 1fe4393b-4d8c-4e2c-9ae5-769106b13e65 -->
> [!qard]- What can a method still change through an `in` parameter?
> A method can still change mutable objects reached through an `in` parameter. It cannot assign a different value to the parameter itself.
>
> For a class argument, `in` prevents replacing the object reference. It does not prevent changing the object’s contents:
>
> ```csharp
> static void Add(in List<int> values)
> {
>     values.Add(1);
>     // Reassignment does not compile.
>     // values = new List<int>();
> }
> ```
>
> For a struct argument, the method cannot change the struct’s own fields through the parameter. Calling a struct method that is not `readonly` runs it on a defensive copy, so changes to that copy’s own fields do not reach the original struct.
>
> However, objects referenced by the struct’s fields remain shared. A method can change those objects, even when it runs on a defensive copy.
>
> [Microsoft: method parameters](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters)

<!-- qard-id: 17d02c7f-679f-4536-8b39-344f951ff803 -->
> [!qard]- When can an `in` parameter improve performance?
> It can avoid copying a large readonly struct on a measured hot path. Conversions and non-variable arguments can still require temporaries, and readonly access to a mutable struct can trigger defensive copies. Indirection also has a cost, so a small value may be cheaper to pass by value.
>
> [Microsoft: method parameters](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters)

<!-- qard-id: 19ea3788-056c-4ed6-8bc6-2087ae866f65 -->
> [!qard]- What does the C# compiler do with an optional parameter's default value when a call omits that argument?
> The compiler copies the default into the call.
>
> ```csharp
> public static void Connect(int timeout = 30) { }
>
> Connect();   // compiled as Connect(30);
> ```
>
> The method receives `30` as an ordinary argument and cannot tell whether the caller typed it. Because the value is written into the caller at compile time, it must be a compile-time value: a constant expression, `default(S)`, or `new S()` for a value type `S`.
>
> [Microsoft: named and optional arguments](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/named-and-optional-arguments) · [C#: 12.6.2.3 Run-time evaluation of argument lists](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/language-specification/expressions#12623-run-time-evaluation-of-argument-lists)

<!-- qard-id: c832ed0c-7f7e-495d-8fd5-b3784a441452 -->
> [!qard]- What does declaring a base-class method `virtual` commit that API to?
> A virtual member is an extension point. Derived classes can replace its behavior, unless an override along the hierarchy is marked `sealed`, which stops classes below it from overriding the member again. Ordinary calls to the member on such an object run the most-derived override, including calls made from code inside the base class. An explicit call through `base` in a derived class is the exception: it runs the base class's implementation rather than the most-derived override. The base class can therefore no longer assume that its own implementation of that member is the one that runs.
>
> [Microsoft: virtual keyword](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/virtual) · [Microsoft: new modifier](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/new-modifier) · [Microsoft: base keyword](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/base) · [Microsoft: sealed modifier](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/sealed)

<!-- qard-id: 13e7573c-4ba4-4f2b-a316-4f2dcb52ccd6 -->
> [!qard]- What is the difference between `override` and `new` on a method in C#?
> `override` and `new` are both used when a derived class declares a method that its base class already has, and the question is which of the two gets called. With `override`, the type of the created object decides, while with `new`, the variable type decides. An overriding method takes the place of the base method, so there is just one method, and it gets called whatever type the variable has. A method declared with `new` does not take the base method's place and stays alongside it, so a base-type variable gets the base method and a derived-type variable gets the new one. Because nothing gets replaced, `new` works on any base method, while `override` needs the base method to be `virtual`.
>
> ```csharp
> class Animal
> {
>     public virtual string Speak() => "...";
> }
> class Dog : Animal
> {
>     public override string Speak() => "Woof";  // replaces Animal.Speak
> }
> class Cat : Animal
> {
>     public new string Speak() => "Meow";       // a second method next to Animal.Speak
> }
>
> var dog = new Dog();
> var cat = new Cat();
> Animal dogAsAnimal = dog;   // the same objects, used as Animal
> Animal catAsAnimal = cat;
>
> // 1. override: the object decides
> dog.Speak();          // "Woof"
> dogAsAnimal.Speak();  // "Woof"
>
> // 2. new: the variable decides (same when Animal.Speak is not virtual)
> cat.Speak();          // "Meow"
> catAsAnimal.Speak();  // "..."
> ```
>
> [Microsoft: virtual keyword](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/virtual) · [Microsoft: new modifier](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/new-modifier)

<!-- qard-id: ced515cb-a7a5-41ff-b040-ca5a7260a64e -->
> [!qard]- Can overloads differ only by `object` versus `dynamic`, or by generic constraints?
> No. Neither distinction gives these methods different signatures. `M(object value)` and `M(dynamic value)` collide, as do two `M<T>(T value)` declarations distinguished only by `where T : class` versus `where T : struct`. The compiler rejects the duplicate declarations before resolving any call. `dynamic` still changes binding of operations that use it; sharing this signature representation does not make its behavior identical to `object`. [C# specification: signatures and overloading](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/language-specification/basic-concepts#76-signatures-and-overloading)

<!-- qard-id: 3cb3021f-c0fe-4b2b-b0d9-785c09546069 -->
> [!qard]- Which receiver type controls extension-method lookup?
> The compile-time type controls lookup. With `Base value = new Derived()`, a method declared only on `Derived` is not found through `value`; an applicable extension for `Base` can be selected instead. An applicable instance method found by ordinary lookup takes precedence over an extension. Generic constraints determine whether an extension candidate is applicable, not whether runtime dispatch replaces it. [Microsoft: extension methods](https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/extension-methods)

<!-- qard-id: fb5d4f58-e4ce-47e2-b599-e9f77e8783d7 -->
> [!qard]- How do type inference and argument conversions affect generic versus non-generic overload selection?
> Type inference can make a generic parameter match the argument's compile-time type exactly, giving that candidate an identity conversion. A non-generic overload whose parameter is a base type instead needs a reference conversion, making it a worse match. The generic candidate does not win merely because its constraints are satisfied; constraints must hold for applicability, and otherwise-equivalent candidates have additional tie-breakers. An argument declared as `object` is considered as `object`, even when its runtime value is a string. [C# specification: overload resolution](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/language-specification/expressions#1264-overload-resolution)

<!-- qard-id: 7fb7b0ab-b229-4539-b2f6-ca12604ab8fe -->
> [!qard]- Why can adding an applicable derived overload change a call that previously used a base overload?
> Method lookup can find an applicable declaration on the derived type and exclude base declarations before the better-function-member comparison. For a derived `Process(double)` and inherited `Process(int)`, `derived.Process(5)` can select the derived member using the implicit int-to-double conversion. This is a lookup rule, not virtual dispatch or a blanket rule that every same-named derived method excludes every base member. Public overload additions can therefore change source behavior when callers recompile. [C# specification: method invocations](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/language-specification/expressions#128103-method-invocations)

<!-- qard-id: 417d6005-9345-43f3-9e29-1ccaa215fdd6 -->
> [!qard]- When does a returned `ref` let a caller change the original storage?
> The caller must retain the alias with a `ref` local or another ref-aware operation. Ordinary assignment reads and copies the value instead:
>
> ```csharp
> static ref int Larger(ref int first, ref int second)
> {
>     if (first > second)
>     {
>         return ref first;
>     }
>     return ref second;
> }
>
> int a = 5;
> int b = 10;
> ref int selected = ref Larger(ref a, ref b);
> // This changes b to 100.
> selected = 100;
> ```
>
> A separate `out` assignment copies a value into its own destination; it does not create another alias to the returned storage. Ref-safety rules prevent returning storage whose lifetime is too short, such as an ordinary local that disappears when the method returns. [Microsoft: ref returns and ref locals](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/jump-statements#ref-returns)

# References

- [Method parameters](https://learn.microsoft.com/dotnet/csharp/language-reference/keywords/method-parameters#reference-parameters)
- [C# 13: Calling methods is easier and faster](https://devblogs.microsoft.com/dotnet/csharp13-calling-methods-is-easier-and-faster/)
