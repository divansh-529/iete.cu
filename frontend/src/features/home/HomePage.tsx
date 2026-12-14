import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../../api/client";
import type { PublicDriveCard } from "../../api/types";
import { BrandLogo } from "../../components/Brand";
import { cx } from "../../components/ui";

/** The public front page. Everything here is plain content: edit the lists below to update it. */
const CONTACT = {
  email: "iete.cu@cumail.in",
  phone: "+91 98120 69412",
  phoneHref: "tel:+919812069412",
  instagram: "https://www.instagram.com/iete.cu/",
  instagramHandle: "@iete.cu",
  linkedin: "https://lnkd.in/p/gUGRv8wu",
};

const JOIN_URL = "https://www.cuchd.in/iete/";

const NAV = [["about", "About"], ["why", "Why join"], ["events", "Events"], ["faculty", "Faculty"], ["contact", "Contact"]] as const;

const STATS = [
  { value: "1953", label: "the year IETE was founded" },
  { value: "60+", label: "IETE centres across India" },
  { value: "1.25L+", label: "IETE members nationwide" },
  { value: "04", label: "milestones since our launch" },
];

const ABOUT = "We're the IETE Student Forum at Chandigarh University. Students who build, organise and lead, backed by "
  + "the Institution of Electronics and Telecommunication Engineers, one of India's leading professional societies since 1953. "
  + "The Department of CSE started us on 20 April 2026. Since then we've run a recruitment drive, an AI innovation challenge "
  + "and helped host a hackathon with students from across India.";

const BENEFITS = [
  { title: "Real-world skills", text: "Run events, solve real problems and work to real deadlines." },
  { title: "A team worth having", text: "People who care about the same things you do, across every year and branch." },
  { title: "Lead something", text: "Go from helping out to running the show, with faculty behind you." },
  { title: "A portfolio, not a line", text: "Leave with work you can point to and stories for your interviews." },
  { title: "Meet the experts", text: "Faculty, industry guests and students from other societies and colleges." },
  { title: "Get recognised", text: "Certificates and credit for the people who make things happen." },
];

const EVENTS = [
  { name: "The Inauguration", when: "20 Apr 2026", photo: "/events/inauguration.jpg",
    alt: "Faculty and a full auditorium of students at the IETE Student Forum inauguration",
    text: "The Department of CSE launched the forum with experts from CSIR-CSIO, Chandigarh, and a keynote by Dr. Ritesh Kumar of the IETE Executive Committee.",
    points: ["Guests from CSIR-CSIO", "Faculty and students felicitated"] },
  { name: "Aarohan'26", when: "14 Aug 2026", photo: "/events/aarohan.jpg",
    alt: "Students at Aarohan'26 in the C1 Seminar Hall",
    text: "Our recruitment event filled the C1 Seminar Hall with students ready to join, from design and content to technical and public relations.",
    points: ["8 teams to join", "Interviews on the day"] },
  { name: "BharatX: AI Innovation Arena", when: "16–17 Sep 2026", photo: "/events/bharatx.jpg",
    alt: "Faculty and a packed hall of students at BharatX: AI Innovation Arena",
    text: "Two days to build with AI, solve real problems and create a stronger Bharat. Teams of up to three competed for trophies.",
    points: ["Up to 65 teams", "E-certificates for everyone"] },
  { name: "CodeYudh 2026", when: "The Battle of Codes", photo: "/events/codeyudh.jpg",
    alt: "Winning teams, faculty and guests on stage with prize cheques at CodeYudh 2026",
    text: "We volunteered with Alexa Dev, GeeksforGeeks, CSI and IDC at this multi-college hackathon, won by teams from CU, IIIT Nagpur and REC Banda.",
    points: ["₹1,03,000 in prizes", "Run with partner societies"] },
];

const TEAMS = ["Graphic Design", "Content Writing", "Social Media", "Videography", "Photography", "Technical", "Anchoring & Hosting", "Public Relations"];

