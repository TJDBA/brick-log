"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BulkScan, BulkToggle } from "@/components/BulkScan";
import { FigSearch } from "@/components/FigSearch";
import { FigPriceLine, FigSheet, type FigPriceInfo } from "@/components/FigSheet";
import { SetGroupSheet } from "@/components/SetGroupSheet";
import { buildFigGroups, figSetLine, figValue, ORIGIN_LABELS, type FigOrigin } from "@/lib/figs";
import type { FigGroup as FigGroupType } from "@/lib/figs";
import { FIG_SORTS, SET_SORTS, sortFigGroups, sortSetGroups, type FigSort, type SetSort } from "@/lib/sorting";
import { formatMoney, groupKey, groupSets } from "@/lib/groups";
import { Scanner } from "@/components/Scanner";
import { ShoppingMode } from "@/components/ShoppingMode";
import { api } from "@/lib/client";
import { IMPORT_FIELDS, type ImportField } from "@/lib/import-map";
import {
  FIG_STATUS_LABELS,
  PRESET_THEMES,
  STATUS_LABELS,
  type CollectionMinifig,
  type CollectionSet,
  type FigCondition,
  type FigStatus,
  type LookupResult,
  type MinifigLookupResult,
  type OwnershipSummary,
  type ScanResolution,
  type SetInput,
  type SetStatus,
} from "@/lib/types";

type Tab = "sets" | "figs" | "tools";
type ViewMode = "grid" | "list";

type Draft = {
  setNumber: string;
  name: string;
  theme: string;
  customTheme: string;
  quantity: string;
  status: SetStatus;
  barcode: string;
  imageUrl: string;
  year: number | null;
  pieces: number | null;
};

type FigDraft = {
  figNumber: string;
  name: string;
  series: string;
  quantity: string;
  status: FigStatus;
  condition: FigCondition;
  imageUrl: string;
};

const EMPTY_DRAFT: Draft = {
  setNumber: "",
  name: "",
  theme: "",
  customTheme: "",
  quantity: "1",
  status: "unbuilt",
  barcode: "",
  imageUrl: "",
  year: null,
  pieces: null,
};

const EMPTY_FIG: FigDraft = {
  figNumber: "",
  name: "",
  series: "",
  quantity: "1",
  status: "owned",
  condition: "used",
  imageUrl: "",
};

const NO_THEME = "No theme";

function themeValue(theme: string) {
  if (!theme) return { theme: "", customTheme: "" };
  if (PRESET_THEMES.includes(theme as (typeof PRESET_THEMES)[number])) return { theme, customTheme: "" };
  return { theme: "custom", customTheme: theme };
}

function draftFromSet(set: CollectionSet): Draft {
  return {
    setNumber: set.setNumber,
    name: set.name,
    ...themeValue(set.theme),
    quantity: String(set.quantity),
    status: set.status === "sold" ? "unbuilt" : set.status,
    barcode: set.barcode,
    imageUrl: set.imageUrl,
    year: set.year,
    pieces: set.pieces,
  };
}

function toInput(draft: Draft): SetInput {
  return {
    setNumber: draft.setNumber.trim(),
    name: draft.name.trim(),
    theme: draft.theme === "custom" ? draft.customTheme.trim() : draft.theme,
    quantity: draft.quantity ? Number(draft.quantity) : 1,
    status: draft.status,
    barcode: draft.barcode.trim(),
    imageUrl: draft.imageUrl.trim(),
    year: draft.year,
    pieces: draft.pieces,
  };
}

