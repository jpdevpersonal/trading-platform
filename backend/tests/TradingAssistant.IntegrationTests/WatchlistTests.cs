using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using TradingAssistant.Application;
using TradingAssistant.Infrastructure;
using Xunit;

namespace TradingAssistant.IntegrationTests;

public class WatchlistTests
{
    private const string First = "10000000-0000-0000-0000-000000000001";
    private const string Second = "10000000-0000-0000-0000-000000000002";
    private const string Alternate = "10000000-0000-0000-0000-000000000003";
    private const string Route = "/api/v1/watchlist";
    private static string Item(string id) => $"{Route}/items/{id}";

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task FreshAndPopulatedM05UpgradePreservesAllValuesAndEnforcesMembershipConstraints(bool upgrade)
    {
        await using var database = await PostgresDatabase.CreateAsync();
        string? before = null;
        if (upgrade)
        {
            await using var m05 = database.CreateContext();
            await m05.GetService<IMigrator>().MigrateAsync("20261128153241_DailyPrices");
            await SeedHistoryAsync(database);
            before = await ExistingDataAsync(database);
        }
        await database.MigrateAsync();
        await database.MigrateAsync();
        await using (var context = database.CreateContext())
        {
            Assert.Equal(3, (await context.Database.GetAppliedMigrationsAsync()).Count());
            Assert.Empty(await context.Database.GetPendingMigrationsAsync());
            Assert.Empty(await context.WatchlistMembers.ToListAsync());
        }
        if (upgrade) Assert.Equal(before, await ExistingDataAsync(database));
        else await database.ImportAsync();
        Assert.Equal("InstrumentId:uuid:NO:none", await database.ScalarAsync<string>("""
            SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' ||
                coalesce(column_default, 'none'), ',')
            FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'WatchlistMembers'
            """));
        Assert.Equal("FOREIGN KEY (\"InstrumentId\") REFERENCES \"Instruments\"(\"Id\") ON DELETE RESTRICT",
            await database.ScalarAsync<string>("""
                SELECT pg_get_constraintdef(oid) FROM pg_constraint
                WHERE conrelid = '"WatchlistMembers"'::regclass AND contype = 'f'
                """));
        Assert.Equal("PRIMARY KEY (\"InstrumentId\")", await database.ScalarAsync<string>("""
            SELECT pg_get_constraintdef(oid) FROM pg_constraint
            WHERE conrelid = '"WatchlistMembers"'::regclass AND contype = 'p'
            """));
        await database.ExecuteAsync($"""INSERT INTO "WatchlistMembers" VALUES ('{Second}')""");
        foreach (var (sql, code) in new[]
        {
            ($"""INSERT INTO "WatchlistMembers" VALUES ('{Second}')""", PostgresErrorCodes.UniqueViolation),
            ($"""INSERT INTO "WatchlistMembers" VALUES ('{Guid.NewGuid()}')""", PostgresErrorCodes.ForeignKeyViolation),
            ($"""DELETE FROM "Instruments" WHERE "Id" = '{Second}'""", PostgresErrorCodes.ForeignKeyViolation)
        })
            Assert.Equal(code, (await Assert.ThrowsAsync<PostgresException>(() => database.ExecuteAsync(sql))).SqlState);
        await using var independent = database.CreateContext();
        Assert.Equal(Guid.Parse(Second), (await independent.WatchlistMembers.SingleAsync()).InstrumentId);
    }