/** To add a photo: save a square picture in public/faculty/ and set `photo`. Without one, initials show. */
const FACULTY: { name: string; role: string; url: string; photo?: string }[] = [
  { name: "Dr. Navpreet Kaur Walia", role: "Assistant Director, CSE", url: "https://www.linkedin.com/in/dr-navpreet-kaur-walia-36683922b/", photo: "/faculty/navpreet-kaur-walia.jpg" },
  { name: "Dr. Jasneet Kaur", role: "Head of Department, CSE", url: "https://www.linkedin.com/in/dr-jasneet-kaur-12ba56223/", photo: "/faculty/jasneet-kaur.jpg" },
  { name: "Dr. Parveen Kumar Bajaj", role: "Faculty Advisor, IETE Student Forum", url: "https://www.linkedin.com/in/dr-parveen-bajaj-276b2638/", photo: "/faculty/parveen-kumar-bajaj.jpg" },
  { name: "Shanu Khare", role: "Administrative Officer, CSE", url: "https://www.linkedin.com/in/shanu-khare-04b9191ba/", photo: "/faculty/shanu-khare.jpg" },
  { name: "Anamika L.", role: "Events Team, CSE", url: "https://www.linkedin.com/in/anamika-l-79139b1b8/", photo: "/faculty/anamika-l.jpg" },
  { name: "Sharandeep Kaur", role: "Events Team, CSE", url: "https://www.linkedin.com/in/sharandeep-kaur-b11005341/", photo: "/faculty/sharandeep-kaur.jpg" },
  { name: "Azhar Ashraf Gadoo", role: "Technical Coordinator, CSE", url: "https://www.linkedin.com/in/azhar-ashraf-gadoo-15b41922b/", photo: "/faculty/azhar-ashraf-gadoo.jpg" },
  { name: "Vishal Sharma", role: "Events Team, CSE", url: "https://www.linkedin.com/in/vishal-sharma-51b0a0148/", photo: "/faculty/vishal-sharma.jpg" },
];

// Where the pinned photos land in the hero, as % of the photo area, with a tilt.
const PINS = [
  { photo: "/events/aarohan.jpg", caption: "Aarohan'26", x: 4, y: 6, r: -7, w: 58 },
  { photo: "/events/bharatx.jpg", caption: "BharatX", x: 40, y: 0, r: 5, w: 54 },
  { photo: "/events/inauguration.jpg", caption: "day one", x: 12, y: 46, r: 3, w: 56 },
  { photo: "/events/codeyudh.jpg", caption: "CodeYudh", x: 46, y: 44, r: -4, w: 50 },
];

function initials(name: string) {
  return name.replace(/^Dr\.\s*/, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
}

function still() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Runs once when the element first scrolls into view. */
function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true);
        observer.disconnect();
      }
    }, { threshold });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** How far the page has scrolled through an element: 0 as its top reaches the bottom of the screen, 1 as its bottom leaves the top. */
function useScrollProgress<T extends HTMLElement>(onProgress: (p: number, el: T) => void) {
  const ref = useRef<T>(null);
  const callback = useRef(onProgress);
  callback.current = onProgress;
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      const total = box.height + window.innerHeight;
      callback.current(Math.min(1, Math.max(0, (window.innerHeight - box.top) / total)), el);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return ref;
}

function Reveal({ children, className, delay = 0, as: Tag = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "li" }) {
  const [ref, seen] = useInView<HTMLDivElement & HTMLLIElement>(0.15);
  return <Tag ref={ref} style={{ transitionDelay: `${delay}ms` }} className={cx("lp-reveal", seen && "lp-seen", className)}>{children}</Tag>;
}

/** The blue curtain with the IETE triangle, once per visit. */
function Curtain({ show }: { show: boolean }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!show) return;
    sessionStorage.setItem("lp-intro", "1");
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / 1000);
      setCount(Math.round(100 * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [show]);
  if (!show) return null;
  return (
    <div className="lp-curtain" aria-hidden="true">
      <svg viewBox="0 0 100 90" className="w-16 sm:w-24"><path d="M50 4 96 86H4Z" fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" /><circle cx="50" cy="60" r="13" fill="currentColor" /></svg>
      <span className="lp-display text-[18vw] leading-none tabular-nums sm:text-[12vw]">{count}</span>
    </div>
  );
}

