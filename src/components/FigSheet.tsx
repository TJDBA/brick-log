"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { ORIGIN_LABELS, type FigGroup, type FigValue } from "@/lib/figs";
import { FIG_STATUS_LABELS, type CollectionMinifig } from "@/lib/types";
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
  group: FigGroup;
  value: FigValue;
  onClose: () => void;
  onViewSet: (setKey: string) => void;
  onEditLoose: (fig: CollectionMinifig) => void;
};

export function FigSheet({ group, value, onClose, onViewSet, onEditLoose }: FigSheetProps) {
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Minifigure details">
      <div className="sheet-card">
        <div className="sheet-head">
          <h2>{group.name}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            Close
          </button>
        </div>
        {group.imageUrl ? <img className="hero" src={group.imageUrl} alt="" /> : null}
        <p className="muted">
          {group.figNumber || "No ID"}
          {group.series ? ` · ${group.series}` : ""}
        </p>
        <p className="owned-total">
          <strong>{group.quantity}</strong> {group.origins.length === 1 && group.origins[0] === "wishlist-set" ? "on your wishlist" : "owned"}
        </p>
        <p>
          {group.origins.map((origin) => (
            <em key={origin} className={`origin-tag ${origin}`}>
              {ORIGIN_LABELS[origin]}
            </em>
          ))}
        </p>
        <FigPriceLine figNumber={group.figNumber} />
        {value.usedTotal !== null || value.newTotal !== null ? (
          <p className="muted fig-worth">
            Worth for what you own:{" "}
            <strong>{formatMoney((value.usedTotal ?? 0) + (value.newTotal ?? 0))}</strong>
            {value.usedTotal !== null ? ` · ${value.usedQty} used × ${formatMoney(value.usedPrice ?? 0)}${value.usedFallback ? " (new price, no used price)" : ""}` : ""}
            {value.newTotal !== null ? ` · ${value.newQty} new × ${formatMoney(value.newPrice ?? 0)}` : ""}. Figures in Built sets and used loose figures use the used price; figures in Unbuilt sets and new loose figures use the new price.
          </p>
        ) : null}

        {group.sets.length > 0 ? (
          <>
            <h3>
              Comes with {group.sets.length} {group.sets.length === 1 ? "set" : "sets"}
            </h3>
            <div className="break-list">
              {group.sets.map((source) => (
                <div key={source.setKey} className="break-row fig-set-row">
                  <span>
                    <strong>
                      #{source.setNumber} {source.setName}
                    </strong>
                    <small className="muted">
                      {" "}
                      · {[
                        source.builtCount ? `${source.builtCount} in Built` : "",
                        source.unbuiltCount ? `${source.unbuiltCount} in Unbuilt` : "",
                        source.wishCount ? `${source.wishCount} on wishlist` : "",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </small>
                  </span>
                  <button type="button" className="btn ghost" onClick={() => onViewSet(source.setKey)}>
                    View set
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {group.loose.length > 0 ? (
          <>
            <h3>Loose copies</h3>
            <div className="break-list">
              {group.loose.map((fig) => (
                <div key={fig.id} className="break-row fig-set-row">
                  <span>
                    <strong>×{fig.quantity}</strong>
                    <small className="muted">
                      {" "}
                      · {fig.series || "No series"} · {fig.condition === "new" ? "New" : "Used"} · {FIG_STATUS_LABELS[fig.status]}
                    </small>
                  </span>
                  <button type="button" className="btn ghost" onClick={() => onEditLoose(fig)}>
                    Edit
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
