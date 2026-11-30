using Microsoft.OpenApi;
using TradingAssistant.Application;

namespace TradingAssistant.Api;

internal sealed record WatchlistResponse(IReadOnlyList<InstrumentResponse> Items);

internal static class WatchlistEndpoints
{
    public static void MapWatchlist(this RouteGroupBuilder api)
    {
        api.MapGet("/watchlist", async (HttpContext http, Watchlist watchlist, CancellationToken token) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            return new WatchlistResponse((await watchlist.ListAsync(token)).Select(InstrumentResponse.From).ToArray());
        }).WithSummary("Read all watched listings, ordered by exchange MIC then symbol.")
            .ProducesProblem(500);

        var ensure = api.MapPut("/watchlist/items/{id}", EnsureAsync)
            .WithSummary("Ensure a known catalogue listing is watched.");
        var remove = api.MapDelete("/watchlist/items/{id}", RemoveAsync)
            .WithSummary("Remove only membership for a known catalogue listing.");
        foreach (var route in new[] { ensure, remove })
        {
            route.RequireCors("Watchlist").Produces(204)
                .ProducesProblem(400).ProducesProblem(403).ProducesProblem(404).ProducesProblem(500)
                .WithDescription("Bodyless and idempotent. A known listing already in the requested state returns empty 204. Explicit browser Origin must be allowlisted.")
                .AddOpenApiOperationTransformer((operation, _, _) =>
                {
                    operation.Parameters =
                    [
                        new OpenApiParameter
                        {
                            Name = "id", In = ParameterLocation.Path, Required = true,
                            Description = "Nonempty UUID in standard hyphenated form.",
                            Schema = new OpenApiSchema { Type = JsonSchemaType.String, Format = "uuid" }
                        }
                    ];
                    return Task.CompletedTask;
                });
        }
    }

    private static Task<IResult> EnsureAsync(string id, HttpContext http, Watchlist watchlist, BrowserOrigins origins, CancellationToken token) =>
        MutateAsync(id, http, origins, watchlist.EnsureAsync, token);

    private static Task<IResult> RemoveAsync(string id, HttpContext http, Watchlist watchlist, BrowserOrigins origins, CancellationToken token) =>
        MutateAsync(id, http, origins, watchlist.RemoveAsync, token);

    private static async Task<IResult> MutateAsync(string id, HttpContext http, BrowserOrigins origins,
        Func<Guid, CancellationToken, Task<bool>> write, CancellationToken token)
    {
        http.Response.Headers.CacheControl = "no-store";
        var suppliedOrigin = http.Request.Headers.Origin;
        if (suppliedOrigin.Count > 0 && (suppliedOrigin.Count != 1 || !origins.Values.Contains(suppliedOrigin[0], StringComparer.Ordinal)))
            return Results.Problem(statusCode: 403, title: "Browser origin is not allowed.");
        if (id.Length != 36 || !Guid.TryParseExact(id, "D", out var identifier) || identifier == Guid.Empty)
            return Results.Problem(statusCode: 400, title: "Invalid instrument identifier.",
                detail: "Supply a nonempty UUID in standard hyphenated form.");
        return await write(identifier, token)
            ? Results.NoContent()
            : Results.Problem(statusCode: 404, title: "Instrument not found.");
    }
}
