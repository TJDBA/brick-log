"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { ORIGIN_LABELS, type FigEntry } from "@/lib/figs";
import { formatMoney } from "@/lib/groups";

export type FigPriceInfo = { newUsd: number | null; usedUsd: number | null; found: boolean; updated: string };

function owlFigLink(figNumber: string): string {
  return `https://www.brickowl.com/search/catalog?query=${encodeURIComponent(figNumber)}&jump=1&utm_source=BrickLog`;
}

// Looks up (and saves) one figure's Brick Owl price when it is first shown.
export function useFigPrice(figNumber: string): { price: FigPriceInfo | null; state: "idle" | "loading" | "done" | "off" } {
  const [price, setPrice] = useState<FigPriceInfo | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "done" | "off">("idle");
  useEffect(() => {
    if (!/^fig-\d+$/i.test(figNumber)) {
      setPrice(null);
      setState("idle");
      return;
    }
    let cancelled = false;
    setState("loading");
    void api<{ price: FigPriceInfo | null; configured: boolean }>(`/api/figs/prices?fig=${encodeURIComponent(figNumber)}`)
      .then((data) => {
        if (cancelled) return;
        setPrice(data.price);
        setState(data.configured ? "done" : data.price ? "done" : "off");
      })
      .catch(() => {
        if (!cancelled) setState("done");
      });
    return () => {
      cancelled = true;
    };
  }, [figNumber]);
  return { price, state };
}

export function FigPriceLine({ figNumber }: { figNumber: string }) {
  const { price, state } = useFigPrice(figNumber);
  if (!/^fig-\d+$/i.test(figNumber)) return null;
  return (
    <div className="fig-price" role="status">
      {state === "loading" ? <span>Looking up the price…</span> : null}
      {state === "off" ? <span>Add a Brick Owl key to see prices.</span> : null}
      {state === "done" && !price ? <span>No price on Brick Owl for this figure.</span> : null}
      {price ? (
        <span>
          {price.newUsd !== null ? <strong>New ≈ {formatMoney(price.newUsd)}</strong> : null}
          {price.usedUsd !== null ? ` · Used ≈ ${formatMoney(price.usedUsd)}` : ""}
          <small>
            {" "}
            Not counted in your set or collection value. Prices from{" "}
            <a href={owlFigLink(figNumber)} target="_blank" rel="noreferrer">
              Brick Owl
            </a>
            , {price.updated}.
          </small>
        </span>
      ) : null}
    </div>
  );
}

type FigSheetProps = {
  entry: FigEntry;
  /** Every entry for the same figure, so each set it comes with can be listed. */
  related: FigEntry[];
  onClose: () => void;
  onViewSet: (setKey: string) => void;
};

export function FigSheet({ entry, related, onClose, onViewSet }: FigSheetProps) {
  const sets = related.filter((item) => item.setKey);
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Minifigure details">
      <div className="sheet-card">
        <div className="sheet-head">
          <h2>{entry.name}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            Close
          </button>
        </div>
        {entry.imageUrl ? <img className="hero" src={entry.imageUrl} alt="" /> : null}
        <p className="muted">
          {entry.figNumber || "No ID"}
          {entry.series ? ` · ${entry.series}` : ""}
        </p>
        <p>
          <em className={`origin-tag ${entry.origin}`}>{ORIGIN_LABELS[entry.origin]}</em>
        </p>
        <FigPriceLine figNumber={entry.figNumber} />

        <h3>Comes with</h3>
        <div className="break-list">
          {sets.map((item) => (
            <div key={item.key} className="break-row fig-set-row">
              <span>
                <strong>
                  #{item.setNumber} {item.setName}
                </strong>
                <small className="muted">
                  {" "}
                  · {item.quantity > 1 ? `${item.quantity} figures · ` : ""}
                  {item.detail}
                </small>
              </span>
              <button type="button" className="btn ghost" onClick={() => item.setKey && onViewSet(item.setKey)}>
                View set
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
