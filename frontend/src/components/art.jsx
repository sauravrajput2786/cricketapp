// Original drawings for this app. They are decoration, so screen readers skip them.
import { BRAND } from '../brand.js';

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 40 40" className="size-9 shrink-0" aria-hidden="true">
        <g transform="rotate(38 20 20)">
          <rect x="17.8" y="1" width="4.4" height="12" rx="2" fill="#94a3b8" />
          <path d="M14.5 13h11v20c0 4-2.2 6-5.5 6s-5.5-2-5.5-6z" fill="#fff" />
          <path d="M20 16v20" stroke="#cbd5e1" strokeWidth="1.5" />
        </g>
        <circle cx="31" cy="30" r="6" fill="var(--color-lime)" />
        <path d="M28 26c2 2.5 2 5.5 0 8M34 26c-2 2.5-2 5.5 0 8" stroke="#071126" fill="none" />
      </svg>
      <span className="text-2xl font-extrabold tracking-tight text-white italic">
        {BRAND.first}
        <span className="text-lime">{BRAND.second}</span>
      </span>
    </span>
  );
}

export function Batter({ className }) {
  const skin = '#a8683f';
  return (
    <svg viewBox="0 0 300 320" className={className} aria-hidden="true">
      {/* bat, held back over the shoulder */}
      <g transform="rotate(-76 226 112)">
        <path d="M211 -96q15-14 30 0V44q0 14-15 20-15-6-15-20z" fill="#e3b778" />
        <path d="M226-100V60" stroke="#c08f4d" strokeWidth="3" />
        <path d="M211-60h30v26h-30z" fill="#7fd11b" />
        <rect x="221" y="58" width="10" height="74" rx="5" fill="#1e293b" />
      </g>
      {/* body */}
      <path d="M36 320c-4-62 6-112 50-128l46-12 50 14c34 12 40 60 38 126z" fill="#0e7490" />
      <path d="M36 320c-4-62 6-112 50-128l14-4c-30 30-34 80-32 132z" fill="#0b5a70" />
      <path d="M106 184c10 22 44 22 56 2l12 4c-14 34-68 34-82 0z" fill="#facc15" />
      <path d="M96 262h98" stroke="#facc15" strokeWidth="10" />
      {/* neck and face */}
      <path d="M112 150h44v38c-10 14-34 14-44 0z" fill="#8f5532" />
      <path d="M100 92h74v44c0 24-16 38-36 38s-38-16-38-38z" fill={skin} />
      <path d="M112 142c8 22 46 24 58 0l2 6c-4 22-18 30-34 30s-26-14-26-36z" fill="#2b1a12" />
      <path d="M128 150q14 6 26 0" stroke="#e7b591" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M144 112l6 20-10 2" stroke="#7a4526" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M118 110h16M154 110h14" stroke="#2b1a12" strokeWidth="5" strokeLinecap="round" />
      <circle cx="128" cy="119" r="3.5" fill="#1c110b" />
      <circle cx="162" cy="119" r="3.5" fill="#1c110b" />
      {/* helmet */}
      <path d="M84 104c-6-52 22-80 58-80 34 0 54 26 52 68l-20 6h-66l-4 50c-14-8-18-24-20-44z" fill="#0b1836" />
      <path d="M104 96h86c14 0 20 6 22 12l-104 2z" fill="#14264f" />
      <path d="M96 60c8-18 24-28 44-28" stroke="#34508f" strokeWidth="6" fill="none" strokeLinecap="round" />
      <circle cx="152" cy="62" r="11" fill="#facc15" />
      <path d="M146 62h12M152 56v12" stroke="#0b1836" strokeWidth="3" />
      <g stroke="#cbd5e1" strokeWidth="3.5" fill="none" strokeLinecap="round">
        <path d="M106 134c26 10 62 8 88-4M108 150c24 12 58 10 80-4M194 108l-4 40M112 112l2 42" />
      </g>
      {/* arm: forearm, then the sleeve over it */}
      <path d="M194 246l14-98 30 4c6 40 4 78-10 104-10 14-30 8-34-10z" fill={skin} />
      <path d="M160 194c34 0 60 20 74 54-6 22-22 30-40 26-18-14-34-42-40-68z" fill="#1589a6" />
      <path d="M234 248c-6 22-22 30-40 26l-6-6c18 0 32-10 40-30z" fill="#facc15" />
      {/* gloves */}
      <path d="M216 164l-4-36c0-14 12-22 26-20l20 6c10 4 10 16 4 24l-14 30z" fill="#f8fafc" />
      <path d="M216 124l40 8M214 136l42 8M216 150l34 6" stroke="#94a3b8" strokeWidth="3" />
      <path d="M200 104c2-14 14-20 26-16l18 6c8 4 8 14 2 20l-44 8z" fill="#e2e8f0" />
      <path d="M208 98l34 10" stroke="#94a3b8" strokeWidth="3" />
    </svg>
  );
}

export function TeamBadge({ name, className = '' }) {
  const initials = name.split(' ').map((word) => word[0]).join('');
  return (
    <span aria-hidden="true" className={`grid h-12 w-14 shrink-0 place-items-center rounded-lg bg-amber-400 text-xl font-extrabold text-navy-950 ${className}`}>
      {initials}
    </span>
  );
}
