import { useEffect, useRef, useState } from "react";
import type { Stretch } from "../../api/types";
import { cx } from "../../components/ui";

// The day runs 8 am to 9 pm in 20-minute interview slots, three an hour: 39 cells.
export const FIRST_MIN = 8 * 60;
export const LAST_MIN = 21 * 60;
export const STEP = 20;
const PER_HOUR = 60 / STEP;
export const CELLS = (LAST_MIN - FIRST_MIN) / STEP;
const DAY_MS = 86_400_000;

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function cellStart(day: Date, i: number) {
  return new Date(day.getTime() + (FIRST_MIN + i * STEP) * 60_000);
}

export function cellLabel(i: number) {
  const m = FIRST_MIN + i * STEP;
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

export function timeText(d: Date | string) {
  return new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function dayText(d: Date | string, long = false) {
  return new Date(d).toLocaleDateString("en-IN", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
}

/** Which slots of the day are fully inside one of the stretches. */
export function freeCells(stretches: Stretch[], day: Date): boolean[] {
  const ranges = stretches.map((s) => [new Date(s.start).getTime(), new Date(s.end).getTime()]);
  return Array.from({ length: CELLS }, (_, i) => {
    const a = cellStart(day, i).getTime();
    const b = a + STEP * 60_000;
    return ranges.some(([s, e]) => s <= a && e >= b);
  });
}

/** For each slot, the label of an interview that overlaps it, if any. */
export function busyCells(busy: (Stretch & { label: string })[], day: Date): (string | null)[] {
  return Array.from({ length: CELLS }, (_, i) => {
    const a = cellStart(day, i).getTime();
    const b = a + STEP * 60_000;
    return busy.find((s) => new Date(s.start).getTime() < b && new Date(s.end).getTime() > a)?.label ?? null;
  });
}

/** Marked slots back to stretches of time, joining the neighbours. */
export function toStretches(bits: boolean[], day: Date): Stretch[] {
  const out: Stretch[] = [];
  let from = -1;
  bits.concat(false).forEach((on, i) => {
    if (on && from < 0) from = i;
    if (!on && from >= 0) {
      out.push({ start: cellStart(day, from).toISOString(), end: cellStart(day, i).toISOString() });
      from = -1;
    }
  });
  return out;
}

export function dayWindow(day: Date, days = 1) {
  return { start: day.toISOString(), end: new Date(day.getTime() + days * DAY_MS).toISOString() };
}

export interface GridRow {
  key: string;
  label: string;
  sub?: string | null;
  free: boolean[];
  busy?: (string | null)[];
  editable?: boolean;
  tone?: "person" | "applicant" | "match";
  onChange?: (bits: boolean[]) => void;
}

/** Rows of 20-minute cells. Editable rows are painted by pressing and dragging across them. */
export function TimeGrid({ rows, pick, onPick, pickLength = 1 }: {
  rows: GridRow[]; pick?: number | null; onPick?: (i: number) => void; pickLength?: number;
}) {
  const [draft, setDraft] = useState<{ key: string; bits: boolean[]; value: boolean } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    const up = () => {
      const d = draftRef.current;
      if (!d) return;
      rows.find((r) => r.key === d.key)?.onChange?.(d.bits);
      setDraft(null);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [rows]);

  const paint = (row: GridRow, i: number, start: boolean) => {
    if (!row.editable) return;
    const base = draft?.key === row.key ? draft : start ? { key: row.key, bits: [...row.free], value: !row.free[i] } : null;
    if (!base) return;
    const bits = [...base.bits];
    bits[i] = base.value;
    setDraft({ ...base, bits });
  };
  const inPick = (i: number) => pick != null && i >= pick && i < pick + pickLength;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[60rem] gap-y-1.5 select-none" style={{ gridTemplateColumns: `10rem repeat(${CELLS}, minmax(1.2rem, 1fr))` }}>
        <div />
        {Array.from({ length: CELLS }, (_, i) => (
          <div key={i} className="relative h-5 text-[10px] text-slate-400">
            {i % PER_HOUR === 0 && <span className="absolute -left-2 whitespace-nowrap">{cellLabel(i)}</span>}
          </div>
        ))}
        {rows.map((row) => {
          const bits = draft?.key === row.key ? draft.bits : row.free;
          return [
            <div key={`${row.key}-label`} className="flex min-w-0 flex-col justify-center pr-3">
              <span className={cx("truncate text-sm font-medium", row.tone === "match" ? "text-brand-700" : "text-slate-800")}>{row.label}</span>
              {row.sub && <span className="truncate text-[11px] text-slate-500">{row.sub}</span>}
            </div>,
            ...bits.map((on, i) => {
              const busy = row.busy?.[i];
              return (
                <button key={`${row.key}-${i}`} type="button" title={busy ?? `${cellLabel(i)}${on ? " · free" : ""}`}
                        aria-label={`${row.label} ${cellLabel(i)} ${busy ? "busy" : on ? "free" : "not marked"}`}
                        onPointerDown={(e) => {
                          if (!row.editable) return onPick?.(i);
                          e.preventDefault();
                          // Touch screens hold the pointer on the first cell; let go so dragging reaches the others.
                          (e.target as Element).releasePointerCapture?.(e.pointerId);
                          paint(row, i, true);
                        }}
                        onPointerEnter={() => draft && paint(row, i, false)}
                        className={cx("h-9 border-r border-white transition-colors", i % PER_HOUR === PER_HOUR - 1 && "border-r-2",
                          row.editable ? "cursor-crosshair touch-none" : onPick ? "cursor-pointer" : "cursor-default",
                          busy ? "bg-[repeating-linear-gradient(135deg,#fecdd3_0_4px,#fda4af_4px_8px)]"
                            : on ? (row.tone === "match" ? "bg-brand-500 hover:bg-brand-600" : row.tone === "applicant" ? "bg-amber-400" : "bg-emerald-400")
                            : "bg-slate-100 hover:bg-slate-200",
                          i === 0 && "rounded-l-md", i === CELLS - 1 && "rounded-r-md",
                          inPick(i) && "outline-2 -outline-offset-2 outline-slate-900")} />
              );
            }),
          ];
        })}
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-amber-400" />Applicant free</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-400" />Interviewer free</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-brand-500" />Everyone free</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-[repeating-linear-gradient(135deg,#fecdd3_0_3px,#fda4af_3px_6px)]" />Another interview</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-slate-100 ring-1 ring-slate-200" />Not marked</span>
    </div>
  );
}
