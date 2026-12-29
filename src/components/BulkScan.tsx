"use client";

import { useCallback, useRef, useState } from "react";
import { Scanner } from "@/components/Scanner";
import { api } from "@/lib/client";
import type { CollectionSet, ScanResolution, SetStatus } from "@/lib/types";

type BulkScanProps = {
  onClose: () => void;
  onChanged: () => Promise<void>;
  onBulkOff: () => void;
};

type LogEntry = {
  id: number;
  setId: string;
  setNumber: string;
  name: string;
  status: SetStatus;
  note: string;
  undone: boolean;
};

type Pending =
  | { kind: "number"; result: ScanResolution }
  | { kind: "move"; result: ScanResolution }
  | { kind: "owned"; result: ScanResolution; status: SetStatus; savedBarcode: string }
  | { kind: "again"; result: ScanResolution; status: SetStatus };

const DEBOUNCE_MS = 2500;

function nameOf(result: ScanResolution): string {
  return result.lookup?.name || result.productTitle || result.setNumber || "Unknown set";
}

// Box barcode -> Unbuilt. Booklet QR code -> Built.
function statusOf(result: ScanResolution): SetStatus {
  return result.kind === "barcode" ? "unbuilt" : "built";
}

function ownedLabel(result: ScanResolution): string {
  const parts: string[] = [];
  if (result.ownership.built) parts.push(`${result.ownership.built} Built`);
  if (result.ownership.unbuilt) parts.push(`${result.ownership.unbuilt} Unbuilt`);
  return parts.join(" · ");
}

function sessionKey(result: ScanResolution, status: SetStatus): string {
  return `${status}:${(result.setNumber || result.barcode).replace(/-1$/, "")}`;
}

export function BulkToggle({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <label className="bulk-toggle">
      <input type="checkbox" role="switch" checked={on} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <strong>Bulk add</strong>
        <small>Box barcode adds Unbuilt. Booklet QR adds Built.</small>
      </span>
    </label>
  );
}

