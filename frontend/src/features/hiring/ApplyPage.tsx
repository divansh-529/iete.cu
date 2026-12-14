import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { HiringQuestion, PublicDrive } from "../../api/types";
import { BrandLogo } from "../../components/Brand";
import { cx } from "../../components/ui";

const YEARS = ["1st", "2nd", "3rd", "4th", "5th"];
const STEPS = [
  ["Apply", "Fill in this form. It takes about five minutes."],
  ["Shortlist", "The team reads every application, one by one."],
  ["Interview", "Shortlisted students get a call or a WhatsApp message with a time."],
  ["Welcome", "Selected students join the team and get their portal account."],
];

interface Draft {
  full_name: string; uid: string; email: string; phone: string; course: string; year: string; block: string;
  positions: string[]; answers: Record<string, string | string[]>;
}
const EMPTY: Draft = { full_name: "", uid: "", email: "", phone: "", course: "", year: "", block: "", positions: [], answers: {} };

/** The public hiring form: anyone with the link can apply, no account needed. */
export function ApplyPage() {
  const slug = useParams().slug ?? "";
  const drive = useQuery({ queryKey: ["public-hiring", slug], queryFn: () => api<PublicDrive>(`/public/hiring/${slug}`), retry: false });
  useEffect(() => {
    if (drive.data) document.title = `${drive.data.title} · IETE Student Forum`;
  }, [drive.data]);

  return (
    <div className="lp-page min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link to="/" aria-label="IETE Student Forum home"><BrandLogo className="w-36 sm:w-44" /></Link>
        <Link to="/" className="lp-link text-sm font-medium">← Back to the site</Link>
      </header>
      {drive.isLoading ? <p className="py-32 text-center text-sm opacity-60">Loading the form…</p>
        : drive.error || !drive.data ? (
          <Message title="This form doesn't exist" text="The link may be wrong, or the form was taken down. Ask whoever shared it with you." />
        ) : !drive.data.open ? (
          <Message title="Applications are closed" text={`${drive.data.title} is no longer taking applications. Follow us on Instagram (@iete.cu) to hear about the next one.`} />
        ) : <Form drive={drive.data} />}
    </div>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center">
      <svg viewBox="0 0 100 90" className="lp-float mx-auto w-20" aria-hidden="true"><path d="M50 4 96 86H4Z" fill="none" stroke="var(--lp-blue)" strokeWidth="5" strokeLinejoin="round" /></svg>
      <h1 className="lp-display mt-6 text-4xl">{title}</h1>
      <p className="mt-4 opacity-70">{text}</p>
      <Link to="/" className="lp-btn mt-8 inline-flex">Visit our site</Link>
    </main>
  );
}