    [Fact]
    public async Task MembershipIsOrderedUsesCurrentCatalogueAndSurvivesARecreatedHostWithoutProviderCalls()
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await database.ImportAsync();
        using var handler = new PriceHandler();
        using (var api = new TestApi(database.ConnectionString, configure: services => handler.Configure(services, new())))
        using (var client = api.CreateClient())
        {
            Assert.Empty(await ReadAsync(client));
            foreach (var id in new[] { Alternate, Second, First })
                await AssertNoContentAsync(await client.PutAsync(Item(id), null));
            var members = await ReadAsync(client);
            Assert.Equal([First, Second, Alternate], members.Select(member => member.GetProperty("id").GetString()));
            foreach (var member in members)
            {
                Assert.Equal(new[] { "currency", "exchangeMic", "id", "isSample", "name", "symbol" },
                    member.EnumerateObject().Select(property => property.Name).Order());
                using var catalogue = JsonDocument.Parse(await client.GetStringAsync("/api/v1/instruments/" + member.GetProperty("id").GetString()));
                Assert.Equal(catalogue.RootElement.GetRawText(), member.GetRawText());
            }
            await database.ExecuteAsync($"""UPDATE "Instruments" SET "Name" = 'Updated name', "Currency" = 'GBP' WHERE "Id" = '{Alternate}'""");
            var changed = (await ReadAsync(client))[2];
            Assert.Equal("Updated name", changed.GetProperty("name").GetString());
            Assert.Equal("GBP", changed.GetProperty("currency").GetString());
            await client.GetAsync($"/api/v1/instruments/{Alternate}/daily-prices?from=2026-11-01&to=2026-11-27");
        }
        using var restarted = new TestApi(database.ConnectionString, configure: services => handler.Configure(services, new()));
        using var fresh = restarted.CreateClient();
        Assert.Equal([First, Second, Alternate], (await ReadAsync(fresh)).Select(member => member.GetProperty("id").GetString()));
        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task IndependentConcurrentAndRepeatedAddsCommitExactlyOneRow()
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await database.ImportAsync();
        using var api = new TestApi(database.ConnectionString);
        using var first = api.CreateClient();
        using var second = api.CreateClient();
        var results = await Task.WhenAll(first.PutAsync(Item(First), null), second.PutAsync(Item(First), null));
        foreach (var result in results) await AssertNoContentAsync(result);
        await AssertNoContentAsync(await first.PutAsync(Item(First), null));
        await using var context = database.CreateContext();
        Assert.Equal(Guid.Parse(First), (await context.WatchlistMembers.SingleAsync()).InstrumentId);
        using var fresh = api.CreateClient();
        Assert.Equal(First, Assert.Single(await ReadAsync(fresh)).GetProperty("id").GetString());
    }

    [Fact]
    public async Task RemoveAndRepeatDeletePreserveOtherMembershipCatalogueBarsAndRefreshAndAllowReAdd()
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await SeedHistoryAsync(database);
        var before = await ExistingDataAsync(database);
        using var api = new TestApi(database.ConnectionString);
        using var client = api.CreateClient();
        foreach (var id in new[] { First, Alternate }) await AssertNoContentAsync(await client.PutAsync(Item(id), null));
        for (var repeat = 0; repeat < 2; repeat++) await AssertNoContentAsync(await client.DeleteAsync(Item(First)));
        Assert.Equal(Alternate, Assert.Single(await ReadAsync(client)).GetProperty("id").GetString());
        Assert.Equal(before, await ExistingDataAsync(database));
        await AssertNoContentAsync(await client.PutAsync(Item(First), null));
        Assert.Equal(2, (await ReadAsync(client)).Length);
        Assert.Equal(before, await ExistingDataAsync(database));
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    public async Task InvalidIdentifiersAndOriginsCannotChangeMembership(string method)
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await database.ImportAsync();
        using var api = new TestApi(database.ConnectionString);
        using var client = api.CreateClient();
        await AssertNoContentAsync(await client.PutAsync(Item(First), null));
        foreach (var id in new[] { "not-a-uuid", Guid.Empty.ToString(), "10000000000000000000000000000001", "%7B" + First + "%7D", "%20" + First + "%20", Guid.NewGuid().ToString() })
        {
            using var request = new HttpRequestMessage(new(method), Item(id));
            await AssertProblemAsync(await client.SendAsync(request), Guid.TryParseExact(id, "D", out var parsed) && parsed != Guid.Empty ? 404 : 400);
        }
        foreach (var origin in new[] { "https://foreign.invalid", "null", "http://localhost:3000,http://foreign.invalid" })
        {
            using var request = new HttpRequestMessage(new(method), Item(method == "PUT" ? Second : First));
            request.Headers.TryAddWithoutValidation("Origin", origin);
            await AssertProblemAsync(await client.SendAsync(request), 403);
        }
        Assert.Equal(First, Assert.Single(await ReadAsync(client)).GetProperty("id").GetString());
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    public async Task AllowedLoopbackOriginsPassPreflightAndWrites(string method)
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await database.ImportAsync();
        using var api = new TestApi(database.ConnectionString);
        using var client = api.CreateClient();
        foreach (var origin in new[] { "http://localhost:3000", "http://127.0.0.1:3000" })
        {
            using var preflight = new HttpRequestMessage(HttpMethod.Options, Item(First));
            preflight.Headers.Add("Origin", origin);
            preflight.Headers.Add("Access-Control-Request-Method", method);
            preflight.Headers.Add("Access-Control-Request-Headers", "accept");
            using var response = await client.SendAsync(preflight);
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            Assert.Equal(origin, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
            Assert.Contains(method, string.Join(",", response.Headers.GetValues("Access-Control-Allow-Methods")));
            using var write = new HttpRequestMessage(new(method), Item(First));
            write.Headers.Add("Origin", origin);
            var result = await client.SendAsync(write);
            Assert.Equal(origin, Assert.Single(result.Headers.GetValues("Access-Control-Allow-Origin")));
            await AssertNoContentAsync(result);
        }
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("PUT")]
    [InlineData("DELETE")]
    public async Task DatabaseFailuresReturnSafeProblems(string method)
    {
        using var api = new TestApi();
        using var client = api.CreateClient();
        using var request = new HttpRequestMessage(new(method), method == "GET" ? Route : Item(First));
        await AssertProblemAsync(await client.SendAsync(request), 500);
    }

    [Fact]
    public async Task OpenApiDescribesBodylessWritesUuidReadShapeAndProblems()
    {
        using var api = new TestApi();
        using var client = api.CreateClient();
        using var document = JsonDocument.Parse(await client.GetStringAsync("/openapi/v1.json"));
        var paths = document.RootElement.GetProperty("paths");
        var read = paths.GetProperty(Route).GetProperty("get").GetProperty("responses");
        Assert.True(read.GetProperty("200").GetProperty("content").TryGetProperty("application/json", out _));
        Assert.True(read.GetProperty("500").GetProperty("content").TryGetProperty("application/problem+json", out _));
        var schema = document.RootElement.GetProperty("components").GetProperty("schemas").GetProperty("WatchlistResponse");
        Assert.Equal("items", Assert.Single(schema.GetProperty("properties").EnumerateObject()).Name);
        foreach (var method in new[] { "put", "delete" })
        {
            var operation = paths.GetProperty(Item("{id}")).GetProperty(method);
            Assert.False(operation.TryGetProperty("requestBody", out _));
            var id = Assert.Single(operation.GetProperty("parameters").EnumerateArray());
            Assert.True(id.GetProperty("required").GetBoolean());
            Assert.Equal("uuid", id.GetProperty("schema").GetProperty("format").GetString());
            var responses = operation.GetProperty("responses");
            Assert.False(responses.GetProperty("204").TryGetProperty("content", out _));
            foreach (var status in new[] { "400", "403", "404", "500" })
                Assert.True(responses.GetProperty(status).GetProperty("content").TryGetProperty("application/problem+json", out _));
        }
    }

    [Fact]
    public async Task ReadsAndWritesPropagateCancellationWithoutMembershipChanges()
    {
        await using var database = await PostgresDatabase.CreateAsync();
        await database.MigrateAsync();
        await database.ImportAsync();
        using var api = new TestApi(database.ConnectionString);
        using var scope = api.Services.CreateScope();
        var watchlist = scope.ServiceProvider.GetRequiredService<Watchlist>();
        using var cancellation = new CancellationTokenSource();
        await cancellation.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => watchlist.ListAsync(cancellation.Token));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => watchlist.EnsureAsync(Guid.Parse(First), cancellation.Token));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => watchlist.RemoveAsync(Guid.Parse(First), cancellation.Token));
        await using var context = database.CreateContext();
        Assert.Empty(await context.WatchlistMembers.ToListAsync());
    }

    private static async Task SeedHistoryAsync(PostgresDatabase database)
    {
        await database.ImportAsync();
        await using var context = database.CreateContext();
        var range = new PriceRange(new(2026, 11, 23), new(2026, 11, 24));
        await new DailyPriceStore(context, new PriceClock()).SaveAsync(Guid.Parse(First), range,
            [new(range.From, 10.1234567891m, 12m, 9m, 11m, 123.0000000001m)], default);
    }

    private static Task<string> ExistingDataAsync(PostgresDatabase database) => database.ScalarAsync<string>("""
        SELECT json_build_array(
            (SELECT json_agg(i ORDER BY "Id") FROM "Instruments" i),
            (SELECT json_agg(p ORDER BY "InstrumentId", "TradingDate") FROM "DailyPrices" p),
            (SELECT json_agg(r ORDER BY "InstrumentId") FROM "DailyPriceRefreshes" r))::text
        """);

    private static async Task<JsonElement[]> ReadAsync(HttpClient client)
    {
        using var response = await client.GetAsync(Route);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("items", Assert.Single(document.RootElement.EnumerateObject()).Name);
        return document.RootElement.GetProperty("items").EnumerateArray().Select(item => item.Clone()).ToArray();
    }

    private static async Task AssertNoContentAsync(HttpResponseMessage response)
    {
        using (response)
        {
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            Assert.Empty(await response.Content.ReadAsStringAsync());
        }
    }

    private static async Task AssertProblemAsync(HttpResponseMessage response, int status)
    {
        using (response)
        {
            Assert.Equal(status, (int)response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
            var body = await response.Content.ReadAsStringAsync();
            using var document = JsonDocument.Parse(body);
            Assert.Equal(status, document.RootElement.GetProperty("status").GetInt32());
            Assert.False(string.IsNullOrWhiteSpace(document.RootElement.GetProperty("title").GetString()));
            foreach (var sensitive in new[] { "Npgsql", "Exception", "SELECT", "Host=", "Password", "offline_test", "does not exist" })
                Assert.DoesNotContain(sensitive, body, StringComparison.OrdinalIgnoreCase);
        }
    }
}