export function BulkScan({ onClose, onChanged, onBulkOff }: BulkScanProps) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [manual, setManual] = useState("");
  const [confirmSet, setConfirmSet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lastHit = useRef<{ text: string; at: number } | null>(null);
  const working = useRef(false);
  const seen = useRef<Set<string>>(new Set());
  const nextId = useRef(1);

  const record = useCallback((entry: Omit<LogEntry, "id" | "undone">) => {
    setLog((current) => [{ ...entry, id: nextId.current++, undone: false }, ...current].slice(0, 30));
  }, []);

  const add = useCallback(
    async (result: ScanResolution, status: SetStatus) => {
      const path = status === "built" ? "/api/sets/add-built" : "/api/sets/add-unbuilt";
      const data = await api<{ set: CollectionSet; created: boolean }>(path, {
        method: "POST",
        body: JSON.stringify({
          setNumber: result.setNumber,
          name: nameOf(result),
          theme: result.lookup?.theme ?? "",
          imageUrl: result.lookup?.imageUrl ?? "",
          year: result.lookup?.year ?? null,
          pieces: result.lookup?.pieces ?? null,
          barcode: result.barcode,
        }),
      });
      seen.current.add(sessionKey(result, status));
      const copies = data.set.quantity;
      record({
        setId: data.set.id,
        setNumber: result.setNumber,
        name: data.set.name || nameOf(result),
        status,
        note: data.created ? "Added" : `Now ×${copies}`,
      });
      setNotice(`${status === "built" ? "Built" : "Unbuilt"}: ${data.set.name || result.setNumber}`);
      await onChanged();
    },
    [onChanged, record],
  );

  const saveBarcodeOnOwned = useCallback(
    async (result: ScanResolution): Promise<string> => {
      if (!result.barcode) return "";
      const targets = result.ownership.sets.filter(
        (set) => (set.status === "built" || set.status === "unbuilt") && !set.barcode,
      );
      for (const set of targets) {
        await api(`/api/sets/${set.id}`, { method: "PATCH", body: JSON.stringify({ barcode: result.barcode }) });
      }
      if (targets.length > 0) await onChanged();
      return targets.length > 0 ? result.barcode : "";
    },
    [onChanged],
  );

  const process = useCallback(
    async (text: string, format = "", setNumber?: string, typed = false) => {
      const raw = text.trim();
      if (!raw && !setNumber) return;
      const now = Date.now();
      if (!setNumber && !typed && lastHit.current && lastHit.current.text === raw && now - lastHit.current.at < DEBOUNCE_MS) {
        return;
      }
      if (working.current) return;
      working.current = true;
      lastHit.current = { text: raw || setNumber || "", at: now };
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const result = await api<ScanResolution>("/api/scan", {
          method: "POST",
          body: JSON.stringify({ text: raw || setNumber, format, setNumber }),
        });
        if (result.needsSetNumber || !result.setNumber) {
          setConfirmSet(result.setNumber);
          setPending({ kind: "number", result });
          return;
        }
        const status = statusOf(result);
        if (result.kind !== "barcode" && result.promptMoveToBuilt && result.unbuiltMatch) {
          setPending({ kind: "move", result });
          return;
        }
        if (result.ownership.owned) {
          // A box barcode teaches the owned set its barcode (when it has none),
          // whatever you answer next. No question needed for that part.
          const savedBarcode = result.kind === "barcode" ? await saveBarcodeOnOwned(result) : "";
          setPending({ kind: "owned", result, status, savedBarcode });
          return;
        }
        if (seen.current.has(sessionKey(result, status))) {
          setPending({ kind: "again", result, status });
          return;
        }
        await add(result, status);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not add that scan");
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [add, saveBarcodeOnOwned],
  );

  const onDetected = useCallback(
    (hit: { text: string; format: string }) => {
      void process(hit.text, hit.format);
    },
    [process],
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setPending(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work");
    } finally {
      setBusy(false);
    }
  }

  async function moveToBuilt(result: ScanResolution) {
    const target = result.unbuiltMatch;
    if (!target) return;
    await run(async () => {
      const data = await api<{ set: CollectionSet }>(`/api/sets/${target.id}/move-to-built`, { method: "POST" });
      seen.current.add(sessionKey(result, "built"));
      record({
        setId: data.set.id,
        setNumber: result.setNumber,
        name: data.set.name || nameOf(result),
        status: "built",
        note: "Moved Unbuilt → Built",
      });
      setNotice(`Moved to Built: ${data.set.name}`);
      await onChanged();
    });
  }

  async function undo(entry: LogEntry) {
    setError("");
    try {
      await api(`/api/sets/${entry.setId}/remove-one`, { method: "POST" });
      setLog((current) => current.map((item) => (item.id === entry.id ? { ...item, undone: true } : item)));
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not undo that");
    }
  }

  const added = log.filter((entry) => !entry.undone).length;
  const paused = Boolean(pending) || busy;

  return (
    <Scanner
      continuous
      paused={paused}
      title={`Bulk add · ${added} scanned`}
      onDetected={onDetected}
      onClose={onClose}
      toolbar={
        <div className="bulk-toolbar">
          <BulkToggle on onChange={(next) => (next ? undefined : onBulkOff())} />
          <form
            className="shop-manual"
            onSubmit={(event) => {
              event.preventDefault();
              void process(manual, /^\d{8,14}$/.test(manual.trim()) ? "EAN13" : "QRCode", undefined, true).then(() => setManual(""));
            }}
          >
            <input
              value={manual}
              onChange={(event) => setManual(event.target.value)}
              inputMode="numeric"
              placeholder="Set number (Built) or barcode (Unbuilt)"
              aria-label="Set number"
            />
            <button type="submit" className="btn secondary" disabled={busy || !manual.trim()}>
              Add
            </button>
          </form>
        </div>
      }
    >
      {error ? <p className="shop-error">{error}</p> : null}

      {pending?.kind === "number" ? (
        <section className="shop-card missing" role="status">
          <p className="shop-badge">NEED A SET NUMBER</p>
          <span>{pending.result.message || "That code did not include a set number."}</span>
          <form
            className="shop-manual"
            onSubmit={(event) => {
              event.preventDefault();
              const result = pending.result;
              setPending(null);
              void process(result.raw, result.kind === "barcode" ? "EAN13" : "QRCode", confirmSet);
            }}
          >
            <input
              value={confirmSet}
              onChange={(event) => setConfirmSet(event.target.value)}
              inputMode="numeric"
              placeholder="Set number"
              aria-label="Confirm set number"
            />
            <button type="submit" className="btn secondary" disabled={busy || !confirmSet.trim()}>
              Add
            </button>
          </form>
          <div className="shop-card-actions">
            <button type="button" className="btn shop-next" onClick={() => setPending(null)}>
              Skip
            </button>
          </div>
        </section>
      ) : null}

      {pending?.kind === "move" && pending.result.unbuiltMatch ? (
        <section className="shop-card missing" role="status">
          <p className="shop-badge">YOU HAVE THIS UNBUILT</p>
          <strong>{pending.result.unbuiltMatch.name}</strong>
          <span>
            #{pending.result.setNumber}
            {pending.result.unbuiltMatch.quantity > 1 ? ` · ${pending.result.unbuiltMatch.quantity} Unbuilt copies` : ""}. Did you just build one?
          </span>
          <div className="shop-card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => void moveToBuilt(pending.result)}>
              Yes, move one Unbuilt to Built
            </button>
            <button
              type="button"
              className="btn secondary wide"
              disabled={busy}
              onClick={() => void run(() => add(pending.result, "built"))}
            >
              No, add as a new Built set
            </button>
            <button type="button" className="btn shop-next" disabled={busy} onClick={() => setPending(null)}>
              Skip
            </button>
          </div>
        </section>
      ) : null}

      {pending?.kind === "owned" ? (
        <section className="shop-card missing" role="status">
          <p className="shop-badge">YOU ALREADY HAVE THIS</p>
          <strong>{nameOf(pending.result)}</strong>
          <span>
            #{pending.result.setNumber} · {ownedLabel(pending.result)}.
            {pending.savedBarcode ? " Barcode saved to this set." : ""} Add another {pending.status === "built" ? "Built" : "Unbuilt"} copy?
          </span>
          <div className="shop-card-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void run(() => add(pending.result, pending.status))}
            >
              Yes, add another {pending.status === "built" ? "Built" : "Unbuilt"} copy
            </button>
            <button type="button" className="btn shop-next" disabled={busy} onClick={() => setPending(null)}>
              No, skip it
            </button>
          </div>
        </section>
      ) : null}

      {pending?.kind === "again" ? (
        <section className="shop-card missing" role="status">
          <p className="shop-badge">ALREADY SCANNED</p>
          <strong>{nameOf(pending.result)}</strong>
          <span>
            #{pending.result.setNumber} was already added as {pending.status === "built" ? "Built" : "Unbuilt"} in this session. Is this another copy?
          </span>
          <div className="shop-card-actions">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void run(() => add(pending.result, pending.status))}
            >
              Yes, add another copy
            </button>
            <button type="button" className="btn shop-next" disabled={busy} onClick={() => setPending(null)}>
              No, skip it
            </button>
          </div>
        </section>
      ) : null}

      {!pending ? (
        <p className="shop-hint" role="status">
          {busy ? "Adding…" : notice || "Scan a box barcode (Unbuilt) or a booklet QR code (Built)."}
        </p>
      ) : null}

      {log.length > 0 ? (
        <div className="bulk-log" aria-label="Added this session">
          {log.slice(0, 6).map((entry) => (
            <div key={entry.id} className={`bulk-entry ${entry.undone ? "undone" : ""}`}>
              <span className={`bulk-dot ${entry.status}`} aria-hidden="true" />
              <span className="bulk-name">
                #{entry.setNumber} {entry.name}
                <small>
                  {entry.undone ? "Undone" : entry.note} · {entry.status === "built" ? "Built" : "Unbuilt"}
                </small>
              </span>
              {entry.undone ? null : (
                <button type="button" className="btn ghost" onClick={() => void undo(entry)}>
                  Undo
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </Scanner>
  );
}