/** A dot that trails the mouse and grows over anything clickable. Only with a mouse. */
function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || still()) return;
    setOn(true);
    const target = { x: -100, y: -100 };
    const at = { x: -100, y: -100 };
    let frame = 0;
    const move = (e: globalThis.PointerEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      dot.current?.classList.toggle("lp-cursor-big", !!(e.target as Element).closest?.("a, button, .lp-photo"));
    };
    const tick = () => {
      at.x += (target.x - at.x) * 0.2;
      at.y += (target.y - at.y) * 0.2;
      if (dot.current) dot.current.style.transform = `translate(${at.x}px, ${at.y}px)`;
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", move, { passive: true });
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
    };
  }, []);
  return on ? <div ref={dot} className="lp-cursor" aria-hidden="true" /> : null;
}

function Header({ hiring }: { hiring?: PublicDriveCard }) {
  const [hidden, setHidden] = useState(false);
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setSolid(y > 30);
      setHidden(y > 300 && y > last);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={cx("lp-header fixed inset-x-0 top-0 z-50", hidden && !open && "lp-header-hidden",
                          (solid || open) && "bg-[var(--lp-paper)]/90 shadow-[0_1px_0_rgb(0_0_0/0.08)] backdrop-blur-md")}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5">
        <a href="#top" aria-label="IETE Student Forum, back to top"><BrandLogo className="w-32 sm:w-40" /></a>
        <nav className="hidden items-center gap-7 text-sm font-medium lg:flex" aria-label="Main">
          {NAV.map(([id, label]) => <a key={id} href={`#${id}`} className="lp-link">{label}</a>)}
          {hiring && <Link to={`/apply/${hiring.slug}`} className="lp-link text-[var(--lp-blue)]">We're hiring ●</Link>}
          <Link to="/login" className="lp-btn px-5 py-2 text-sm">Team portal</Link>
        </nav>
        <button className="rounded-full border-2 border-current p-2 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={open}>
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d={open ? "M6 6l12 12M18 6 6 18" : "M4 8h16M4 16h16"} />
          </svg>
        </button>
      </div>
      {open && (
        <nav className="border-t border-black/10 px-5 pt-2 pb-6 lg:hidden" aria-label="Mobile">
          {NAV.map(([id, label], i) => (
            <a key={id} href={`#${id}`} onClick={() => setOpen(false)} style={{ animationDelay: `${i * 50}ms` }}
               className="lp-rise lp-display block py-2 text-3xl">{label}</a>
          ))}
          {hiring && <Link to={`/apply/${hiring.slug}`} className="lp-display block py-2 text-3xl text-[var(--lp-blue)]">We're hiring →</Link>}
          <Link to="/login" className="lp-btn mt-4">Team portal</Link>
        </nav>
      )}
    </header>
  );
}

/** Event photos pinned to the hero. Grab one and move it. */
function Pinboard({ delay }: { delay: number }) {
  const [top, setTop] = useState(PINS.length);
  const [order, setOrder] = useState(() => PINS.map((_, i) => i));
  const drag = useRef<{ i: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const [offsets, setOffsets] = useState(() => PINS.map(() => ({ x: 0, y: 0 })));

  const down = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { i, x: e.clientX, y: e.clientY, ox: offsets[i].x, oy: offsets[i].y };
    setOrder((o) => o.map((z, j) => (j === i ? top + 1 : z)));
    setTop((t) => t + 1);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setOffsets((all) => all.map((o, j) => (j === d.i ? { x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y } : o)));
  };
  return (
    <div className="relative aspect-[1/1.02] w-full" onPointerMove={move} onPointerUp={() => { drag.current = null; }}>
      {PINS.map((p, i) => (
        <div key={p.photo} onPointerDown={down(i)} className="lp-photo"
             style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, zIndex: order[i], rotate: `${p.r}deg`,
                      translate: `${offsets[i].x}px ${offsets[i].y}px`, animationDelay: `${delay + 200 + i * 140}ms` } as CSSProperties}>
          <img src={p.photo} alt="" draggable={false} className="aspect-[4/3] w-full object-cover" />
          <span className="lp-serif absolute bottom-1.5 left-3 text-xl">{p.caption}</span>
        </div>
      ))}
      <span className="lp-serif absolute -bottom-2 right-2 rotate-[-4deg] text-xl opacity-70" aria-hidden="true">go on, drag them around ↖</span>
    </div>
  );
}

