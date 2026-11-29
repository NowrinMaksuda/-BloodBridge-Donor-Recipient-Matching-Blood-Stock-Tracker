// Small shared pieces: formatting, badges, tiles, hooks for loading / filtering / sorting.
import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";
import { Link } from "./router.jsx";

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export const fmtD = (v) => (v ? String(v).slice(0, 10) : "");
export const fmtDt = (v) => (v ? String(v).slice(0, 16).replace("T", " ") : "");

export function Badge({ v }) {
  return <span className={"badge " + v}>{String(v).replace(/_/g, " ")}</span>;
}

export function Drop({ className }) {
  return (
    <svg viewBox="0 0 24 28" aria-hidden="true" className={className}>
      <path d="M12 1C12 1 2 12.5 2 18a10 10 0 0 0 20 0C22 12.5 12 1 12 1z" />
    </svg>
  );
}

export function StockBar({ avail, minimum }) {
  const pct = minimum ? (avail / (minimum * 2)) * 100 : 100;
  return <div className="bar"><i style={{ width: Math.min(pct, 100) + "%" }} /></div>;
}

// One simple stock status per blood group; detailed IDs stay internal.
export function StockTile({ s }) {
  const state = s.available_units === 0 ? "empty" : s.available_units < s.min_stock_level ? "low" : "normal";
  const label = state === "empty" ? "Out of stock" : state === "low" ? "Low stock" : "Normal";
  return (
    <div className={"tile " + state}>
      <div className="g">{s.group_name}</div>
      <div className="n">{s.available_units}</div>
      <small className="stock-state">{label}</small>
      <StockBar avail={s.available_units} minimum={s.min_stock_level} />
      <small>min {s.min_stock_level}{s.expiring_in_7_days ? ` · ${s.expiring_in_7_days} expiring soon` : ""}</small>
    </div>
  );
}

export function Head({ title, sub, children }) {
  return (
    <div className="row">
      <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export const Empty = ({ cols, children }) => <tr><td colSpan={cols} className="muted">{children}</td></tr>;

// ---- loading data -------------------------------------------------------
export function useQuery(path, params) {
  const key = JSON.stringify(params || {});
  const [state, setState] = useState({ data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    api.get(path, params)
      .then((data) => alive && setState({ data, error: null }))
      .catch((e) => alive && setState({ data: null, error: e.message }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

// <Async q={query}>{(data) => ...}</Async>
export function Async({ q, children }) {
  if (q.error) return <div className="flash error">{q.error}</div>;
  if (!q.data) return <p className="muted">Loading...</p>;
  return children(q.data);
}

// ---- sorting (click a column heading) ----------------------------------------
export function useSort(key, dir = "asc") {
  const [sort, setSort] = useState({ key, dir });
  const onSort = (k) => setSort((s) => ({ key: k, dir: s.key === k && s.dir === "asc" ? "desc" : "asc" }));
  return [sort, onSort];
}

export function Th({ label, k, sort, onSort }) {
  return (
    <th>
      <a role="button" onClick={() => onSort(k)}>{label}{sort.key === k ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</a>
    </th>
  );
}

// ---- filter bar ---------------------------------------------------------
export function useFilters(initial) {
  const [form, setForm] = useState(initial);
  const [applied, setApplied] = useState(initial);
  return {
    form, applied,
    set: (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value })),
    apply: (e) => { if (e) e.preventDefault(); setApplied(form); },
    reset: () => { setForm(initial); setApplied(initial); },
  };
}

export function FilterBar({ f, children }) {
  return (
    <form className="filters" onSubmit={f.apply}>
      {children}
      <button>Filter</button>
      <button type="button" className="ghost" onClick={f.reset}>Reset</button>
    </form>
  );
}

export function Txt({ label, f, k, type = "text" }) {
  return <label>{label}<input type={type} value={f.form[k]} onChange={f.set(k)} /></label>;
}

export function Pick({ label, f, k, options, all = "all" }) {
  return (
    <label>{label}
      <select value={f.form[k]} onChange={f.set(k)}>
        <option value="">{all}</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

// ---- button that calls the API, shows the message and refreshes the page ----------
export function Act({ run, done, confirm, className = "small ghost", children }) {
  const { act } = useApp();
  const onClick = async () => {
    if (confirm && !window.confirm(confirm)) return;
    const ok = await act(run);
    if (ok && done) done();
  };
  return <button className={className} onClick={onClick}>{children}</button>;
}

export function LinkBtn({ to, className = "btn small ghost", children }) {
  return <Link to={to} className={className}>{children}</Link>;
}
