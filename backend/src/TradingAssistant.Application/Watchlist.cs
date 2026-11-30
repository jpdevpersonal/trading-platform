using TradingAssistant.Domain;

namespace TradingAssistant.Application;

public interface IWatchlistStore
{
    Task<IReadOnlyList<Instrument>> ListAsync(CancellationToken cancellationToken);
    Task EnsureAsync(Guid id, CancellationToken cancellationToken);
    Task RemoveAsync(Guid id, CancellationToken cancellationToken);
}

public sealed class Watchlist(IWatchlistStore store, IInstrumentReader instruments)
{
    public Task<IReadOnlyList<Instrument>> ListAsync(CancellationToken cancellationToken) =>
        store.ListAsync(cancellationToken);

    public async Task<bool> EnsureAsync(Guid id, CancellationToken cancellationToken)
    {
        if (await instruments.FindAsync(id, cancellationToken) is null) return false;
        await store.EnsureAsync(id, cancellationToken);
        return true;
    }

    public async Task<bool> RemoveAsync(Guid id, CancellationToken cancellationToken)
    {
        if (await instruments.FindAsync(id, cancellationToken) is null) return false;
        await store.RemoveAsync(id, cancellationToken);
        return true;
    }
}