/** A round sticker with text running around it. */
function Sticker({ text, to, className }: { text: string; to: string; className?: string }) {
  return (
    <Link to={to} className={cx("lp-sticker-wrap group block size-32 sm:size-36", className)} aria-label="We're hiring: apply now">
      <span className="relative flex size-full items-center justify-center rounded-full bg-[var(--lp-yellow)] shadow-[4px_4px_0_var(--lp-ink)] transition group-hover:scale-105">
        <svg viewBox="0 0 100 100" className="lp-sticker absolute inset-0 size-full" aria-hidden="true">
          <defs><path id="lp-circle" d="M50 50m-37 0a37 37 0 1 1 74 0a37 37 0 1 1-74 0" /></defs>
          <text fontFamily="JetBrains Mono, monospace" fontSize="8.5" fontWeight="600" fill="currentColor">
            <textPath href="#lp-circle" textLength="228" lengthAdjust="spacing">{text}</textPath>
          </text>
        </svg>
        <svg viewBox="0 0 24 24" className="size-8 transition group-hover:rotate-45" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
      </span>
    </Link>
  );
}

function Hero({ hiring, delay }: { hiring?: PublicDriveCard; delay: number }) {
  const d = (ms: number) => ({ animationDelay: `${delay + ms}ms` });
  return (
    <section id="top" className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-5 pt-28 pb-16 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <p className="lp-kicker lp-rise flex flex-wrap gap-x-3 opacity-70" style={d(0)}>
          <span>IETE Student Forum</span><span>/</span><span>Chandigarh University</span><span>/</span><span>Est. 2026</span>
        </p>
        <h1 className="lp-display mt-6 text-[clamp(4.2rem,13vw,10rem)] leading-[0.86]">
          <span className="lp-line"><span style={d(100)}>Rise.</span></span>
          <span className="lp-line"><span style={d(220)}>Learn.</span></span>
          <span className="relative block">
            <span className="lp-line"><span className="lp-serif pr-[0.12em] text-[var(--lp-blue)]" style={{ ...d(340), fontSize: "1.12em" }}>Lead.</span></span>
            <svg viewBox="0 0 300 30" preserveAspectRatio="none" className="absolute bottom-[-0.1em] left-0 h-[0.2em] w-[3.1em]" aria-hidden="true">
              <path className="lp-scribble" pathLength="1" style={d(900)} d="M4 20C60 6 140 4 296 14M30 26c70-8 150-10 240-6"
                    fill="none" stroke="var(--lp-yellow)" strokeWidth="7" strokeLinecap="round" />
            </svg>
          </span>
        </h1>
        <p className="lp-rise mt-8 max-w-lg text-lg leading-relaxed opacity-80" style={d(600)}>
          A student chapter of a national society, run by students who build, organise and lead.
          Come and make something with us.
        </p>
        <div className="lp-rise mt-9 flex flex-wrap items-center gap-3" style={d(750)}>
          {hiring
            ? <Link to={`/apply/${hiring.slug}`} className="lp-btn">Apply to the team →</Link>
            : <a href={JOIN_URL} target="_blank" rel="noopener noreferrer" className="lp-btn">Join IETE →</a>}
          <a href="#events" className="lp-btn lp-btn-ghost">See what we've done</a>
        </div>
        <p className="lp-rise lp-serif mt-10 text-2xl opacity-70" lang="sa" style={d(900)}>सह वीर्यं करवावहै</p>
      </div>
      <div className="relative">
        <Pinboard delay={delay} />
        {hiring && <Sticker to={`/apply/${hiring.slug}`} text="WE'RE HIRING ✦ APPLY NOW ✦ WE'RE HIRING ✦ " className="absolute -top-6 -left-4 z-[60] lg:-left-10" />}
      </div>
    </section>
  );
}

