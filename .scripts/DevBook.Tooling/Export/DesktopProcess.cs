using System.Globalization;
using System.Text.RegularExpressions;
using DevBook.Tooling.Infrastructure;

namespace DevBook.Tooling.Export;

/// <summary>Identifies and stops the one Obsidian process that owns a disposable export profile.</summary>
public sealed class DesktopProcess(string profile, string gui, string vaultName, IProcessRunner? runner = null,
    TimeSpan? quitLimit = null, TimeSpan? killLimit = null)
{
    private const int StatusAttempts = 3;
    private static readonly TimeSpan CommandLimit = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(100);
    private readonly IProcessRunner runner = runner ?? new SystemProcessRunner();
    private readonly TimeSpan quitLimit = quitLimit ?? TimeSpan.FromSeconds(15);
    private readonly TimeSpan killLimit = killLimit ?? TimeSpan.FromSeconds(10);

    /// <summary>The start time pins the process, so a reused PID never counts as the owned one.</summary>
    public sealed record Owner(int Pid, string Started);

    private sealed record Observation(string State, string Started, string Command)
    {
        // macOS replaces the arguments of an exiting process with its parenthesized name.
        public bool Exiting => State.Contains('E') || Command.StartsWith('(');
    }

    public async Task<Owner> IdentifyAsync(CancellationToken cancellationToken = default) =>
        await FindAsync(cancellationToken) ?? throw new InvalidOperationException("The Obsidian process named by the disposable lock is not running.");

    /// <summary>Returns null when the process named by the profile lock has already exited.</summary>
    public async Task<Owner?> FindAsync(CancellationToken cancellationToken = default)
    {
        int pid = LockedPid() ?? throw new IOException("The disposable profile has no Obsidian process lock, so the launched app cannot be identified.");
        Observation? process = await ObserveAsync(pid, cancellationToken);
        if (process is null)
        {
            return null;
        }
        // An exiting process no longer shows the arguments that prove ownership. It is only waited for, never signalled.
        if (!process.Exiting && !Owns(process))
        {
            throw new InvalidDataException("Obsidian process does not own the disposable profile and vault.");
        }
        return new(pid, process.Started);
    }

    /// <summary>Asks the owned process to quit, then kills it. Each signal has its own time limit.</summary>
    public async Task StopAsync(Owner owner)
    {
        var waits = new List<string>();
        foreach ((string signal, TimeSpan limit) in new[] { ("TERM", quitLimit), ("KILL", killLimit) })
        {
            Observation? process = await CurrentAsync(owner);
            if (process is null)
            {
                return;
            }
            string reason = "while already exiting";
            if (!process.Exiting)
            {
                // Obsidian removes its profile lock before it exits, so a missing lock is expected here.
                if (!Owns(process) || LockedPid() is int locked && locked != owner.Pid)
                {
                    throw new InvalidDataException($"Refusing to stop an unowned Obsidian process {owner.Pid}.");
                }
                reason = await SignalAsync(owner, signal) ? "after " + signal : $"after sending {signal} timed out";
            }
            waits.Add($"{limit.TotalSeconds:0.#}s {reason}");
            if (await ExitsWithinAsync(owner, limit))
            {
                return;
            }
        }
        Observation? last = await CurrentAsync(owner);
        if (last is not null)
        {
            throw new InvalidOperationException($"Obsidian process {owner.Pid} was still running {string.Join(" and ", waits)} "
                + $"(state {last.State}, profile lock {(LockedPid() is null ? "removed" : "present")}).");
        }
    }

    /// <summary>Returns false when the command timed out, because the signal may still have been delivered.</summary>
    private async Task<bool> SignalAsync(Owner owner, string signal)
    {
        ProcessResult sent;
        try
        {
            sent = await RunAsync("/bin/kill", ["-" + signal, Text(owner.Pid)]);
        }
        catch (TimeoutException)
        {
            return false;
        }
        if (sent.ExitCode != 0 && await CurrentAsync(owner) is not null)
        {
            throw new InvalidOperationException($"Sending {signal} to Obsidian process {owner.Pid} failed: {Syncer.SafeText(sent.Stderr, 200)}");
        }
        return true;
    }

    private async Task<bool> ExitsWithinAsync(Owner owner, TimeSpan limit)
    {
        DateTimeOffset until = DateTimeOffset.UtcNow + limit;
        while (await CurrentAsync(owner) is not null)
        {
            if (DateTimeOffset.UtcNow >= until)
            {
                return false;
            }
            await Task.Delay(PollInterval);
        }
        return true;
    }

    private async Task<Observation?> CurrentAsync(Owner owner)
    {
        Observation? process = await ObserveAsync(owner.Pid);
        return process?.Started == owner.Started ? process : null;
    }

    private async Task<Observation?> ObserveAsync(int pid, CancellationToken cancellationToken = default)
    {
        ProcessResult result = await StatusAsync(pid, cancellationToken);
        string line = result.Stdout.Trim();
        // ps exits 1 both for a missing process and for its own failures, but only a failure writes an error.
        if (result.ExitCode == 1 && line.Length == 0 && result.Error.Length == 0)
        {
            return null;
        }
        if (result.ExitCode != 0)
        {
            throw new InvalidOperationException($"Inspecting Obsidian process {pid} failed: {Syncer.SafeText(result.Stderr, 200)}");
        }
        Match match = Regex.Match(line, @"^(\S+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d{4})\s+(.+)$", RegexOptions.CultureInvariant | RegexOptions.Singleline);
        if (!match.Success)
        {
            throw new InvalidDataException("Unreadable disposable Obsidian process status: " + Syncer.SafeText(line, 200));
        }
        return match.Groups[1].Value.StartsWith('Z') ? null : new(match.Groups[1].Value, match.Groups[2].Value, match.Groups[3].Value);
    }

    private async Task<ProcessResult> StatusAsync(int pid, CancellationToken cancellationToken)
    {
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                return await RunAsync("/bin/ps", ["-ww", "-p", Text(pid), "-o", "stat=", "-o", "lstart=", "-o", "command="], cancellationToken);
            }
            catch (TimeoutException) when (attempt < StatusAttempts)
            {
                // A loaded machine can delay one check; that says nothing about the inspected process.
            }
        }
    }

    private Task<ProcessResult> RunAsync(string executable, IReadOnlyList<string> arguments, CancellationToken cancellationToken = default)
    {
        Dictionary<string, string> environment = Desktop.ControlledEnvironment(profile);
        // Start times are compared as text, so neither the locale nor a time zone change may alter them.
        environment["LC_TIME"] = "C";
        environment["TZ"] = "UTC";
        return runner.RunAsync(new ProcessRequest(executable, arguments, profile, environment, Timeout: CommandLimit, ClearEnvironment: true), cancellationToken);
    }

    private int? LockedPid()
    {
        string? target = new FileInfo(Path.Combine(profile, "SingletonLock")).LinkTarget;
        if (target is null)
        {
            return null;
        }
        Match match = Regex.Match(target, @"-(\d+)$");
        return match.Success && int.TryParse(match.Groups[1].Value, out int pid) && pid > 1
            ? pid : throw new IOException("Invalid disposable Obsidian process lock.");
    }

    private bool Owns(Observation process)
    {
        // ps joins the arguments with spaces and never quotes them, so an app path may itself contain spaces.
        int end = process.Command.IndexOf(" --user-data-dir=", StringComparison.Ordinal);
        return end > 0 && Desktop.RealPath(process.Command[..end]) == Desktop.RealPath(gui)
            && (process.Command[end..] + " ").StartsWith($" --user-data-dir={profile} vault={vaultName} ", StringComparison.Ordinal);
    }

    private static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
}
