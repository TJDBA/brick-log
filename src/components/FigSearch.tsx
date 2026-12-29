"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

export type FigHit = { figNumber: string; name: string; imageUrl: string; setHint: string; series: string };

type FigSearchProps = {
  onPick: (fig: FigHit) => void;
  /** Offered when the catalog has nothing: add the typed text as a plain name. */
  onManual?: (name: string) => void;
  label?: string;
};

// Search the catalog by words from a minifigure's name, series or set,
// so you do not need to know its ID.
export function FigSearch({ onPick, onManual, label = "Search by name, series or set" }: FigSearchProps) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<FigHit[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const latest = useRef(0);

  useEffect(() => {
    const query = text.trim();
    if (query.length < 2) {
      setResults([]);
      setState("idle");
      return;
    }
    const id = ++latest.current;
    setState("loading");
    const timer = window.setTimeout(() => {
      void api<{ results: FigHit[] }>(`/api/lookup/minifig?q=${encodeURIComponent(query)}`)
        .then((data) => {
          if (id !== latest.current) return;
          setResults(data.results);
          setState("done");
        })
        .catch(() => {
          if (id !== latest.current) return;
          setResults([]);
          setState("error");
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <div className="fig-search">
      <label>
        {label}
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="e.g. pirate captain, series 25"
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>
      {state === "loading" ? <p className="muted">Searching… the first search can take a few seconds.</p> : null}
      {state === "error" ? <p className="muted">Search is unavailable right now. You can still type a name below.</p> : null}
      {state === "done" && results.length === 0 ? <p className="muted">No match in the catalog.</p> : null}
      {results.length > 0 ? (
        <ul className="fig-results">
          {results.map((fig) => (
            <li key={fig.figNumber}>
              <button
                type="button"
                className="fig-hit"
                onClick={() => {
                  onPick(fig);
                  setText("");
                  setResults([]);
                  setState("idle");
                }}
              >
                <span className="fig-hit-img">{fig.imageUrl ? <img src={fig.imageUrl} alt="" loading="lazy" /> : null}</span>
                <span className="fig-hit-copy">
                  <strong>{fig.name}</strong>
                  <small>
                    {fig.figNumber}
                    {fig.series ? ` · ${fig.series}` : ""}
                    {!fig.series && fig.setHint ? ` · ${fig.setHint}` : ""}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {onManual && text.trim().length >= 2 && state !== "loading" ? (
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            onManual(text.trim());
            setText("");
            setResults([]);
            setState("idle");
          }}
        >
          Add “{text.trim()}” as a plain name
        </button>
      ) : null}
    </div>
  );
}
