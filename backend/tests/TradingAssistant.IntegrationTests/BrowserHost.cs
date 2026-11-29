using System.Net;
using System.Runtime.InteropServices;
using TradingAssistant.Application;
using TradingAssistant.Domain;
using TradingAssistant.Infrastructure;

namespace TradingAssistant.IntegrationTests;

internal static class BrowserHost
{
    public static async Task Main(string[] args)
    {
        if (args is not ["--browser-host"])
            throw new ArgumentException("This test-only executable requires --browser-host and TRADING_TEST_CONNECTION.");
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await DailyPriceApiTests.SeedAsync(database);
        await using (var context = database.CreateContext())
        {
            var sampleId = Guid.Parse("50000000-0000-0000-0000-000000000001");
            for (var index = 0; index < 50; index++)
                context.Instruments.Add(new Instrument(index == 0 ? sampleId : Guid.NewGuid(), $"S-{index:D2}", "XAAA", "Synthetic sample", "USD", true));
            await context.SaveChangesAsync();

            // Pre-saved chart fixtures never consume an upstream response or touch the AAPL import scenario.
            var store = new DailyPriceStore(context, new PriceClock());
            var range = new PriceRange(new(2026, 10, 30), new(2026, 11, 6));
            await store.SaveAsync(sampleId, range, [
                new(range.From, 21.1234567891m, 24.7m, 20.1m, 23.8m, 143.0000000001m),
                new(new(2026, 11, 2), 34.6m, 35.4m, 31.2m, 32.3m, 0m),
                new(range.To, 44.5m, 46.7m, 42.8m, 44.5m, 211.25m)
            ], CancellationToken.None);
            await store.SaveAsync(Guid.Parse(DailyPriceApiTests.MicrosoftId), new(range.From, range.From),
                [new(range.From, 120m, 128m, 119m, 125m, 587.5m)], CancellationToken.None);
        }
        using var handler = new PriceHandler();
        handler.Respond = (request, _) => Task.FromResult(new HttpResponseMessage(handler.Calls == 3 ? HttpStatusCode.BadGateway : HttpStatusCode.OK)
        {
            Content = new StringContent(PriceHandler.Envelope(
                request.RequestUri!.AbsolutePath.Contains("/MSFT/", StringComparison.Ordinal) ? "MSFT" : "AAPL",
                PriceHandler.Bar(23), PriceHandler.Bar(24)))
        });
        using var api = new TestApi(database.ConnectionString, configure: services => handler.Configure(services, new()));
        api.UseKestrel(options => options.ListenLocalhost(5080));
        api.StartServer();
        using var shutdown = new CancellationTokenSource();
        using var term = PosixSignalRegistration.Create(PosixSignal.SIGTERM, context => { context.Cancel = true; shutdown.Cancel(); });
        Console.CancelKeyPress += (_, eventArgs) => { eventArgs.Cancel = true; shutdown.Cancel(); };
        Console.WriteLine("Synthetic upstream browser host ready on loopback; real API and isolated PostgreSQL.");
        try { await Task.Delay(Timeout.Infinite, shutdown.Token); }
        catch (OperationCanceledException) when (shutdown.IsCancellationRequested) { }
    }
}
