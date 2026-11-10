import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Check, Globe2 } from "lucide-react";
import Flag from "./Flag";

export type CountryOption = {
  country_code: string;
  country_name: string;
  flag?: string;
  currency: string;
};

type Props = {
  value: CountryOption | null;
  options: CountryOption[];          // liste complète
  featured?: CountryOption[];        // mises en avant en tête de liste
  onChange: (c: CountryOption) => void;
  placeholder?: string;
};

const CHUNK = 50;

export default function CountrySelect({ value, options, featured = [], onChange, placeholder = "Choisir un pays" }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(CHUNK);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, []);

  useEffect(() => { if (open) { setQ(""); setLimit(CHUNK); setTimeout(() => inputRef.current?.focus(), 30); } }, [open]);

  const match = (c: CountryOption) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return c.country_name.toLowerCase().includes(s)
      || c.country_code.toLowerCase().includes(s)
      || c.currency.toLowerCase().includes(s);
  };

  const featIds = useMemo(() => new Set(featured.map((c) => c.country_code)), [featured]);
  const featList = featured.filter(match);
  const restAll = options.filter((c) => !featIds.has(c.country_code)).filter(match);
  const restList = restAll.slice(0, limit);

  const Row = ({ c }: { c: CountryOption }) => (
    <button
      key={c.country_code}
      type="button"
      className={`cs-item ${value?.country_code === c.country_code ? "sel" : ""}`}
      onClick={() => { onChange(c); setOpen(false); }}
    >
      <span className="cs-flag">{c.flag ? <Flag code={c.country_code} size={20} /> : <Globe2 size={16} />}</span>
      <span className="cs-name">{c.country_name}</span>
      <span className="cs-ccy">{c.currency}</span>
      {value?.country_code === c.country_code && <Check size={15} color="var(--green-dark)" />}
    </button>
  );

  return (
    <div className="cs" ref={ref}>
      <button type="button" className={`cs-btn ${open ? "open" : ""}`} onClick={() => setOpen(!open)}>
        {value ? (
          <>
            <span className="cs-flag"><Flag code={value.country_code} size={20} /></span>
            <span className="cs-name">{value.country_name}</span>
            <span className="cs-ccy">{value.currency}</span>
          </>
        ) : (
          <span className="cs-name" style={{ color: "var(--muted-2)" }}>{placeholder}</span>
        )}
        <ChevronDown size={15} color="var(--muted)" style={{ flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
      </button>
      {open && (
        <div className="cs-panel">
          <div className="cs-search">
            <Search size={15} color="var(--muted-2)" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un pays ou une devise…"
            />
          </div>
          <div className="cs-list">
            {featList.length > 0 && !q && <div className="cs-label">Destinations populaires</div>}
            {featList.map((c) => <Row key={`f-${c.country_code}`} c={c} />)}
            {restList.length > 0 && <div className="cs-label">{q ? "Résultats" : "Tous les pays"}</div>}
            {restList.map((c) => <Row key={c.country_code} c={c} />)}
            {restAll.length > limit && (
              <button type="button" className="cs-more" onClick={() => setLimit(limit + CHUNK)}>
                Afficher {Math.min(CHUNK, restAll.length - limit)} autres ({restAll.length - limit} restants)
              </button>
            )}
            {featList.length === 0 && restList.length === 0 && (
              <div className="cs-label" style={{ padding: "18px 14px" }}>Aucun pays trouvé pour « {q} »</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