function Form({ drive }: { drive: PublicDrive }) {
  const key = `apply-draft-${drive.slug}`;
  const [draft, setDraft] = useState<Draft>(() => {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? "{}") }; } catch { return EMPTY; }
  });
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  useEffect(() => { localStorage.setItem(key, JSON.stringify(draft)); }, [key, draft]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const answer = (id: string, v: string | string[]) => setDraft((d) => ({ ...d, answers: { ...d.answers, [id]: v } }));
  const progress = useMemo(() => {
    const fixed = [draft.full_name, draft.uid, draft.email, draft.phone, draft.course, draft.year, draft.block].map((v) => !!v.trim());
    const pos = drive.positions.length ? [draft.positions.length > 0] : [];
    const qs = drive.questions.filter((q) => q.required).map((q) => {
      const v = draft.answers[q.id];
      return Array.isArray(v) ? v.length > 0 : !!v?.trim();
    });
    const all = [...fixed, ...pos, ...qs];
    return all.filter(Boolean).length / all.length;
  }, [draft, drive]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ reference: string }>(`/public/hiring/${drive.slug}/apply`, { method: "POST", body: { ...draft, website: website || null } });
      localStorage.removeItem(key);
      setReference(r.reference);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (reference) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20 text-center">
        <div className="lp-burst relative mx-auto size-28" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <span key={i} style={{ ["--i" as string]: i }} />)}
          <svg viewBox="0 0 100 90" className="relative w-28"><path d="M50 4 96 86H4Z" fill="var(--lp-blue)" /><path d="M33 56l12 12 22-26" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <h1 className="lp-display mt-8 text-5xl">You're in, {draft.full_name.split(" ")[0]}.</h1>
        <p className="mt-4 text-lg opacity-75">We've got your application. The team reads every one, and shortlisted students hear from us on {draft.phone || "their phone"}.</p>
        <p className="mt-6 inline-block rounded-full border-2 border-current px-5 py-2 font-mono text-sm">Reference {reference}</p>
        <div className="mt-10"><Link to="/" className="lp-btn">Back to the site</Link></div>
      </main>
    );
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-5 pt-4 pb-24 lg:grid-cols-[1fr_1.15fr]">
      <aside className="lg:sticky lg:top-8 lg:self-start">
        <p className="lp-kicker">We're hiring</p>
        <h1 className="lp-display mt-3 text-5xl leading-[0.95] sm:text-6xl">{drive.title}</h1>
        {drive.intro && <p className="mt-5 whitespace-pre-line text-[17px] leading-relaxed opacity-80">{drive.intro}</p>}
        {drive.closes_at && (
          <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--lp-yellow)] px-4 py-1.5 text-sm font-semibold text-[var(--lp-ink)]">
            Closes {new Date(drive.closes_at).toLocaleString("en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}
          </p>
        )}
        <ol className="mt-10 space-y-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="lp-rise flex gap-4" style={{ animationDelay: `${200 + i * 120}ms` }}>
              <span className="lp-display flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-current text-lg">{i + 1}</span>
              <span><span className="font-semibold">{title}</span><span className="block text-sm opacity-70">{text}</span></span>
            </li>
          ))}
        </ol>
      </aside>

      <form onSubmit={submit} className="lp-sheet relative space-y-8 rounded-[1.75rem] p-6 sm:p-9">
        <div className="sticky top-0 z-10 -mx-6 -mt-6 rounded-t-[1.75rem] bg-[var(--lp-paper-2)] px-6 pt-5 pb-3 sm:-mx-9 sm:-mt-9 sm:px-9">
          <div className="flex justify-between text-xs font-medium opacity-70"><span>Your application</span><span>{Math.round(progress * 100)}% done</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10">
            <div className="h-full rounded-full bg-[var(--lp-blue)] transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>

        <Section number="01" title="About you">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text label="Full name" value={draft.full_name} onChange={(v) => set("full_name", v)} autoComplete="name" minLength={2} maxLength={120} className="sm:col-span-2" />
            <Text label="University UID" value={draft.uid} onChange={(v) => set("uid", v.toUpperCase())} placeholder="23BCS10234" minLength={5} maxLength={20} />
            <Text label="Mobile number" type="tel" value={draft.phone} onChange={(v) => set("phone", v)} placeholder="98765 43210" autoComplete="tel" minLength={10} maxLength={16} />
            <Text label="Email" type="email" value={draft.email} onChange={(v) => set("email", v)} autoComplete="email" className="sm:col-span-2" />
            <Text label="Course / branch" value={draft.course} onChange={(v) => set("course", v)} placeholder="BE CSE" maxLength={120} />
            <Text label="Current academic block" value={draft.block} onChange={(v) => set("block", v.toUpperCase())} placeholder="C2" maxLength={20} />
            <div role="group" aria-label="Year of study" className="sm:col-span-2">
              <span className="lp-label">Year of study</span>
              <span className="grid grid-cols-5 gap-1.5">
                {YEARS.map((y) => (
                  <button key={y} type="button" onClick={() => set("year", y)} aria-pressed={draft.year === y}
                          className={cx("lp-chip px-0 py-[0.7rem]", draft.year === y && "lp-chip-on")}>{y}</button>
                ))}
              </span>
            </div>
          </div>
        </Section>

        {drive.positions.length > 0 && (
          <Section number="02" title="Where do you fit?" hint="Pick every team you'd like to be considered for.">
            <div className="flex flex-wrap gap-2">
              {drive.positions.map((p) => {
                const on = draft.positions.includes(p);
                return (
                  <button key={p} type="button" aria-pressed={on}
                          onClick={() => set("positions", on ? draft.positions.filter((x) => x !== p) : [...draft.positions, p])}
                          className={cx("lp-chip", on && "lp-chip-on")}>{on ? "✓ " : "+ "}{p}</button>
                );
              })}
            </div>
          </Section>
        )}

        {drive.questions.length > 0 && (
          <Section number={drive.positions.length ? "03" : "02"} title="A few questions">
            <div className="space-y-6">
              {drive.questions.map((q) => <Question key={q.id} q={q} value={draft.answers[q.id]} onChange={(v) => answer(q.id, v)} />)}
            </div>
          </Section>
        )}

        {/* Hidden from people; bots fill it in and their application is dropped. */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)}
               className="absolute -left-[9999px] size-px opacity-0" aria-hidden="true" />

        {error && <p role="alert" className="rounded-xl border-2 border-red-600 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs opacity-60">Only the forum's core team sees your details.</p>
          <button type="submit" disabled={busy || !draft.year} className="lp-btn disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Sending…" : "Send my application →"}
          </button>
        </div>
      </form>
    </main>
  );
}

