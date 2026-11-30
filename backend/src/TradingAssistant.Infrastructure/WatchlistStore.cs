using Microsoft.EntityFrameworkCore;
using TradingAssistant.Application;
using TradingAssistant.Domain;

namespace TradingAssistant.Infrastructure;

public sealed class WatchlistMember
{
    public Guid InstrumentId { get; set; }
}

internal sealed class WatchlistStore(TradingContext context) : IWatchlistStore
{
    public async Task<IReadOnlyList<Instrument>> ListAsync(CancellationToken cancellationToken) =>
        await context.Instruments.AsNoTracking()
            .Where(instrument => context.WatchlistMembers.Any(member => member.InstrumentId == instrument.Id))
            .OrderBy(instrument => instrument.ExchangeMic).ThenBy(instrument => instrument.Symbol)
            .ToListAsync(cancellationToken);

    public async Task EnsureAsync(Guid id, CancellationToken cancellationToken) =>
        await context.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "WatchlistMembers" ("InstrumentId") VALUES ({id})
            ON CONFLICT ("InstrumentId") DO NOTHING
            """, cancellationToken);

    public async Task RemoveAsync(Guid id, CancellationToken cancellationToken) =>
        await context.WatchlistMembers.Where(member => member.InstrumentId == id).ExecuteDeleteAsync(cancellationToken);
}