export function BrickLogApp() {
  const [sets, setSets] = useState<CollectionSet[]>([]);
  const [figs, setFigs] = useState<CollectionMinifig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("sets");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "built" | "unbuilt" | "wishlist">("all");
  const [themeFilter, setThemeFilter] = useState("all");
  const [figFilter, setFigFilter] = useState<"all" | FigOrigin>("all");
  const [figStatusFilter, setFigStatusFilter] = useState<"all" | "built" | "unbuilt">("all");
  const [figThemeFilter, setFigThemeFilter] = useState("all");
  const [figPriceFilter, setFigPriceFilter] = useState<"all" | "priced" | "unpriced">("all");
  const [figSort, setFigSort] = useState<FigSort>("name-asc");
  const [setSort, setSetSort] = useState<SetSort>("added-desc");
  const [selectedFigKey, setSelectedFigKey] = useState<string | null>(null);
  const [figPrices, setFigPrices] = useState<Record<string, FigPriceInfo>>({});
  const [figPricesBusy, setFigPricesBusy] = useState(false);
  const [figPricesMessage, setFigPricesMessage] = useState("");
  const [litOnly, setLitOnly] = useState(false);
  const [fillBusy, setFillBusy] = useState(false);
  const [fillMessage, setFillMessage] = useState("");
  const [valuesBusy, setValuesBusy] = useState(false);
  const [valuesMessage, setValuesMessage] = useState("");
  const [refreshValues, setRefreshValues] = useState(false);
  const [retailBusy, setRetailBusy] = useState(false);
  const [retailMessage, setRetailMessage] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [figForm, setFigForm] = useState(false);
  const [figDraft, setFigDraft] = useState<FigDraft>(EMPTY_FIG);
  const [editingFigId, setEditingFigId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResolution | null>(null);
  const [ownership, setOwnership] = useState<OwnershipSummary | null>(null);
  const [confirmSetNumber, setConfirmSetNumber] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvMapping, setCsvMapping] = useState<Record<string, ImportField | "">>({});
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvPreview, setCsvPreview] = useState<Array<Record<string, string>>>([]);
  const [duplicateMode, setDuplicateMode] = useState<"skip" | "merge">("skip");

  const searchRef = useRef<HTMLInputElement>(null);
  const selected = sets.find((set) => set.id === selectedId) ?? null;

  const refresh = useCallback(async () => {
    const [setData, figData, priceData] = await Promise.all([
      api<{ sets: CollectionSet[] }>("/api/sets"),
      api<{ minifigs: CollectionMinifig[] }>("/api/minifigs"),
      api<{ prices: Record<string, FigPriceInfo> }>("/api/figs/prices").catch(() => ({ prices: {} as Record<string, FigPriceInfo> })),
    ]);
    setSets(setData.sets);
    setFigs(figData.minifigs);
    setFigPrices(priceData.prices);
  }, []);

  useEffect(() => {
    void refresh()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the collection"))
      .finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    try {
      setBulkMode(window.localStorage.getItem("brick-log-bulk") === "1");
    } catch {
      // Storage can be unavailable (private mode); bulk mode just starts off.
    }
  }, []);

  function changeBulk(next: boolean) {
    setBulkMode(next);
    try {
      window.localStorage.setItem("brick-log-bulk", next ? "1" : "0");
    } catch {
      // Not persisted; fine.
    }
  }

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const needle = query.trim();
    if (!needle || !/^(\d{3,7}(?:-\d{1,2})?|\d{8,14})$/.test(needle)) {
      setOwnership(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void api<{ ownership: OwnershipSummary }>(`/api/ownership?q=${encodeURIComponent(needle)}`)
        .then((data) => setOwnership(data.ownership.owned || data.ownership.wishlist ? data.ownership : null))
        .catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const visibleSets = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sets
      .filter((set) => (statusFilter === "all" ? true : set.status === statusFilter))
      .filter((set) => (themeFilter === "all" ? true : (set.theme || NO_THEME) === themeFilter))
      .filter((set) => {
        if (!needle) return true;
        return [set.setNumber, set.name, set.theme, set.barcode, ...set.minifigs.map((fig) => fig.name)]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [sets, query, statusFilter, themeFilter]);

  const visibleGroups = useMemo(
    () => sortSetGroups(groupSets(visibleSets).filter((group) => (litOnly ? group.lightKits > 0 : true)), setSort),
    [visibleSets, litOnly, setSort],
  );
  const selectedGroup = useMemo(
    () => (selectedKey ? (groupSets(sets).find((group) => group.key === selectedKey) ?? null) : null),
    [sets, selectedKey],
  );

  // Close the group sheet if its last copy was removed.
  useEffect(() => {
    if (selectedKey && !loading && !selectedGroup) setSelectedKey(null);
  }, [selectedKey, selectedGroup, loading]);

  // Themes that exist in the collection, with how many sets each has.
  const themeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const set of sets) {
      const theme = set.theme || NO_THEME;
      counts.set(theme, (counts.get(theme) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([a], [b]) => {
      if (a === NO_THEME) return 1;
      if (b === NO_THEME) return -1;
      return a.localeCompare(b);
    });
  }, [sets]);

  // If the last set of a theme is edited or removed, drop the stale filter.
  useEffect(() => {
    if (themeFilter !== "all" && !themeOptions.some(([theme]) => theme === themeFilter)) setThemeFilter("all");
  }, [themeFilter, themeOptions]);

  const allFigGroups = useMemo(() => buildFigGroups(sets, figs), [sets, figs]);

  const figValueOf = useCallback(
    (group: FigGroupType) => figValue(group, figPrices[group.figNumber.toLowerCase()]),
    [figPrices],
  );
  const figPriceOf = useCallback((group: FigGroupType) => figValueOf(group).unit, [figValueOf]);

  const figThemeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const group of allFigGroups) for (const theme of group.themes) counts.set(theme, (counts.get(theme) ?? 0) + 1);
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [allFigGroups]);

  useEffect(() => {
    if (figThemeFilter !== "all" && !figThemeOptions.some(([theme]) => theme === figThemeFilter)) setFigThemeFilter("all");
  }, [figThemeFilter, figThemeOptions]);

  const visibleFigs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = allFigGroups
      .filter((fig) => (figFilter === "all" ? true : fig.origins.includes(figFilter)))
      .filter((fig) => (figStatusFilter === "built" ? fig.builtCount > 0 : figStatusFilter === "unbuilt" ? fig.unbuiltCount > 0 : true))
      .filter((fig) => (figThemeFilter === "all" ? true : fig.themes.includes(figThemeFilter)))
      .filter((fig) => {
        if (figPriceFilter === "all") return true;
        const priced = figPriceOf(fig) !== null;
        return figPriceFilter === "priced" ? priced : !priced;
      })
      .filter((fig) => {
        if (!needle) return true;
        const setText = fig.sets.map((source) => `${source.setNumber} ${source.setName}`).join(" ");
        return [fig.name, fig.series, fig.figNumber, setText].join(" ").toLowerCase().includes(needle);
      });
    return sortFigGroups(filtered, figSort, figPriceOf);
  }, [allFigGroups, query, figFilter, figStatusFilter, figThemeFilter, figPriceFilter, figSort, figPriceOf]);

  // Worth of the minifigures shown (so a theme filter totals just that theme).
  // Kept apart from every set and collection value.
  const figTotals = useMemo(() => {
    let usedQty = 0;
    let usedTotal = 0;
    let usedUnpriced = 0;
    let newQty = 0;
    let newTotal = 0;
    for (const group of visibleFigs) {
      const value = figValueOf(group);
      usedQty += value.usedQty;
      newQty += value.newQty;
      if (value.usedQty > 0) value.usedTotal === null ? (usedUnpriced += value.usedQty) : (usedTotal += value.usedTotal);
      if (value.newTotal !== null) newTotal += value.newTotal;
    }
    return { usedQty, usedTotal: Math.round(usedTotal * 100) / 100, usedUnpriced, newQty, newTotal: Math.round(newTotal * 100) / 100 };
  }, [visibleFigs, figValueOf]);

  const totals = useMemo(() => {
    const groups = groupSets(sets);
    return {
      value: groups.reduce((total, group) => total + (group.value ?? 0), 0),
      retail: groups.reduce((total, group) => total + (group.retailTotal ?? 0), 0),
      paid: groups.reduce((total, group) => total + (group.paidTotal ?? 0), 0),
      paidValue: groups.reduce((total, group) => total + (group.paidTotal !== null ? (group.value ?? 0) : 0), 0),
    };
  }, [sets]);

  const totalValue = useMemo(
    () => groupSets(sets).reduce((total, group) => total + (group.value ?? 0), 0),
    [sets],
  );

  const selectedFig = selectedFigKey ? (allFigGroups.find((group) => group.key === selectedFigKey) ?? null) : null;

  const stats = useMemo(() => {
    const built = sets.filter((set) => set.status === "built").reduce((sum, set) => sum + set.quantity, 0);
    const unbuilt = sets.filter((set) => set.status === "unbuilt").reduce((sum, set) => sum + set.quantity, 0);
    return { built, unbuilt, figs: figs.reduce((sum, fig) => sum + fig.quantity, 0) };
  }, [sets, figs]);

  function openAdd(next: Draft = EMPTY_DRAFT) {
    setDraft(next);
    setEditing(false);
    setSelectedId(null);
    setFormOpen(true);
    setScanResult(null);
  }

  async function lookupDraft() {
    if (!draft.setNumber.trim()) return;
    setLookingUp(true);
    setError("");
    try {
      const data = await api<{ found: boolean; result: LookupResult | null }>(
        `/api/lookup?set=${encodeURIComponent(draft.setNumber.trim())}`,
      );
      if (!data.found || !data.result) {
        setError("No catalog match. You can still save the set by hand.");
        return;
      }
      const result = data.result;
      setDraft((current) => ({
        ...current,
        setNumber: result.setNumber,
        name: result.name || current.name,
        ...themeValue(result.theme || current.theme),
        imageUrl: result.imageUrl || current.imageUrl,
        year: result.year,
        pieces: result.pieces,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setLookingUp(false);
    }
  }

  async function saveDraft() {
    const input = toInput(draft);
    if (!input.setNumber || !input.name) {
      setError("Set number and name are required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing && selected) {
        await api(`/api/sets/${selected.id}`, { method: "PATCH", body: JSON.stringify(input) });
      } else {
        await api("/api/sets", { method: "POST", body: JSON.stringify(input) });
      }
      setFormOpen(false);
      setEditing(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save set");
    } finally {
      setSaving(false);
    }
  }

  async function toggleBuilt(set: CollectionSet) {
    const status: SetStatus = set.status === "built" ? "unbuilt" : "built";
    await api(`/api/sets/${set.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await refresh();
  }

  async function fillValues() {
    setValuesBusy(true);
    setValuesMessage("");
    setError("");
    try {
      const data = await api<{ checked: number; updated: number; skippedManual: number; notFound: string[]; noPrice: string[] }>(
        "/api/sets/fill-values",
        { method: "POST", body: JSON.stringify({ refresh: refreshValues }) },
      );
      await refresh();
      const parts = [`Looked at ${data.checked} sets, set ${data.updated} values.`];
      if (data.skippedManual) parts.push(`Left ${data.skippedManual} typed values alone.`);
      if (data.noPrice.length) parts.push(`No recent price: ${data.noPrice.map((n) => `#${n}`).join(", ")}.`);
      if (data.notFound.length) parts.push(`Not on Brick Owl: ${data.notFound.map((n) => `#${n}`).join(", ")}.`);
      setValuesMessage(parts.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up values");
    } finally {
      setValuesBusy(false);
    }
  }

  async function fillFigPrices() {
    setFigPricesBusy(true);
    setFigPricesMessage("");
    setError("");
    try {
      const data = await api<{ looked: number; priced: number; unpriced: number; remaining: number }>("/api/figs/fill-prices", { method: "POST" });
      await refresh();
      const parts = [`Looked up ${data.looked} minifigures, found prices for ${data.priced}.`];
      if (data.unpriced) parts.push(`${data.unpriced} are not listed on Brick Owl.`);
      if (data.remaining) parts.push(`${data.remaining} more to do. Run it again to continue.`);
      setFigPricesMessage(parts.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up minifigure prices");
    } finally {
      setFigPricesBusy(false);
    }
  }

  async function fillRetail() {
    setRetailBusy(true);
    setRetailMessage("");
    setError("");
    try {
      const data = await api<{ looked: number; updatedSets: number; remaining: number; stoppedByLimit: boolean; notFound: string[]; noPrice: string[] }>(
        "/api/sets/fill-retail",
        { method: "POST" },
      );
      await refresh();
      const parts = [`Looked up ${data.looked} sets, set ${data.updatedSets} retail prices.`];
      if (data.stoppedByLimit) parts.push("Brickset's daily limit was reached. Run it again tomorrow.");
      else if (data.remaining > 0) parts.push(`${data.remaining} more to do. Run it again to continue.`);
      if (data.noPrice.length) parts.push(`No US retail price: ${data.noPrice.map((n) => `#${n}`).join(", ")}.`);
      if (data.notFound.length) parts.push(`Not on Brickset: ${data.notFound.map((n) => `#${n}`).join(", ")}.`);
      setRetailMessage(parts.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up retail prices");
    } finally {
      setRetailBusy(false);
    }
  }

  async function fillMissing() {
    setFillBusy(true);
    setFillMessage("");
    setError("");
    try {
      const data = await api<{ checked: number; updated: number; notFound: string[]; failed: string[] }>("/api/sets/fill-missing", {
        method: "POST",
      });
      await refresh();
      const parts = [`Checked ${data.checked} sets, updated ${data.updated}.`];
      if (data.notFound.length) parts.push(`Not in the catalog: ${data.notFound.map((n) => `#${n}`).join(", ")}.`);
      if (data.failed.length) parts.push(`Could not look up: ${data.failed.map((n) => `#${n}`).join(", ")}.`);
      setFillMessage(parts.join(" "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up missing details");
    } finally {
      setFillBusy(false);
    }
  }

  const handleScan = useCallback(async (text: string, format: string, setNumber?: string) => {
    setScannerOpen(false);
    setError("");
    try {
      const result = await api<ScanResolution>("/api/scan", {
        method: "POST",
        body: JSON.stringify({ text, format, setNumber }),
      });
      setScanResult(result);
      setConfirmSetNumber(result.setNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not use that scan");
    }
  }, []);

  const onDetected = useCallback(
    (hit: { text: string; format: string }) => {
      void handleScan(hit.text, hit.format);
    },
    [handleScan],
  );

  function applyScan(result: ScanResolution, status: SetStatus) {
    openAdd({
      ...EMPTY_DRAFT,
      setNumber: result.setNumber || result.lookup?.setNumber || "",
      name: result.lookup?.name || result.productTitle || "",
      ...themeValue(result.lookup?.theme ?? ""),
      imageUrl: result.lookup?.imageUrl ?? "",
      year: result.lookup?.year ?? null,
      pieces: result.lookup?.pieces ?? null,
      barcode: result.barcode,
      status,
    });
  }

  async function addUnbuiltFromScan(result: ScanResolution) {
    await api("/api/sets/add-unbuilt", {
      method: "POST",
      body: JSON.stringify({
        setNumber: result.setNumber,
        name: result.lookup?.name || result.productTitle || result.setNumber,
        theme: result.lookup?.theme ?? "",
        imageUrl: result.lookup?.imageUrl ?? "",
        year: result.lookup?.year ?? null,
        pieces: result.lookup?.pieces ?? null,
        barcode: result.barcode,
        status: "unbuilt",
      }),
    });
    setScanResult(null);
    await refresh();
  }

  async function addOneUnbuilt(summary: OwnershipSummary) {
    const target = summary.sets[0];
    if (!target) return;
    await api("/api/sets/add-unbuilt", {
      method: "POST",
      body: JSON.stringify({
        setNumber: target.setNumber,
        name: target.name,
        theme: target.theme,
        imageUrl: target.imageUrl,
        barcode: target.barcode,
      }),
    });
    setScanResult(null);
    setOwnership(null);
    await refresh();
  }

  async function saveFig() {
    if (!figDraft.name.trim()) {
      setError("Minifigure name is required");
      return;
    }
    const payload = {
      figNumber: figDraft.figNumber.trim(),
      name: figDraft.name.trim(),
      series: figDraft.series.trim(),
      quantity: Number(figDraft.quantity) || 1,
      status: figDraft.status,
      condition: figDraft.condition,
      imageUrl: figDraft.imageUrl,
    };
    if (editingFigId) {
      await api(`/api/minifigs/${editingFigId}`, { method: "PATCH", body: JSON.stringify(payload) });
    } else {
      await api("/api/minifigs", { method: "POST", body: JSON.stringify(payload) });
    }
    setFigForm(false);
    setEditingFigId(null);
    await refresh();
  }

  async function lookupFig() {
    if (!figDraft.figNumber.trim()) return;
    const data = await api<{ found: boolean; result: MinifigLookupResult | null }>(
      `/api/lookup/minifig?fig=${encodeURIComponent(figDraft.figNumber.trim())}`,
    );
    if (!data.found || !data.result) {
      setError("No catalog match for that figure ID.");
      return;
    }
    setFigDraft((current) => ({
      ...current,
      figNumber: data.result!.figNumber,
      name: data.result!.name,
      imageUrl: data.result!.imageUrl,
    }));
  }

  async function previewCsv(text: string) {
    setCsvText(text);
    const data = await api<{
      headers: string[];
      mapping: Record<string, ImportField | "">;
      preview: Array<Record<string, string>>;
    }>("/api/import", { method: "POST", body: JSON.stringify({ csv: text, preview: true }) });
    setCsvHeaders(data.headers);
    setCsvMapping(data.mapping);
    setCsvPreview(data.preview);
  }

  async function runImport() {
    const data = await api<{ imported: number; skipped: number; merged: number }>("/api/import", {
      method: "POST",
      body: JSON.stringify({ csv: csvText, mapping: csvMapping, duplicateMode }),
    });
    setError(`Imported ${data.imported}, merged ${data.merged}, skipped ${data.skipped}.`);
    await refresh();
  }

  const hasSamples = sets.some((set) => set.isSample) || figs.some((fig) => fig.isSample);
  const banner =
    scanResult?.kind === "barcode" && (scanResult.ownership.owned || scanResult.ownership.wishlist)
      ? scanResult.ownership
      : scanResult
        ? null
        : ownership;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Brick Log</p>
          <h1>{tab === "figs" ? "Minifigures" : tab === "tools" ? "Backup" : "Collection"}</h1>
        </div>
        <div className="topbar-actions">
          <p className="statline">
            {stats.built} Built · {stats.unbuilt} Unbuilt
            {totalValue > 0 ? ` · ≈ ${formatMoney(totalValue)}` : ""}
          </p>
          <button type="button" className="shop-launch" onClick={() => setShopOpen(true)}>
            Shop
          </button>
        </div>
      </header>

      <div className="shop-bar">
        <div className="search">
          <label>
            <span className="sr-only">Search or check a set</span>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tab === "figs" ? "Search minifigures" : "Search or type a set number"}
              enterKeyHint="search"
            />
          </label>
          {query ? (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
            >
              ×
            </button>
          ) : null}
        </div>
        <button type="button" className="scan-chip" onClick={() => setScannerOpen(true)}>
          Scan
        </button>
      </div>

      {banner?.label ? (
        <section className="own-banner" role="status">
          <strong>{banner.label}</strong>
          <div className="banner-actions">
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                const first = banner.sets[0];
                if (first) {
                  setSelectedKey(groupKey(first.setNumber));
                  setTab("sets");
                }
              }}
            >
              View Set
            </button>
            <button type="button" className="btn primary" onClick={() => void addOneUnbuilt(banner)}>
              +1 Unbuilt
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setScanResult(null);
                setOwnership(null);
                setScannerOpen(true);
              }}
            >
              Scan Next
            </button>
          </div>
        </section>
      ) : null}

      {error ? (
        <div className="banner">
          {error}
          <button type="button" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      ) : null}

      {tab === "sets" ? (
        <main className="page">
          <div className="chip-row">
            <select
              className="filter-select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {(["built", "unbuilt", "wishlist"] as const).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
            <select
              className="filter-select"
              value={themeFilter}
              onChange={(event) => setThemeFilter(event.target.value)}
              aria-label="Filter by theme"
            >
              <option value="all">All themes</option>
              {themeOptions.map(([theme, count]) => (
                <option key={theme} value={theme}>
                  {theme} ({count})
                </option>
              ))}
            </select>
            <select className="filter-select sort-select" value={setSort} onChange={(event) => setSetSort(event.target.value as SetSort)} aria-label="Sort sets">
              {SET_SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
            <button type="button" className={`chip ${litOnly ? "on" : ""}`} onClick={() => setLitOnly(!litOnly)} aria-pressed={litOnly}>
              💡 Light kits
            </button>
            <button type="button" className="chip" onClick={() => setViewMode(viewMode === "grid" ? "list" : "grid")}>
              {viewMode === "grid" ? "List" : "Grid"}
            </button>
          </div>

          {hasSamples ? (
            <button type="button" className="text-btn" onClick={() => void api("/api/samples", { method: "DELETE" }).then(refresh)}>
              Clear sample sets
            </button>
          ) : null}

          {loading ? <p className="muted">Loading…</p> : null}

          {!loading && sets.length === 0 ? (
            <section className="empty">
              <h2>Start the collection</h2>
              <p>Search a set number in the store, or scan a box.</p>
              <button type="button" className="btn primary" onClick={() => openAdd()}>
                + Add Your First Set
              </button>
              <button type="button" className="btn secondary" onClick={() => setScannerOpen(true)}>
                Scan Barcode / QR
              </button>
              <button type="button" className="btn ghost" onClick={() => void api("/api/samples", { method: "POST" }).then(refresh)}>
                Load 3 Sample Sets
              </button>
            </section>
          ) : null}

          <section className={viewMode === "grid" ? "grid" : "list"}>
            {visibleGroups.map((group) => (
              <button key={group.key} type="button" className="set-card" onClick={() => setSelectedKey(group.key)}>
                <div className="thumb">{group.imageUrl ? <img src={group.imageUrl} alt="" /> : <span>{group.setNumber}</span>}</div>
                <div className="set-copy">
                  <strong>{group.name}</strong>
                  <span>
                    #{group.setNumber}
                    {group.theme ? ` · ${group.theme}` : ""}
                  </span>
                  {group.owned > 0 ? (
                    <em className="owned-count">{group.owned} owned</em>
                  ) : (
                    <em className="status wishlist">{group.wishlist > 0 ? "Wishlist" : "Not owned"}</em>
                  )}
                  {group.owned > 0 ? (
                    <span className="break-line">
                      {group.built > 0 ? <em className="status built">{group.built} Built</em> : null}
                      {group.unbuilt > 0 ? <em className="status unbuilt">{group.unbuilt} Unbuilt</em> : null}
                    </span>
                  ) : null}
                  {group.unitMin !== null && group.unitMax !== null ? (
                    <em className="value-tag">
                      ≈ {group.unitMin === group.unitMax ? formatMoney(group.unitMax) : `${formatMoney(group.unitMin)}–${formatMoney(group.unitMax)}`} each
                    </em>
                  ) : null}
                  {group.lightKits > 0 ? <em className="light-kit">💡 ×{group.lightKits}</em> : null}
                </div>
              </button>
            ))}
          </section>
        </main>
      ) : null}

      {tab === "figs" ? (
        <main className="page">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setFigDraft(EMPTY_FIG);
              setEditingFigId(null);
              setFigForm(true);
            }}
          >
            + Add Minifigure
          </button>
          <div className="filter-grid">
            <select className="filter-select" value={figFilter} onChange={(event) => setFigFilter(event.target.value as typeof figFilter)} aria-label="Filter by source">
              <option value="all">All sources</option>
              <option value="owned-set">From owned sets</option>
              <option value="loose">Not from a set</option>
              <option value="wishlist-set">From wishlist sets</option>
            </select>
            <select
              className="filter-select"
              value={figStatusFilter}
              onChange={(event) => setFigStatusFilter(event.target.value as typeof figStatusFilter)}
              aria-label="Filter by built or unbuilt"
            >
              <option value="all">Built and unbuilt</option>
              <option value="built">In Built sets</option>
              <option value="unbuilt">In Unbuilt sets</option>
            </select>
            <select className="filter-select" value={figThemeFilter} onChange={(event) => setFigThemeFilter(event.target.value)} aria-label="Filter by theme">
              <option value="all">All themes</option>
              {figThemeOptions.map(([theme, count]) => (
                <option key={theme} value={theme}>
                  {theme} ({count})
                </option>
              ))}
            </select>
            <select
              className="filter-select"
              value={figPriceFilter}
              onChange={(event) => setFigPriceFilter(event.target.value as typeof figPriceFilter)}
              aria-label="Filter by price"
            >
              <option value="all">Any price</option>
              <option value="priced">With a price</option>
              <option value="unpriced">No price</option>
            </select>
            <select className="filter-select sort-select" value={figSort} onChange={(event) => setFigSort(event.target.value as FigSort)} aria-label="Sort minifigures">
              {FIG_SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="fig-totals" role="status">
            <p>
              <strong>Used minifigures:</strong> {figTotals.usedQty} {figTotals.usedQty === 1 ? "figure" : "figures"}, worth{" "}
              <strong>{formatMoney(figTotals.usedTotal)}</strong>
              {figTotals.usedUnpriced > 0 ? <small> ({figTotals.usedUnpriced} without a price)</small> : null}
            </p>
            <small>
              Used = figures in Built sets and loose figures marked used. Sealed figures in Unbuilt sets ({figTotals.newQty}, ≈{" "}
              {formatMoney(figTotals.newTotal)}) are not included, and none of this is added to set values.
            </small>
          </div>
          <p className="muted">
            {visibleFigs.length} {visibleFigs.length === 1 ? "minifigure" : "minifigures"}
          </p>
          {visibleFigs.length === 0 ? (
            <p className="muted">{loading ? "Loading…" : "No minifigures to show. Add sets, or add loose figures with the button above."}</p>
          ) : null}
          <section className="list">
            {visibleFigs.map((fig) => (
              <button key={fig.key} type="button" className="set-card" onClick={() => setSelectedFigKey(fig.key)}>
                <div className="thumb">{fig.imageUrl ? <img src={fig.imageUrl} alt="" /> : <span>Fig</span>}</div>
                <div className="set-copy">
                  <strong>{fig.name}</strong>
                  <span>
                    {fig.figNumber || "No ID"}
                    {fig.series ? ` · ${fig.series}` : ""}
                    {fig.quantity > 1 ? ` · ×${fig.quantity}` : ""}
                  </span>
                  <span>
                    {fig.origins.map((origin) => (
                      <em key={origin} className={`origin-tag ${origin}`}>
                        {ORIGIN_LABELS[origin]}
                      </em>
                    ))}
                    {(() => {
                      const value = figValueOf(fig);
                      return (
                        <>
                          {value.usedQty > 0 && value.usedPrice !== null ? (
                            <em className="value-tag"> used ≈ {formatMoney(value.usedPrice)}{value.usedFallback ? "*" : ""}</em>
                          ) : null}
                          {value.newQty > 0 && value.newPrice !== null ? <em className="value-tag"> new ≈ {formatMoney(value.newPrice)}</em> : null}
                          {value.usedQty === 0 && value.newQty === 0 && value.unit !== null ? (
                            <em className="value-tag"> new ≈ {formatMoney(value.unit)}</em>
                          ) : null}
                        </>
                      );
                    })()}
                  </span>
                  {fig.sets.length > 0 ? <span>{figSetLine(fig)}</span> : null}
                </div>
              </button>
            ))}
          </section>
        </main>
      ) : null}

      {tab === "tools" ? (
        <main className="page tools">
          <p className="muted">This collection is shared. Anyone with the link can view and edit it from their phone.</p>
          <button type="button" className="btn primary" onClick={() => void fillMissing()} disabled={fillBusy}>
            {fillBusy ? "Looking up…" : "Look up missing details"}
          </button>
          <p className="muted">
            Fills in empty theme, year, pieces, picture and minifigures from the online catalog. It never changes anything you typed.
          </p>
          {fillMessage ? <p role="status">{fillMessage}</p> : null}
          <button type="button" className="btn primary" onClick={() => void fillValues()} disabled={valuesBusy}>
            {valuesBusy ? "Looking up values…" : "Look up values"}
          </button>
          <label className="check-row">
            <input type="checkbox" checked={refreshValues} onChange={(event) => setRefreshValues(event.target.checked)} />
            <span>Also refresh values that came from Brick Owl</span>
          </label>
          <p className="muted">
            Unbuilt sets get the recent new price, Built sets the used price, converted to dollars. Values you typed are never changed. Prices from{" "}
            <a href="https://www.brickowl.com/?utm_source=BrickLog" target="_blank" rel="noreferrer">
              Brick Owl
            </a>
            .
          </p>
          {valuesMessage ? <p role="status">{valuesMessage}</p> : null}
          <button type="button" className="btn primary" onClick={() => void fillFigPrices()} disabled={figPricesBusy}>
            {figPricesBusy ? "Looking up minifigure prices…" : "Look up minifigure prices"}
          </button>
          <p className="muted">Minifigure prices are for your information. They are not added to any set or collection value.</p>
          {figPricesMessage ? <p role="status">{figPricesMessage}</p> : null}
          <button type="button" className="btn primary" onClick={() => void fillRetail()} disabled={retailBusy}>
            {retailBusy ? "Looking up retail prices…" : "Look up original retail prices"}
          </button>
          <p className="muted">
            US retail prices from{" "}
            <a href="https://brickset.com/?utm_source=BrickLog" target="_blank" rel="noreferrer">
              Brickset
            </a>
            . Prices you typed are never changed.
          </p>
          {retailMessage ? <p role="status">{retailMessage}</p> : null}
          {totals.value > 0 || totals.retail > 0 ? (
            <p>
              Collection: estimated value <strong>{formatMoney(totals.value)}</strong>
              {totals.retail > 0 ? (
                <>
                  , original retail <strong>{formatMoney(totals.retail)}</strong>
                </>
              ) : null}
              .
            </p>
          ) : null}
          {totals.paid > 0 ? (
            <p>
              Paid so far (sets with a price): <strong>{formatMoney(totals.paid)}</strong>, now worth about{" "}
              <strong>{formatMoney(totals.paidValue)}</strong>.
            </p>
          ) : null}
          <a className="btn secondary" href="./api/export?format=csv">
            Export CSV
          </a>
          <label className="btn primary file-btn">
            Upload CSV
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file.text().then(previewCsv).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not read CSV"));
              }}
            />
          </label>
          <label>
            Or paste CSV rows
            <textarea
              rows={5}
              value={csvText}
              onChange={(event) => setCsvText(event.target.value)}
              placeholder={"Set #,Name,Theme,Status,Quantity,Minifigures"}
            />
          </label>
          <button
            type="button"
            className="btn secondary"
            onClick={() => void previewCsv(csvText).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not preview CSV"))}
          >
            Preview columns
          </button>
          {csvHeaders.length > 0 ? (
            <section className="map-card">
              <h2>Column mapping</h2>
              {csvHeaders.map((header) => (
                <label key={header}>
                  {header}
                  <select
                    value={csvMapping[header] ?? ""}
                    onChange={(event) => setCsvMapping({ ...csvMapping, [header]: event.target.value as ImportField | "" })}
                  >
                    <option value="">Ignore</option>
                    {IMPORT_FIELDS.map((field) => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <div className="chip-row">
                <button type="button" className={`chip ${duplicateMode === "skip" ? "on" : ""}`} onClick={() => setDuplicateMode("skip")}>
                  Skip duplicates
                </button>
                <button type="button" className={`chip ${duplicateMode === "merge" ? "on" : ""}`} onClick={() => setDuplicateMode("merge")}>
                  Merge duplicates
                </button>
              </div>
              <div className="preview-table">
                {csvPreview.map((row, index) => (
                  <p key={index}>
                    {row.setNumber || "—"} · {row.name || "Untitled"} · {row.status || "unbuilt"} · ×{row.quantity || "1"}
                  </p>
                ))}
              </div>
              <button type="button" className="btn primary" onClick={() => void runImport().catch((err: unknown) => setError(err instanceof Error ? err.message : "Import failed"))}>
                Import sets
              </button>
            </section>
          ) : null}
        </main>
      ) : null}

      {tab !== "tools" && !formOpen && !figForm && !scanResult && !scannerOpen && !shopOpen && !selected ? (
        <button type="button" className="fab" onClick={() => (tab === "figs" ? setFigForm(true) : openAdd())} aria-label="Quick add">
          +
        </button>
      ) : null}

      <nav className="bottom-nav">
        <button type="button" className={tab === "sets" ? "on" : ""} onClick={() => setTab("sets")}>
          Sets
        </button>
        <button type="button" className={shopOpen ? "on" : ""} onClick={() => setShopOpen(true)}>
          Shop
        </button>
        <button type="button" onClick={() => setScannerOpen(true)}>
          Scan
        </button>
        <button type="button" className={tab === "figs" ? "on" : ""} onClick={() => setTab("figs")}>
          Figs
        </button>
        <button type="button" className={tab === "tools" ? "on" : ""} onClick={() => setTab("tools")}>
          Tools
        </button>
      </nav>

      {formOpen ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label={editing ? "Edit set" : "Add set"}>
          <div className="sheet-card">
            <div className="sheet-head">
              <h2>{editing ? "Edit set" : "Add set"}</h2>
              <button type="button" className="icon-btn" onClick={() => setFormOpen(false)}>
                Close
              </button>
            </div>
            {!editing ? (
              <button type="button" className="btn secondary full" onClick={() => setScannerOpen(true)}>
                Scan Barcode / QR
              </button>
            ) : null}
            <div className="form-grid">
              <label>
                Set number
                <div className="inline">
                  <input
                    value={draft.setNumber}
                    onChange={(event) => setDraft({ ...draft, setNumber: event.target.value })}
                    inputMode="numeric"
                    placeholder="75192"
                  />
                  <button type="button" className="btn secondary" onClick={() => void lookupDraft()} disabled={lookingUp}>
                    {lookingUp ? "…" : "Look up"}
                  </button>
                </div>
              </label>
              <label>
                Set name
                <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label>
                Theme
                <select value={draft.theme} onChange={(event) => setDraft({ ...draft, theme: event.target.value })}>
                  <option value="">Theme</option>
                  {PRESET_THEMES.map((theme) => (
                    <option key={theme} value={theme}>
                      {theme}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
              </label>
              {draft.theme === "custom" ? (
                <label>
                  Custom theme
                  <input value={draft.customTheme} onChange={(event) => setDraft({ ...draft, customTheme: event.target.value })} />
                </label>
              ) : null}
              <div className="status-toggle">
                <button type="button" className={draft.status === "built" ? "on built" : ""} onClick={() => setDraft({ ...draft, status: "built" })}>
                  Built
                </button>
                <button type="button" className={draft.status === "unbuilt" ? "on unbuilt" : ""} onClick={() => setDraft({ ...draft, status: "unbuilt" })}>
                  Unbuilt
                </button>
              </div>
              <button
                type="button"
                className={`chip subtle ${draft.status === "wishlist" ? "on" : ""}`}
                onClick={() => setDraft({ ...draft, status: draft.status === "wishlist" ? "unbuilt" : "wishlist" })}
              >
                Wishlist
              </button>
              <label>
                Quantity
                <input value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} inputMode="numeric" />
              </label>
            </div>
            <button type="button" className="btn primary full" onClick={() => void saveDraft()} disabled={saving}>
              {saving ? "Saving…" : "Save set"}
            </button>
          </div>
        </div>
      ) : null}

      {selectedFig && !selectedGroup && !formOpen && !figForm ? (
        <FigSheet
          group={selectedFig}
          onClose={() => setSelectedFigKey(null)}
          onViewSet={(setKey) => setSelectedKey(setKey)}
          value={figValueOf(selectedFig)}
          onEditLoose={(fig) => {
            setFigDraft({
              figNumber: fig.figNumber,
              name: fig.name,
              series: fig.series,
              quantity: String(fig.quantity),
              status: fig.status,
              condition: fig.condition,
              imageUrl: fig.imageUrl,
            });
            setEditingFigId(fig.id);
            setFigForm(true);
          }}
        />
      ) : null}

      {selectedGroup && !selected && !formOpen ? (
        <SetGroupSheet
          group={selectedGroup}
          onClose={() => setSelectedKey(null)}
          onChanged={refresh}
          onOpenRow={(id) => setSelectedId(id)}
          onError={setError}
        />
      ) : null}

      {selected && !formOpen ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Set details">
          <div className="sheet-card">
            <div className="sheet-head">
              <h2>{selected.name}</h2>
              <button type="button" className="icon-btn" onClick={() => setSelectedId(null)}>
                Close
              </button>
            </div>
            {selected.imageUrl ? <img className="hero" src={selected.imageUrl} alt="" /> : null}
            <p className="muted">
              #{selected.setNumber}
              {selected.theme ? ` · ${selected.theme}` : ""}
              {selected.quantity > 1 ? ` · ×${selected.quantity}` : ""}
            </p>
            <div className="status-toggle">
              <button type="button" className={selected.status === "built" ? "on built" : ""} onClick={() => void toggleBuilt(selected)}>
                Built
              </button>
              <button type="button" className={selected.status !== "built" ? "on unbuilt" : ""} onClick={() => void toggleBuilt(selected)}>
                Unbuilt
              </button>
            </div>
            <h3>Minifigures</h3>
            <div className="fig-tags">
              {selected.minifigs.length === 0 ? <p className="muted">No minifigures listed yet.</p> : null}
              {selected.minifigs.map((fig) => (
                <span key={fig.id} className="fig-tag">
                  {fig.name}
                  {fig.quantity > 1 ? ` ×${fig.quantity}` : ""}
                  <button
                    type="button"
                    aria-label={`Remove ${fig.name}`}
                    onClick={() =>
                      void api(`/api/sets/${selected.id}/minifigs?figId=${encodeURIComponent(fig.id)}`, { method: "DELETE" }).then(refresh)
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <FigSearch
              label="Add a minifigure: search by name, series or set"
              onPick={(hit) =>
                void api(`/api/sets/${selected.id}/minifigs`, {
                  method: "POST",
                  body: JSON.stringify({ figNumber: hit.figNumber, name: hit.name }),
                })
                  .then(refresh)
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add that minifigure"))
              }
              onManual={(name) =>
                void api(`/api/sets/${selected.id}/minifigs`, { method: "POST", body: JSON.stringify({ name }) })
                  .then(refresh)
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add that minifigure"))
              }
            />
            <div className="sheet-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setDraft(draftFromSet(selected));
                  setEditing(true);
                  setFormOpen(true);
                }}
              >
                Edit
              </button>
              <button type="button" className="btn secondary" onClick={() => void api(`/api/sets/${selected.id}/duplicate`, { method: "POST" }).then(refresh)}>
                Duplicate
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() =>
                  void api(`/api/sets/${selected.id}`, { method: "DELETE" }).then(async () => {
                    setSelectedId(null);
                    await refresh();
                  })
                }
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {figForm ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Minifigure">
          <div className="sheet-card">
            <div className="sheet-head">
              <h2>{editingFigId ? "Edit minifigure" : "Add minifigure"}</h2>
              <button type="button" className="icon-btn" onClick={() => setFigForm(false)}>
                Close
              </button>
            </div>
            {!editingFigId ? (
              <FigSearch
                onPick={(hit) =>
                  setFigDraft((current) => ({
                    ...current,
                    figNumber: hit.figNumber,
                    name: hit.name,
                    imageUrl: hit.imageUrl,
                    series: current.series || hit.series,
                  }))
                }
              />
            ) : null}
            {figDraft.imageUrl ? <img className="hero" src={figDraft.imageUrl} alt="" /> : null}
            <FigPriceLine figNumber={figDraft.figNumber} />
            <div className="form-grid">
              <label>
                Figure ID
                <div className="inline">
                  <input value={figDraft.figNumber} onChange={(event) => setFigDraft({ ...figDraft, figNumber: event.target.value })} placeholder="fig-001714" />
                  <button type="button" className="btn secondary" onClick={() => void lookupFig()}>
                    Look up
                  </button>
                </div>
              </label>
              <label>
                Name
                <input value={figDraft.name} onChange={(event) => setFigDraft({ ...figDraft, name: event.target.value })} />
              </label>
              <label>
                Series / theme
                <input value={figDraft.series} onChange={(event) => setFigDraft({ ...figDraft, series: event.target.value })} placeholder="Series 25" />
              </label>
              <label>
                Quantity
                <input value={figDraft.quantity} onChange={(event) => setFigDraft({ ...figDraft, quantity: event.target.value })} inputMode="numeric" />
              </label>
              <label>
                Condition
                <select value={figDraft.condition} onChange={(event) => setFigDraft({ ...figDraft, condition: event.target.value as FigCondition })}>
                  <option value="used">Used (priced as used)</option>
                  <option value="new">New (priced as new)</option>
                </select>
              </label>
              <label>
                Status
                <select value={figDraft.status} onChange={(event) => setFigDraft({ ...figDraft, status: event.target.value as FigStatus })}>
                  {Object.entries(FIG_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="button" className="btn primary full" onClick={() => void saveFig().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save"))}>
              Save minifigure
            </button>
            {editingFigId ? (
              <button
                type="button"
                className="btn danger full"
                onClick={() =>
                  void api(`/api/minifigs/${editingFigId}`, { method: "DELETE" }).then(async () => {
                    setFigForm(false);
                    await refresh();
                  })
                }
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {scanResult && !(scanResult.kind === "barcode" && (scanResult.ownership.owned || scanResult.ownership.wishlist)) ? (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Scan result">
          <div className="sheet-card">
            <div className="sheet-head">
              <h2>Scan result</h2>
              <button type="button" className="icon-btn" onClick={() => setScanResult(null)}>
                Close
              </button>
            </div>
            {scanResult.promptMoveToBuilt ? null : <p>{scanResult.message}</p>}
            {scanResult.raw ? <p className="decoded">{scanResult.raw}</p> : null}

            {scanResult.promptMoveToBuilt && scanResult.unbuiltMatch ? (
              <div className="stack">
                <p className="prompt">
                  You already have {scanResult.unbuiltMatch.name} (#{scanResult.unbuiltMatch.setNumber}) marked Unbuilt. Move Unbuilt copy to Built, or add as a new Built set?
                </p>
                <button
                  type="button"
                  className="btn primary full"
                  onClick={() =>
                    void api(`/api/sets/${scanResult.unbuiltMatch!.id}/move-to-built`, { method: "POST" })
                      .then(async () => {
                        await refresh();
                        setScanResult(null);
                      })
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not move that set"))
                  }
                >
                  Move Unbuilt copy to Built
                </button>
                <button type="button" className="btn secondary full" onClick={() => applyScan(scanResult, "built")}>
                  Add as New Built Set
                </button>
              </div>
            ) : null}

            {scanResult.needsSetNumber ? (
              <div className="stack">
                <label>
                  Set number
                  <input value={confirmSetNumber} onChange={(event) => setConfirmSetNumber(event.target.value)} inputMode="numeric" />
                </label>
                <button
                  type="button"
                  className="btn primary full"
                  onClick={() => void handleScan(scanResult.raw, scanResult.kind === "qr" ? "QRCode" : scanResult.kind, confirmSetNumber)}
                >
                  Continue
                </button>
              </div>
            ) : null}

            {!scanResult.promptMoveToBuilt && !scanResult.needsSetNumber && scanResult.kind === "barcode" ? (
              <button type="button" className="btn primary full" onClick={() => void addUnbuiltFromScan(scanResult)}>
                Add as Unbuilt
              </button>
            ) : null}

            {!scanResult.promptMoveToBuilt && !scanResult.needsSetNumber && scanResult.kind !== "barcode" ? (
              <button type="button" className="btn primary full" onClick={() => applyScan(scanResult, "built")}>
                Add as Built
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {scannerOpen && !bulkMode ? (
        <Scanner
          onDetected={onDetected}
          onClose={() => setScannerOpen(false)}
          toolbar={<BulkToggle on={false} onChange={changeBulk} />}
        />
      ) : null}
      {scannerOpen && bulkMode ? (
        <BulkScan onClose={() => setScannerOpen(false)} onChanged={refresh} onBulkOff={() => changeBulk(false)} />
      ) : null}
      {shopOpen ? (
        <ShoppingMode
          onClose={() => setShopOpen(false)}
          onChanged={refresh}
          onViewSet={(set) => {
            setShopOpen(false);
            setSelectedKey(groupKey(set.setNumber));
            setTab("sets");
          }}
        />
      ) : null}
    </div>
  );
}
