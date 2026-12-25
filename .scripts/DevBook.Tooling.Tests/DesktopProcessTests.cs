using DevBook.Tooling.Export;
using DevBook.Tooling.Infrastructure;
using FluentAssertions;
using System.Text;
using Xunit;

namespace DevBook.Tooling.Tests;

public sealed class DesktopProcessTests
{
    [Fact]
    public async Task SlowExitAfterTheProfileLockIsGoneIsNotKilled()
    {
        // Arrange
        using var obsidian = new FakeObsidian { ChecksUntilQuit = 4, RemovesLockOnTerm = true };
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();

        // Act
        await process.StopAsync(owner);

        // Assert
        obsidian.Signals.Should().Equal("-TERM");
        obsidian.Running.Should().BeFalse();
    }

    [Fact]
    public async Task ProcessThatIgnoresTermIsKilledAfterItsLockIsGone()
    {
        // Arrange
        using var obsidian = new FakeObsidian { RemovesLockOnTerm = true, DiesOnKill = true };
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();

        // Act
        await process.StopAsync(owner);

        // Assert
        obsidian.Signals.Should().Equal("-TERM", "-KILL");
        obsidian.Running.Should().BeFalse();
    }

    [Fact]
    public async Task ProcessThatSurvivesKillReportsItsStateAndLock()
    {
        // Arrange
        using var obsidian = new FakeObsidian { RemovesLockOnTerm = true, State = "U" };
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();

        // Act
        Func<Task> stop = () => process.StopAsync(owner);

        // Assert
        (await stop.Should().ThrowAsync<InvalidOperationException>())
            .WithMessage($"*{FakeObsidian.Pid}*after TERM*after KILL*state U*lock removed*");
    }

    [Theory]
    [InlineData("another profile")]
    [InlineData("another process holds the lock")]
    public async Task ProcessThatNoLongerMatchesTheOwnedOneIsNeverSignalled(string mismatch)
    {
        // Arrange
        using var obsidian = new FakeObsidian();
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();
        if (mismatch == "another profile") obsidian.ProfileArgument = "/Users/owner/Library/Application Support/obsidian";
        else obsidian.Lock(FakeObsidian.Pid + 1);

        // Act
        Func<Task> stop = () => process.StopAsync(owner);

        // Assert
        (await stop.Should().ThrowAsync<InvalidDataException>()).WithMessage("Refusing to stop*");
        obsidian.Signals.Should().BeEmpty();
    }

    [Fact]
    public async Task ReusedPidIsNeverSignalled()
    {
        // Arrange
        using var obsidian = new FakeObsidian();
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();
        obsidian.Started = "Fri Dec 25 20:30:00 2026";

        // Act
        await process.StopAsync(owner);

        // Assert
        obsidian.Signals.Should().BeEmpty();
        obsidian.Running.Should().BeTrue();
    }

    [Fact]
    public async Task ProcessThatExitsJustBeforeTheSignalCountsAsStopped()
    {
        // Arrange
        using var obsidian = new FakeObsidian { ExitsBeforeSignal = true };
        DesktopProcess process = obsidian.Process();
        DesktopProcess.Owner owner = await process.IdentifyAsync();

        // Act
        Func<Task> stop = () => process.StopAsync(owner);

        // Assert
        await stop.Should().NotThrowAsync();
    }

    [Fact]
    public void ShutdownFailureKeepsEveryCauseAndRecoveryLocation()
    {
        // Arrange
        var shutdown = new InvalidOperationException("still running after KILL.");
        var export = new SyncException("Quartz export deadline reached.");

        // Act
        SyncException failure = Desktop.ShutdownFailure(shutdown, export, "/retained/settings", "/retained/profile");

        // Assert
        failure.Message.Should().ContainAll(shutdown.Message, export.Message, "/retained/settings", "/retained/profile");
    }

    /// <summary>Answers ps and kill for one simulated Obsidian process that owns a disposable profile.</summary>
    private sealed class FakeObsidian : IProcessRunner, IDisposable
    {
        public const int Pid = 4242;
        private const string Vault = "Vault";
        private readonly string profile = Directory.CreateTempSubdirectory("devbook-desktop-process-").FullName;
        private readonly string gui;
        private int checksAfterTerm;

        public FakeObsidian()
        {
            gui = Path.Combine(profile, "Obsidian");
            ProfileArgument = profile;
            Lock(Pid);
        }

        public int? ChecksUntilQuit { get; init; }
        public bool RemovesLockOnTerm { get; init; }
        public bool DiesOnKill { get; init; }
        public bool ExitsBeforeSignal { get; init; }
        public string State { get; init; } = "S";
        public string Started { get; set; } = "Fri Dec 25 20:00:00 2026";
        public string ProfileArgument { get; set; }
        public bool Running { get; private set; } = true;
        public List<string> Signals { get; } = [];
        private string LockPath => Path.Combine(profile, "SingletonLock");

        public DesktopProcess Process() => new(profile, gui, Vault, this,
            ChecksUntilQuit is null ? TimeSpan.FromMilliseconds(150) : TimeSpan.FromSeconds(30), TimeSpan.FromMilliseconds(150));

        public void Lock(int pid)
        {
            File.Delete(LockPath);
            File.CreateSymbolicLink(LockPath, "test-host-" + pid);
        }

        public Task<ProcessResult> RunAsync(ProcessRequest request, CancellationToken cancellationToken = default) =>
            Task.FromResult(request.FileName == "/bin/kill" ? Signal(request.Arguments[0]) : Status());

        private ProcessResult Signal(string signal)
        {
            if (ExitsBeforeSignal)
            {
                Running = false;
                return new(1, [], Encoding.UTF8.GetBytes("No such process"));
            }
            Signals.Add(signal);
            if (RemovesLockOnTerm) File.Delete(LockPath);
            if (signal == "-KILL" && DiesOnKill) Running = false;
            return new(0, [], []);
        }

        private ProcessResult Status()
        {
            if (Signals.Count != 0 && ++checksAfterTerm >= ChecksUntilQuit) Running = false;
            return Running
                ? new(0, Encoding.UTF8.GetBytes($"{State}    {Started} {gui} --user-data-dir={ProfileArgument} vault={Vault} --disable-gpu\n"), [])
                : new(1, [], []);
        }

        public void Dispose() => Directory.Delete(profile, true);
    }
}
