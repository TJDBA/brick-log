"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import { formatMoney, type SetGroup } from "@/lib/groups";
import { STATUS_LABELS, type CollectionSet, type SetStatus } from "@/lib/types";

type SetGroupSheetProps = {
  group: SetGroup;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenRow: (id: string) => void;
  onError: (message: string) => void;
};

const MAX_QTY = 999;
const MAX_KITS = 99;

function Stepper({
  label,
  value,
  max,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  function commit(raw: string) {
    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed) || raw.trim() === "") {
      setText(String(value));
      return;
    }
    const next = Math.min(max, Math.max(0, parsed));
    // Show the saved value until the change comes back from the server.
    setText(String(value));
    if (next !== value) onCommit(next);
  }

  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="icon-btn" aria-label={`Fewer ${label}`} disabled={disabled || value <= 0} onClick={() => onCommit(value - 1)}>
        −
      </button>
      <input
        value={text}
        inputMode="numeric"
        aria-label={`${label} quantity`}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <button type="button" className="icon-btn" aria-label={`More ${label}`} disabled={disabled || value >= max} onClick={() => onCommit(value + 1)}>
        +
      </button>
    </div>
  );
}

function brickOwlLink(setNumber: string): string {
  const number = /-\d+$/.test(setNumber) ? setNumber : `${setNumber}-1`;
  return `https://www.brickowl.com/search/catalog?query=${encodeURIComponent(number)}&jump=1&cat=3&utm_source=BrickLog`;
}

function ValueInput({
  value,
  disabled,
  onCommit,
  source,
  label = "Value each",
}: {
  value: number | null;
  disabled: boolean;
  onCommit: (next: number | null) => void;
  source?: ReactNode;
  label?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => setText(value === null ? "" : String(value)), [value]);

  function commit() {
    const trimmed = text.trim().replace(/^\$/, "").replace(/,/g, "");
    if (trimmed === "") {
      if (value !== null) onCommit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setText(value === null ? "" : String(value));
      return;
    }
    if (parsed !== value) onCommit(Math.round(parsed * 100) / 100);
  }

  return (
    <div className="value-wrap">
    <label className="value-input">
      <span>{label}</span>
      <span className="value-field">
        <span aria-hidden="true">$</span>
        <input
          value={text}
          inputMode="decimal"
          placeholder="Not set"
          aria-label={`${label} in dollars`}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </span>
    </label>
    {source ? <small className="value-source">{source}</small> : null}
    </div>
  );
}