function Section({ number, title, hint, children }: { number: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-5 flex items-baseline gap-3">
        <span className="font-mono text-xs opacity-50">{number}</span>
        <span className="lp-display text-2xl">{title}</span>
      </legend>
      {hint && <p className="-mt-3 mb-4 text-sm opacity-70">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Text({ label, value, onChange, className, required = true, ...rest }: {
  label: string; value: string; onChange: (v: string) => void; className?: string; required?: boolean;
  type?: string; placeholder?: string; autoComplete?: string; minLength?: number; maxLength?: number;
}) {
  return (
    <label className={cx("block", className)}>
      <span className="lp-label">{label}{!required && <span className="opacity-50"> (optional)</span>}</span>
      <input {...rest} required={required} value={value} onChange={(e) => onChange(e.target.value)} className="lp-input" />
    </label>
  );
}

function Question({ q, value, onChange }: { q: HiringQuestion; value: string | string[] | undefined; onChange: (v: string | string[]) => void }) {
  const label = <>{q.label}{!q.required && <span className="opacity-50"> (optional)</span>}</>;
  const help = q.help && <span className="mb-2 block text-xs opacity-60">{q.help}</span>;
  if (q.kind === "choice" || q.kind === "multi") {
    const chosen = Array.isArray(value) ? value : value ? [value] : [];
    return (
      <div role="group" aria-label={q.label}>
        <span className="lp-label">{label}</span>{help}
        <div className="flex flex-wrap gap-2">
          {q.options.map((o) => {
            const on = chosen.includes(o);
            return (
              <button key={o} type="button" aria-pressed={on} className={cx("lp-chip", on && "lp-chip-on")}
                      onClick={() => q.kind === "choice" ? onChange(on ? "" : o) : onChange(on ? chosen.filter((x) => x !== o) : [...chosen, o])}>
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <label className="block">
      <span className="lp-label">{label}</span>{help}
      {q.kind === "long"
        ? <textarea rows={4} required={q.required} maxLength={3000} value={text} onChange={(e) => onChange(e.target.value)} className="lp-input resize-y" />
        : <input type="text" inputMode={q.kind === "link" ? "url" : undefined} required={q.required} maxLength={300} value={text}
                 placeholder={q.kind === "link" ? "https://" : undefined} onChange={(e) => onChange(e.target.value)} className="lp-input" />}
    </label>
  );
}