/** Team names running across a black band. It leans when the page scrolls fast. */
function Ticker() {
  const row = [...TEAMS, ...TEAMS];
  const band = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (still()) return;
    let last = window.scrollY;
    let skew = 0;
    let frame = 0;
    const tick = () => {
      const y = window.scrollY;
      skew += (Math.max(-12, Math.min(12, (y - last) * 0.4)) - skew) * 0.12;
      last = y;
      if (band.current) band.current.style.transform = `rotate(-2deg) skewX(${skew.toFixed(2)}deg)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div ref={band} className="relative z-10 -mx-4 my-6 rotate-[-2deg] overflow-hidden bg-[var(--lp-ink)] py-5 text-[var(--lp-paper-2)]" aria-label="Our teams">
      <div className="lp-ticker flex w-max items-center">
        {row.map((t, i) => (
          <span key={i} aria-hidden={i >= TEAMS.length} className={cx("lp-display flex items-center whitespace-nowrap px-5 text-4xl sm:text-6xl", i % 2 === 1 && "lp-outline")}>
            {t}<span className="ml-10 text-[var(--lp-yellow)] [-webkit-text-stroke:0]">▲</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** A paragraph that darkens word by word as it scrolls past. */
function ScrollText({ text }: { text: string }) {
  const words = text.split(" ");
  const ref = useScrollProgress<HTMLParagraphElement>((p, el) => {
    const lit = Math.round(Math.min(1, Math.max(0, (p - 0.15) / 0.45)) * words.length);
    el.querySelectorAll("span").forEach((w, i) => { (w as HTMLElement).style.opacity = i < lit || still() ? "1" : "0.16"; });
  });
  return (
    <p ref={ref} className="lp-display text-[clamp(1.8rem,4.2vw,3.6rem)] leading-[1.08] font-semibold">
      {words.map((w, i) => <span key={i} className="transition-opacity duration-300">{w} </span>)}
    </p>
  );
}

/** Each digit rolls up from zero like an odometer. */
function Rolling({ value }: { value: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.5);
  return (
    <span ref={ref} className="inline-flex" aria-label={value}>
      {value.split("").map((c, i) => /\d/.test(c) ? (
        <span key={i} className="lp-digit relative" aria-hidden="true">
          <span className="invisible">{c}</span>
          <span className="absolute inset-x-0 top-0 items-center" style={{ translate: `0 ${seen ? -(Number(c) + 10) : 0}em`, transitionDelay: `${i * 90}ms` }}>
            {Array.from({ length: 20 }, (_, n) => <span key={n} className="h-[1em]">{n % 10}</span>)}
          </span>
        </span>
      ) : <span key={i} aria-hidden="true">{c}</span>)}
    </span>
  );
}

function About() {
  return (
    <section id="about" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-28 sm:py-36">
      <p className="lp-kicker mb-8 opacity-60">(01) About us</p>
      <ScrollText text={ABOUT} />
      <dl className="mt-20 grid grid-cols-2 gap-[2px] border-2 border-[var(--lp-ink)] bg-[var(--lp-ink)] lg:grid-cols-4">
        {STATS.map((s, i) => (
          <Reveal key={s.label} delay={i * 100} className="flex flex-col bg-[var(--lp-paper)] p-6 sm:p-8">
            <dt className="order-2 mt-3 text-sm opacity-70">{s.label}</dt>
            <dd className="lp-display text-5xl sm:text-7xl"><Rolling value={s.value} /></dd>
          </Reveal>
        ))}
      </dl>
    </section>
  );
}

function WhyJoin() {
  const [ref, seen] = useInView<HTMLHeadingElement>(0.5);
  return (
    <section id="why" className="scroll-mt-24 bg-[var(--lp-paper-2)] px-5 py-28 sm:py-36">
      <div className="mx-auto max-w-7xl">
        <p className="lp-kicker mb-6 opacity-60">(02) Why join</p>
        <h2 ref={ref} className={cx("lp-display max-w-4xl text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.95]", seen && "lp-seen")}>
          More than a line <span className="lp-mark">on your resume.</span>
        </h2>
        <ol className="mt-16 border-t-2 border-[var(--lp-ink)]">
          {BENEFITS.map((b, i) => (
            <Reveal as="li" key={b.title} delay={i * 60}>
              <div className="lp-row grid items-baseline gap-2 border-b-2 border-[var(--lp-ink)] py-6 sm:grid-cols-[5rem_1fr_1.2fr_2rem] sm:gap-6">
                <span className="font-mono text-sm opacity-60">{String(i + 1).padStart(2, "0")}</span>
                <span className="lp-display text-3xl sm:text-4xl">{b.title}</span>
                <span className="text-base opacity-80">{b.text}</span>
                <span className="lp-arrow hidden text-3xl sm:block" aria-hidden="true">→</span>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

function EventCard({ e, i }: { e: (typeof EVENTS)[number]; i: number }) {
  const [ref, seen] = useInView<HTMLElement>(0.25);
  return (
    <article ref={ref} className={cx("group flex w-full shrink-0 flex-col md:w-[min(46rem,72vw)]", seen && "lp-seen")}>
      <div className="relative overflow-hidden border-2 border-[var(--lp-ink)] bg-[var(--lp-ink)]">
        <img src={e.photo} alt={e.alt} loading="lazy" className="lp-clip aspect-[16/10] w-full object-cover transition-transform duration-[1.2s] group-hover:scale-105" />
        <span className="absolute top-4 right-4 rotate-[8deg] rounded-full border-2 border-[var(--lp-red)] bg-[var(--lp-paper-2)]/95 px-4 py-1.5 font-mono text-xs font-semibold tracking-widest text-[var(--lp-red)] uppercase">
          {e.when}
        </span>
        <span className="lp-display absolute bottom-3 left-4 text-7xl text-white/90 mix-blend-difference">{String(i + 1).padStart(2, "0")}</span>
      </div>
      <h3 className="lp-display mt-5 text-3xl sm:text-4xl">{e.name}</h3>
      <p className="mt-3 max-w-xl text-base opacity-80">{e.text}</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {e.points.map((p) => <li key={p} className="rounded-full border-2 border-[var(--lp-ink)] px-3 py-1 text-xs font-semibold">{p}</li>)}
      </ul>
    </article>
  );
}

/** On wide screens the section pins and the events slide sideways as the page scrolls. */
function Events() {
  const track = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 768px)").matches && !still());
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const change = () => setWide(media.matches && !still());
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const section = useScrollProgress<HTMLElement>((_, el) => {
    if (!track.current) return;
    if (!wide) {
      track.current.style.transform = "";
      return;
    }
    const box = el.getBoundingClientRect();
    const room = el.offsetHeight - window.innerHeight;
    const p = Math.min(1, Math.max(0, -box.top / room));
    const distance = track.current.scrollWidth - window.innerWidth + 80;
    track.current.style.transform = `translateX(${-p * distance}px)`;
  });
  return (
    <section id="events" ref={section} className="relative scroll-mt-0" style={{ height: wide ? `${EVENTS.length * 85}vh` : undefined }}>
      <div className={cx(wide ? "sticky top-0 flex h-screen flex-col justify-center overflow-hidden" : "px-5 py-28")}>
        <div className={cx("mx-auto w-full max-w-7xl", wide && "px-5")}>
          <p className="lp-kicker opacity-60">(03) Events</p>
          <h2 className="lp-display mt-4 text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.95]">What we've <span className="lp-serif text-[var(--lp-blue)]">done</span> so far.</h2>
        </div>
        <div ref={track} className={cx("mt-10 flex gap-10 will-change-transform", wide ? "pl-[max(1.25rem,calc((100vw-80rem)/2+1.25rem))]" : "flex-col gap-16")}>
          {EVENTS.map((e, i) => <EventCard key={e.name} e={e} i={i} />)}
          {wide && <div className="w-8 shrink-0" />}
        </div>
      </div>
    </section>
  );
}

function Faculty() {
  return (
    <section id="faculty" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-28 sm:py-36">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="lp-kicker opacity-60">(04) Faculty</p>
          <h2 className="lp-display mt-4 text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.95]">The people <span className="lp-serif text-[var(--lp-blue)]">behind</span> us.</h2>
        </div>
        <p className="max-w-sm opacity-75">They guide the forum and make everything we do possible. Tap a card to find them on LinkedIn.</p>
      </div>
      <ul className="mt-14 grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">
        {FACULTY.map((f, i) => (
          <Reveal as="li" key={f.name} delay={(i % 4) * 90}>
            <a href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`${f.name}, ${f.role}, on LinkedIn`} className="lp-face group block">
              <span className="relative block aspect-[4/5] overflow-hidden border-2 border-[var(--lp-ink)] bg-[var(--lp-blue)]">
                {f.photo ? <img src={f.photo} alt="" loading="lazy" className="size-full object-cover" />
                  : <span className="lp-display flex size-full items-center justify-center text-5xl text-white">{initials(f.name)}</span>}
                <span className="absolute right-2 bottom-2 flex size-9 translate-y-3 items-center justify-center rounded-full bg-[var(--lp-yellow)] text-lg opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100" aria-hidden="true">↗</span>
              </span>
              <span className="lp-display mt-4 block text-xl leading-tight"><span className="lp-link">{f.name}</span></span>
              <span className="mt-1 block text-sm opacity-70">{f.role}</span>
            </a>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}

/** A button that leans towards the mouse. */
function Magnetic({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse" || still() || !ref.current) return;
    const box = ref.current.getBoundingClientRect();
    ref.current.style.translate = `${(e.clientX - box.left - box.width / 2) * 0.3}px ${(e.clientY - box.top - box.height / 2) * 0.4}px`;
  };
  return (
    <span ref={ref} onPointerMove={move} onPointerLeave={() => { if (ref.current) ref.current.style.translate = "0 0"; }}
          className="inline-block p-6 transition-[translate] duration-300 ease-out">{children}</span>
  );
}

function JoinUs({ hiring }: { hiring?: PublicDriveCard }) {
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  return (
    <section className="relative overflow-hidden bg-[var(--lp-blue)] px-5 py-28 text-[var(--lp-paper-2)] sm:py-36">
      <svg viewBox="0 0 100 90" className="lp-float absolute -right-16 -bottom-20 w-[28rem] opacity-15" aria-hidden="true">
        <path d="M50 4 96 86H4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <div ref={ref} className={cx("relative mx-auto max-w-7xl", seen && "lp-seen")}>
        <p className="lp-kicker opacity-70">{hiring ? "Applications are open" : "Join us"}</p>
        <h2 className="lp-display mt-5 text-[clamp(3rem,9vw,8rem)] leading-[0.9]">
          <span className="lp-line"><span style={{ animationPlayState: seen ? "running" : "paused" }}>Your seat</span></span>
          <span className="lp-line"><span className="lp-serif text-[var(--lp-yellow)]" style={{ animationPlayState: seen ? "running" : "paused", animationDelay: "120ms" }}>is waiting.</span></span>
        </h2>
        {hiring && hiring.positions.length > 0 && (
          <ul className="mt-8 flex max-w-3xl flex-wrap gap-2">
            {hiring.positions.map((p) => <li key={p} className="rounded-full border-2 border-white/40 px-3.5 py-1 text-sm font-medium">{p}</li>)}
          </ul>
        )}
        <div className="-ml-6 mt-6">
          <Magnetic>
            {hiring
              ? <Link to={`/apply/${hiring.slug}`} className="lp-btn border-[var(--lp-paper-2)] bg-[var(--lp-paper-2)] px-8 py-4 text-lg text-[var(--lp-ink)]">Apply for {hiring.title} →</Link>
              : <a href={CONTACT.instagram} target="_blank" rel="noopener noreferrer" className="lp-btn border-[var(--lp-paper-2)] bg-[var(--lp-paper-2)] px-8 py-4 text-lg text-[var(--lp-ink)]">Follow us for the next drive →</a>}
          </Magnetic>
        </div>
      </div>
    </section>
  );
}

function Contact() {
  const ways = [
    { label: "Phone", value: CONTACT.phone, href: CONTACT.phoneHref },
    { label: "Instagram", value: CONTACT.instagramHandle, href: CONTACT.instagram },
    { label: "LinkedIn", value: "IETE Student Forum, CU", href: CONTACT.linkedin },
  ];
  const word = useScrollProgress<HTMLDivElement>((p, el) => {
    if (!still()) el.style.translate = `0 ${Math.max(0, 1 - p * 1.6) * 40}%`;
  });
  return (
    <footer id="contact" className="scroll-mt-24 overflow-hidden bg-[var(--lp-ink)] px-5 pt-28 text-[var(--lp-paper-2)]">
      <div className="mx-auto max-w-7xl">
        <p className="lp-kicker opacity-60">(05) Say hello</p>
        <a href={`mailto:${CONTACT.email}`} className="lp-display lp-link mt-6 inline-block text-[clamp(2rem,7vw,6rem)] leading-none break-all">{CONTACT.email}</a>
        <p className="mt-6 max-w-xl opacity-70">Want to join, partner with us or ask a question? Write to us, and follow our Instagram to hear about the next recruitment drive.</p>
        <ul className="mt-14 grid gap-px border-y border-white/15 sm:grid-cols-3">
          {ways.map((w) => (
            <li key={w.label}>
              <a href={w.href} {...(w.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                 className="group flex items-center justify-between gap-4 py-6 transition-colors hover:text-[var(--lp-yellow)] sm:pr-10">
                <span><span className="lp-kicker block opacity-50">{w.label}</span><span className="mt-1 block text-lg font-semibold">{w.value}</span></span>
                <span className="text-2xl transition group-hover:translate-x-1 group-hover:-translate-y-1" aria-hidden="true">↗</span>
              </a>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-4 py-8 text-sm opacity-60">
          <p>© {new Date().getFullYear()} IETE Student Forum · Chandigarh University</p>
          <Link to="/login" className="lp-link">Team portal login →</Link>
        </div>
      </div>
      <div ref={word} className="lp-display -mb-[0.22em] text-center text-[27vw] leading-none text-[var(--lp-paper-2)] select-none" aria-hidden="true">
        IETE<span className="text-[var(--lp-yellow)]">.</span>
      </div>
    </footer>
  );
}

export function HomePage() {
  const hiring = useQuery({ queryKey: ["public-hiring"], queryFn: () => api<PublicDriveCard[]>("/public/hiring"), retry: false, staleTime: 300_000 });
  const open = hiring.data?.[0];
  // The blue curtain plays on the first visit in a session; the hero waits for it to lift.
  const [intro] = useState(() => !sessionStorage.getItem("lp-intro") && !still());
  useEffect(() => {
    document.documentElement.classList.add("lp-smooth");
    return () => document.documentElement.classList.remove("lp-smooth");
  }, []);
  return (
    <div className="lp-page overflow-x-clip">
      <Curtain show={intro} />
      <Cursor />
      <Header hiring={open} />
      <main>
        <Hero hiring={open} delay={intro ? 1300 : 0} />
        <Ticker />
        <About />
        <WhyJoin />
        <Events />
        <Faculty />
        <JoinUs hiring={open} />
      </main>
      <Contact />
    </div>
  );
}
