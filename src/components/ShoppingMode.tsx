"use client";

import { useCallback, useRef, useState } from "react";
import { Scanner } from "@/components/Scanner";
import { api } from "@/lib/client";
import { formatMoney } from "@/lib/groups";
import type { CollectionSet, MarketInfo, ScanResolution } from "@/lib/types";

type TripCheck = {
  key: string;
  setNumber: string;
  name: string;
  owned: boolean;
  detail: string;
};

type ShoppingModeProps = {
  onClose: () => void;
  onChanged: () => Promise<void>;
  onViewSet: (set: CollectionSet) => void;
};

const DEBOUNCE_MS = 2500;

function breakdown(result: ScanResolution): string {
  const parts: string[] = [];
  if (result.ownership.built) parts.push(`${result.ownership.built} Built`);
  if (result.ownership.unbuilt) parts.push(`${result.ownership.unbuilt} Unbuilt`);
  if (!parts.length && result.ownership.wishlist) parts.push(`${result.ownership.wishlist} Wishlist`);
  return parts.join(" · ");
}

function displayName(result: ScanResolution): string {
  return result.lookup?.name || result.ownership.sets[0]?.name || result.productTitle || result.setNumber || "Unknown set";
}

export function ShoppingMode({ onClose, onChanged, onViewSet }: ShoppingModeProps) {
  const [result, setResult] = useState<ScanResolution | null>(null);
  const [manual, setManual] = useState("");
  const [confirmSet, setConfirmSet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [trip, setTrip] = useState<TripCheck[]>([]);
  const [tag, setTag] = useState("");
  const lastHit = useRef<{ text: string; at: number } | null>(null);
  const checking = useRef(false);

  const remember = useCallback((next: ScanResolution) => {
    const key = next.setNumber || next.barcode || next.raw;
    const owned = next.ownership.owned;
    setTrip((current) => {
      const entry: TripCheck = {
        key,
        setNumber: next.setNumber || next.barcode || "?",
        name: displayName(next),
        owned,
        detail: owned ? breakdown(next) || "Owned" : "Not owned",
      };
      return [entry, ...current.filter((item) => item.key !== key)].slice(0, 8);
    });
  }, []);

  const check = useCallback(
    async (text: string, format = "", setNumber?: string) => {
      const raw = text.trim();
      if (!raw && !setNumber) return;
      const now = Date.now();
      if (!setNumber && lastHit.current && lastHit.current.text === raw && now - lastHit.current.at < DEBOUNCE_MS) {
        return;
      }
      if (checking.current) return;
      checking.current = true;
      lastHit.current = { text: raw || setNumber || "", at: now };
      setBusy(true);
      setError("");
      try {
        const next = await api<ScanResolution>("/api/scan", {
          method: "POST",
          body: JSON.stringify({ text: raw || setNumber, format, setNumber, prices: true }),
        });
        setResult(next);
        setConfirmSet(next.setNumber);
        if (!next.needsSetNumber) remember(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not check that box");
      } finally {
        checking.current = false;
        setBusy(false);
      }
    },
    [remember],
  );

  const onDetected = useCallback(
    (hit: { text: string; format: string }) => {
      void check(hit.text, hit.format);
    },
    [check],
  );

  async function addUnbuilt() {
    if (!result?.setNumber) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/sets/add-unbuilt", {
        method: "POST",
        body: JSON.stringify({
          setNumber: result.setNumber,
          name: displayName(result),
          theme: result.lookup?.theme ?? "",
          imageUrl: result.lookup?.imageUrl ?? "",
          year: result.lookup?.year ?? null,
          pieces: result.lookup?.pieces ?? null,
          barcode: result.barcode,
        }),
      });
      await onChanged();
      const refreshed = await api<ScanResolution>("/api/scan", {
        method: "POST",
        body: JSON.stringify({
          text: result.raw || result.setNumber,
          format: result.kind === "barcode" ? "EAN13" : "QRCode",
          setNumber: result.setNumber,
          prices: true,
        }),
      });
      setResult(refreshed);
      remember(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that set");
    } finally {
      setBusy(false);
    }
  }

  function scanNext() {
    setTag("");
    setResult(null);
    setError("");
    setConfirmSet("");
  }

  const owned = Boolean(result?.ownership.owned);
  const paused = Boolean(result) || busy;

  return (
    <Scanner
      continuous
      paused={paused}
      title="Shopping Mode"
      onDetected={onDetected}
      onClose={onClose}
      toolbar={
        <form
          className="shop-manual"
          onSubmit={(event) => {
            event.preventDefault();
            void check(manual, /^\d{8,14}$/.test(manual.trim()) ? "EAN13" : "QRCode");
          }}
        >
          <input
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            inputMode="numeric"
            placeholder="Type a set number or barcode"
            aria-label="Set number or barcode"
          />
          <button type="submit" className="btn secondary" disabled={busy || !manual.trim()}>
            Check
          </button>
        </form>
      }
    >
      {error ? <p className="shop-error">{error}</p> : null}

      {result ? (
        <section className={`shop-card ${owned ? "owned" : "missing"}`} role="status">
          <p className="shop-badge">{owned ? "ALREADY OWNED" : "NOT IN COLLECTION"}</p>
          <strong>{displayName(result)}</strong>
          <span>
            {result.setNumber ? `#${result.setNumber}` : "Set number needed"}
            {owned && breakdown(result) ? ` · ${breakdown(result)}` : ""}
          </span>

          {result.market ? <MarketLine market={result.market} tag={tag} onTag={setTag} /> : null}

          {result.needsSetNumber ? (
            <form
              className="shop-manual"
              onSubmit={(event) => {
                event.preventDefault();
                void check(result.raw, result.kind === "barcode" ? "EAN13" : "QRCode", confirmSet);
              }}
            >
              <input
                value={confirmSet}
                onChange={(event) => setConfirmSet(event.target.value)}
                inputMode="numeric"
                placeholder="Enter set number"
                aria-label="Confirm set number"
              />
              <button type="submit" className="btn secondary" disabled={busy || !confirmSet.trim()}>
                Check
              </button>
            </form>
          ) : null}

          <div className="shop-card-actions">
            {owned ? (
              <>
                <button type="button" className="btn secondary" onClick={() => void addUnbuilt()} disabled={busy}>
                  +1 Unbuilt
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    const set = result.ownership.sets[0];
                    if (set) onViewSet(set);
                  }}
                >
                  View
                </button>
              </>
            ) : result.setNumber ? (
              <button type="button" className="btn primary" onClick={() => void addUnbuilt()} disabled={busy}>
                Add as Unbuilt
              </button>
            ) : null}
            <button type="button" className="btn shop-next" onClick={scanNext}>
              Scan Next
            </button>
          </div>
        </section>
      ) : (
        <p className="shop-hint">{busy ? "Checking…" : "Scan the next box. This only checks the collection."}</p>
      )}

      {trip.length > 0 ? (
        <div className="trip-strip" aria-label="Checked this trip">
          <p>Checked this trip</p>
          <div>
            {trip.map((item) => (
              <span key={item.key} className={item.owned ? "owned" : "missing"}>
                #{item.setNumber} {item.owned ? "Owned" : "New"}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </Scanner>
  );
}

// Is the price tag fair? Compares it with the recent new-set price on Brick Owl.
function MarketLine({ market, tag, onTag }: { market: MarketInfo; tag: string; onTag: (value: string) => void }) {
  const none = market.newUsd === null && market.usedUsd === null && market.retailUsd === null;
  const tagValue = Number(tag.replace(/[$,\s]/g, ""));
  const hasTag = tag.trim() !== "" && Number.isFinite(tagValue) && tagValue > 0;

  function verdict(reference: number | null, label: string) {
    if (!hasTag || reference === null) return null;
    const diff = Math.round((tagValue - reference) * 100) / 100;
    const percent = Math.round((Math.abs(diff) / reference) * 100);
    if (Math.abs(diff) < 0.5) return `About the same as ${label}`;
    return `${formatMoney(Math.abs(diff))} (${percent}%) ${diff < 0 ? "below" : "above"} ${label}`;
  }

  const main = verdict(market.newUsd, "Brick Owl new");
  const retail = verdict(market.retailUsd, "retail");
  const good = hasTag && market.newUsd !== null && tagValue <= market.newUsd;

  return (
    <div className="market" aria-label="Market price">
      {none ? (
        <span>No price found for this set.</span>
      ) : (
        <span>
          {market.newUsd !== null ? <b>New ≈ {formatMoney(market.newUsd)}</b> : null}
          {market.usedUsd !== null ? ` · Used ≈ ${formatMoney(market.usedUsd)}` : ""}
          {market.retailUsd !== null ? ` · Retail ${formatMoney(market.retailUsd)}` : ""}
        </span>
      )}
      <label className="market-tag">
        <span>Price on the tag</span>
        <input value={tag} onChange={(event) => onTag(event.target.value)} inputMode="decimal" placeholder="$" aria-label="Price on the tag" />
      </label>
      {main ? <strong className={good ? "fair" : "pricey"}>{main}</strong> : null}
      {retail ? <small>{retail}</small> : null}
      <small>
        Prices from{" "}
        <a href={market.owlLink} target="_blank" rel="noreferrer">
          Brick Owl
        </a>
        , updated daily.
      </small>
    </div>
  );
}
