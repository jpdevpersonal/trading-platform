"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { listInstruments, type Instrument, type InstrumentPage } from "../../lib/daily-prices";
import { readWatchlist, setWatchlistMember } from "../../lib/watchlist";

type Intent = { stock: Instrument; watched: boolean; confirmed: boolean };
const identity = (stock: Instrument) => `${stock.symbol} / ${stock.exchangeMic}`;
const failureMessage = (error: unknown) => error instanceof ApiError ? error.message
  : error instanceof Error && error.message.startsWith("Set NEXT_PUBLIC") ? error.message
    : "The local API could not complete this request. Check the connection and retry.";

export function WatchlistsView() {
  const [members, setMembers] = useState<Instrument[]>();
  const [reading, setReading] = useState(true);
  const [readError, setReadError] = useState("");
  const [status, setStatus] = useState("");
  const [writeError, setWriteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const [catalogue, setCatalogue] = useState<InstrumentPage>();
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState("");
  const [catalogueRetry, setCatalogueRetry] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const readController = useRef<AbortController | null>(null);
  const writeController = useRef<AbortController | null>(null);
  const intent = useRef<Intent | null>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const removedFocus = useRef<string | null>(null);
  const stocks = catalogue?.offset === offset ? catalogue.items : [];
  const selected = stocks.find(stock => stock.id === selectedId);
  const isWatched = (id: string) => members?.some(member => member.id === id) ?? false;

  const reload = useCallback(() => {
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    return readWatchlist(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setMembers(result.items);
      const pending = intent.current;
      if (pending) {
        const watched = result.items.some(member => member.id === pending.stock.id);
        setStatus(`Membership checked: ${identity(pending.stock)} is ${watched ? "watched" : "not watched"}.`);
        setWriteError(watched === pending.watched ? "" : "The requested membership is not present. Retry the Add or Remove action if still wanted.");
        intent.current = null;
      } else {
        setStatus("Watchlist loaded.");
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setStatus("");
        const pending = intent.current;
        setReadError(pending
          ? `${pending.confirmed ? "Write confirmed by the API, but current membership is unconfirmed." : "Write outcome is unknown."} Reload watchlist before another change. ${failureMessage(error)}`
          : failureMessage(error));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setReading(false);
    });
  }, []);

  useEffect(() => {
    void reload();
    return () => { readController.current?.abort(); writeController.current?.abort(); };
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    listInstruments(offset, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setCatalogue(result);
      setCatalogueLoading(false);
      setCatalogueError("");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setCatalogueLoading(false);
      setCatalogueError(failureMessage(error));
    });
    return () => controller.abort();
  }, [offset, catalogueRetry]);

  useEffect(() => {
    if (!busy && removedFocus.current && members && !members.some(member => member.id === removedFocus.current)) {
      if (document.activeElement === document.body) reloadButton.current?.focus();
      removedFocus.current = null;
    }
  }, [members, busy]);

  async function mutate(stock: Instrument, watched: boolean) {
    if (writeController.current || reading || readError || !members) return;
    const controller = new AbortController();
    writeController.current = controller;
    readController.current?.abort();
    intent.current = { stock, watched, confirmed: false };
    setBusy(true);
    setWriteError("");
    setStatus(`${watched ? "Adding" : "Removing"} ${identity(stock)}...`);
    try {
      await setWatchlistMember(stock.id, watched, controller.signal);
      if (controller.signal.aborted) return;
      intent.current.confirmed = true;
      setStatus("Write confirmed. Checking current membership...");
      setReading(true);
      await reload();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        intent.current = null;
        setStatus("");
        setWriteError(`Write rejected. ${failureMessage(error)} Retry the action after correcting the problem.`);
      } else {
        setStatus("Write outcome is unknown. Checking current membership...");
        setWriteError("The write response was not confirmed. Checking the saved watchlist before reporting an outcome.");
        setReading(true);
        await reload();
      }
    } finally {
      if (!controller.signal.aborted) {
        writeController.current = null;
        setBusy(false);
      }
    }
  }

  function cataloguePage(next: number) {
    setSelectedId("");
    setCatalogueLoading(true);
    setCatalogueError("");
    setOffset(next);
  }

  function retryCatalogue() {
    setCatalogueLoading(true);
    setCatalogueError("");
    setCatalogueRetry(value => value + 1);
  }

  const writeDisabled = busy || reading || !!readError || !members;
  return (
    <>
      <p className="eyebrow">Saved research listings</p>
      <h1>Watchlists</h1>
      <p>Keep catalogue listings in your local watchlist and open their saved price history.</p>
      <p className="mt-2"><Link href="/" className="text-teal-800 underline">Back to Dashboard</Link></p>
      <section className="panel mt-6 break-words" aria-labelledby="watchlist-title">
        <h2 id="watchlist-title" className="text-xl font-semibold">Your watchlist</h2>
        <p className="mt-2">One watchlist saved in this local database. No automatic imports or orders.</p>
        <button ref={reloadButton} className="mt-3" disabled={busy} onClick={() => {
          setReading(true);
          setReadError("");
          void reload();
        }}>Reload watchlist</button>
        <p role="status" aria-label="Watchlist status" className="mt-3">{reading ? "Loading watchlist..." : status}</p>
        {readError && <p role="alert" className="mt-2">{readError} {members && "Previously confirmed members remain below."}</p>}
        {writeError && <p role="alert" className="mt-2">{writeError}</p>}
        {members?.length === 0 && <p className="mt-3">Your watchlist is empty. Choose a catalogue listing below to add it.</p>}
        {!!members?.length && <ul className="mt-4 space-y-4">
          {members.map(stock => <li key={stock.id} className="border-t border-slate-200 pt-3">
            <h3 className="font-semibold">{stock.name}</h3>
            <p>{identity(stock)} / {stock.currency}{stock.isSample ? " / Sample" : ""}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Link className="text-teal-800 underline" href={`/price-history?instrument=${encodeURIComponent(stock.id)}`}>
                Open {identity(stock)} price history
              </Link>
              <button disabled={writeDisabled} onClick={event => {
                if (event.currentTarget === document.activeElement) removedFocus.current = stock.id;
                void mutate(stock, false);
              }}>Remove {identity(stock)}</button>
            </div>
          </li>)}
        </ul>}
      </section>
      <section className="panel mt-6" aria-labelledby="catalogue-title">
        <h2 id="catalogue-title" className="text-xl font-semibold">Catalogue listings</h2>
        <p role="status" aria-label="Catalogue status" className="mt-2">{catalogueLoading ? "Loading catalogue..." : catalogueError ? "Catalogue unavailable." : `Catalogue page ${offset / 50 + 1} loaded.`}</p>
        {catalogueError && <p role="alert" className="mt-2">{catalogueError} Saved watchlist links are still available.</p>}
        {!catalogueLoading && !catalogueError && !stocks.length && <p className="mt-3">{offset === 0
          ? "The catalogue is empty. Follow the README opt-in sample-instruments.sql or real-instruments.sql setup after applying migrations, then reload the catalogue."
          : "No listings on this page. Use Previous listings to return."}</p>}
        <label className="mt-3 block">Catalogue listing
          <select className="mt-1 block w-full min-w-0 rounded border p-2" value={selectedId} disabled={catalogueLoading || !!catalogueError}
            onChange={event => setSelectedId(event.target.value)}>
            <option value="">Choose a listing</option>
            {stocks.map(stock => <option key={stock.id} value={stock.id}>
              {stock.name} ({identity(stock)} / {stock.currency}{stock.isSample ? " / Sample" : ""}){isWatched(stock.id) ? " - Watched" : ""}
            </option>)}
          </select>
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={offset === 0} onClick={() => cataloguePage(Math.max(0, offset - 50))}>Previous listings</button>
          <button disabled={catalogueLoading || !!catalogueError || stocks.length < 50} onClick={() => cataloguePage(offset + 50)}>Next listings</button>
          <button onClick={retryCatalogue}>{catalogueError ? "Retry catalogue" : "Reload catalogue"}</button>
        </div>
        <button className="mt-4" disabled={writeDisabled || catalogueLoading || !!catalogueError || !selected || isWatched(selected.id)}
          onClick={() => { if (selected) void mutate(selected, true); }}>
          {selected ? `${isWatched(selected.id) ? "Already watched" : "Add"} ${identity(selected)}` : "Add selected listing"}
        </button>
      </section>
    </>
  );
}
