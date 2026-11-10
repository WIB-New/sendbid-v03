import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 10;

type Props = {
  page: number;          // page courante (1-based)
  total: number;         // nombre total d'éléments
  pageSize?: number;
  onPage: (p: number) => void;
};

export default function Pager({ page, total, pageSize = PAGE_SIZE, onPage }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const nums: number[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
  }
  const items: (number | string)[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) items.push(`…${i}`);
    items.push(n);
  });
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="pager">
      <span className="pager-info">{from}–{to} sur {total}</span>
      <button className="pg-btn" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Page précédente">
        <ChevronLeft size={15} />
      </button>
      {items.map((it) =>
        typeof it === "string" ? (
          <span key={it} className="pg-dots">…</span>
        ) : (
          <button key={it} className={`pg-btn ${it === page ? "active" : ""}`} onClick={() => onPage(it)}>{it}</button>
        )
      )}
      <button className="pg-btn" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Page suivante">
        <ChevronRight size={15} />
      </button>
    </div>
  );
}