export function SetGroupSheet({ group, onClose, onChanged, onOpenRow, onError }: SetGroupSheetProps) {
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save that change");
    } finally {
      setBusy(false);
    }
  }

  // Quantity of one row. Zero removes the row, so ask first.
  function setRowQty(row: CollectionSet, next: number) {
    if (next <= 0) {
      if (!window.confirm(`Remove ${row.quantity > 1 ? "all " : "the last "}${STATUS_LABELS[row.status]} ${row.quantity > 1 ? "copies" : "copy"} of ${group.name}?`)) {
        void onChanged();
        return;
      }
      void run(async () => {
        await api(`/api/sets/${row.id}`, { method: "DELETE" });
      });
      return;
    }
    void run(async () => {
      await api(`/api/sets/${row.id}`, { method: "PATCH", body: JSON.stringify({ quantity: next }) });
    });
  }

  // First copy of a status that has no row yet.
  function createRow(status: "built" | "unbuilt", quantity: number) {
    void run(async () => {
      const path = status === "built" ? "/api/sets/add-built" : "/api/sets/add-unbuilt";
      const data = await api<{ set: CollectionSet }>(path, {
        method: "POST",
        body: JSON.stringify({
          setNumber: group.setNumber,
          name: group.name,
          theme: group.theme,
          imageUrl: group.imageUrl,
          year: group.year,
          pieces: group.pieces,
          barcode: group.primary.barcode,
        }),
      });
      if (quantity > 1) {
        await api(`/api/sets/${data.set.id}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
      }
    });
  }

  // Light kits belong to the set, not to one copy: the total sits on the
  // first row and the other rows are set to 0.
  function setKits(next: number) {
    void run(async () => {
      await api(`/api/sets/${group.primary.id}`, { method: "PATCH", body: JSON.stringify({ lightKits: next }) });
      for (const row of group.rows) {
        if (row.id !== group.primary.id && row.lightKits > 0) {
          await api(`/api/sets/${row.id}`, { method: "PATCH", body: JSON.stringify({ lightKits: 0 }) });
        }
      }
    });
  }

  function setValue(row: CollectionSet, next: number | null) {
    void run(async () => {
      await api(`/api/sets/${row.id}`, { method: "PATCH", body: JSON.stringify({ estimatedValue: next }) });
    });
  }

  // Retail price belongs to the set, so it is written to every row of it.
  function setRetail(next: number | null) {
    void run(async () => {
      for (const row of group.rows) {
        await api(`/api/sets/${row.id}`, { method: "PATCH", body: JSON.stringify({ retailPrice: next }) });
      }
    });
  }

  // Price paid belongs to the set, so it is written to every row of it.
  function setPaid(next: number | null) {
    void run(async () => {
      for (const row of group.rows) {
        await api(`/api/sets/${row.id}`, { method: "PATCH", body: JSON.stringify({ purchasePrice: next }) });
      }
    });
  }

  const retailFromBrickset = group.rows.some((row) => row.retailSource === "brickset");
  const unbuiltRow = group.rows.find((row) => row.status === "unbuilt");

  function statusLines(status: "built" | "unbuilt") {
    const rows = group.rows.filter((row) => row.status === status);
    if (rows.length === 0) {
      return (
        <div className="break-row">
          <span className={`status ${status}`}>{STATUS_LABELS[status]}</span>
          <Stepper label={STATUS_LABELS[status]} value={0} max={MAX_QTY} disabled={busy} onCommit={(next) => next > 0 && createRow(status, next)} />
        </div>
      );
    }
    return rows.map((row) => (
      <div key={row.id} className="break-block">
        <div className="break-row">
          <span className={`status ${status}`}>
            {STATUS_LABELS[status]}
            {row.name !== group.name ? <small> · {row.name}</small> : null}
          </span>
          <Stepper label={STATUS_LABELS[status]} value={row.quantity} max={MAX_QTY} disabled={busy} onCommit={(next) => setRowQty(row, next)} />
          <button type="button" className="btn ghost" onClick={() => onOpenRow(row.id)}>
            Details
          </button>
        </div>
        <ValueInput
          value={row.estimatedValue}
          disabled={busy}
          onCommit={(next) => setValue(row, next)}
          source={
            row.valueSource === "brickowl" ? (
              <>
                Price from{" "}
                <a href={brickOwlLink(row.setNumber)} target="_blank" rel="noreferrer">
                  Brick Owl
                </a>
                {row.valueUpdated ? ` · ${row.valueUpdated}` : ""}
              </>
            ) : null
          }
        />
      </div>
    ));
  }

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Set details">
      <div className="sheet-card">
        <div className="sheet-head">
          <h2>{group.name}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            Close
          </button>
        </div>
        {group.imageUrl ? <img className="hero" src={group.imageUrl} alt="" /> : null}
        <p className="muted">
          #{group.setNumber}
          {group.theme ? ` · ${group.theme}` : ""}
          {group.year ? ` · ${group.year}` : ""}
          {group.pieces ? ` · ${group.pieces.toLocaleString()} pieces` : ""}
        </p>
        <p className="owned-total">
          <strong>{group.owned}</strong> owned
        </p>

        <h3>Built and Unbuilt</h3>
        <div className="break-list">
          {statusLines("built")}
          {statusLines("unbuilt")}
        </div>
        <p className="muted value-total">
          {group.value !== null ? (
            <>
              Estimated value: <strong>{formatMoney(group.value)}</strong>
            </>
          ) : (
            "Add a value each to see the total."
          )}
        </p>
        <ValueInput
          label="Original retail"
          value={group.retail}
          disabled={busy}
          onCommit={setRetail}
          source={
            retailFromBrickset ? (
              <>
                Retail price from{" "}
                <a href={`https://brickset.com/sets/${encodeURIComponent(/-\d+$/.test(group.setNumber) ? group.setNumber : `${group.setNumber}-1`)}`} target="_blank" rel="noreferrer">
                  Brickset
                </a>
              </>
            ) : null
          }
        />
        <ValueInput
          label="Paid each (before tax)"
          value={group.paid}
          disabled={busy}
          onCommit={setPaid}
          source={group.paidDate ? `First bought ${group.paidDate}` : null}
        />
        {group.paidTotal !== null ? (
          <p className="muted value-total">
            Paid for what you own: <strong>{formatMoney(group.paidTotal)}</strong>
            {group.value !== null && group.value !== group.paidTotal
              ? ` · estimated value is ${formatMoney(Math.abs(group.value - group.paidTotal))} ${group.value > group.paidTotal ? "above" : "below"} what you paid`
              : ""}
          </p>
        ) : null}
        {group.retailTotal !== null ? (
          <p className="muted value-total">
            Retail for what you own: <strong>{formatMoney(group.retailTotal)}</strong>
            {group.value !== null && group.value !== group.retailTotal
              ? ` · estimated value is ${formatMoney(Math.abs(group.value - group.retailTotal))} ${group.value > group.retailTotal ? "above" : "below"} retail`
              : ""}
          </p>
        ) : null}
        {unbuiltRow ? (
          <button
            type="button"
            className="btn secondary full"
            disabled={busy}
            onClick={() => void run(async () => void (await api(`/api/sets/${unbuiltRow.id}/move-to-built`, { method: "POST" })))}
          >
            Move one Unbuilt to Built
          </button>
        ) : null}

        {group.rows.some((row) => row.status === "wishlist" || row.status === "sold") ? (
          <>
            <h3>Other</h3>
            <div className="break-list">
              {group.rows
                .filter((row) => row.status === "wishlist" || row.status === "sold")
                .map((row) => (
                  <div key={row.id} className="break-row">
                    <span className={`status ${row.status}`}>
                      {STATUS_LABELS[row.status as SetStatus]} ×{row.quantity}
                    </span>
                    <button type="button" className="btn ghost" onClick={() => onOpenRow(row.id)}>
                      Details
                    </button>
                  </div>
                ))}
            </div>
          </>
        ) : null}

        <h3>Light kits</h3>
        <div className="break-row">
          <span className="light-kit">💡 Kits for this set</span>
          <Stepper label="Light kits" value={group.lightKits} max={MAX_KITS} disabled={busy} onCommit={setKits} />
        </div>
      </div>
    </div>
  );
}
