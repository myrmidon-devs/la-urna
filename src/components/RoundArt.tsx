import type { ReactNode } from 'react';
import type { RoundIcon } from '../engine/rounds';

const INK = '#2b0719';
const PAPER = '#fffaf2';

const ART: Record<RoundIcon, ReactNode> = {
  talk: (
    <>
      <path d="M96 40h76a18 18 0 0 1 18 18v40a18 18 0 0 1-18 18h-8l4 24-30-24H96a18 18 0 0 1-18-18V58a18 18 0 0 1 18-18z" fill="#ff5b3e" />
      <path d="M32 14h92a20 20 0 0 1 20 20v44a20 20 0 0 1-20 20H70l-32 28 4-28H32a20 20 0 0 1-20-20V34a20 20 0 0 1 20-20z" fill={PAPER} />
      <path d="M36 42h82M36 58h66M36 74h40" stroke={INK} strokeWidth="7" strokeLinecap="round" />
    </>
  ),
  one: (
    <>
      <path d="M26 44l128-22 14 82-128 22z" fill={INK} opacity=".2" />
      <path d="M30 26h140v86H30z" fill={PAPER} />
      <path d="M150 26h20v86h-20z" fill={INK} opacity=".1" />
      <path d="M82 50l20-11h9v60H95V57l-13 6z" fill={INK} />
      <path d="M48 126h104" stroke="#ff5b3e" strokeWidth="9" strokeLinecap="round" />
    </>
  ),
  mime: (
    <>
      <path d="M66 140v-26C52 100 44 86 40 72c-3-11 11-15 16-6l12 18V28c0-13 18-13 18 0v34-46c0-13 18-13 18 0v46-40c0-13 18-13 18 0v44-26c0-12 17-12 17 0v44c0 18-7 28-13 34v22z" fill={PAPER} />
      <path d="M126 140v-22c6-6 13-16 13-34V40c0-6-4-9-8-9 5 32 4 70-20 109z" fill={INK} opacity=".12" />
      <path d="M60 128h72v18H60z" fill="#ff5b3e" />
      <path d="M22 34 12 22M20 56H4M168 34l10-12M170 56h16" stroke={INK} strokeWidth="7" strokeLinecap="round" />
    </>
  ),
  sound: (
    <>
      <path d="M20 54h28l44-36v108L48 90H20a8 8 0 0 1-8-8V62a8 8 0 0 1 8-8z" fill={PAPER} />
      <path d="M72 34l20-16v108l-20-16z" fill="#ff5b3e" />
      <path d="M112 50c12 12 12 32 0 44M132 34c22 22 22 54 0 76M152 18c32 32 32 76 0 108" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" />
    </>
  ),
};

export const RoundArt = ({ icon }: { icon: RoundIcon }) => (
  <svg className="round-art" viewBox="0 0 200 150" aria-hidden="true">{ART[icon]}</svg>
);
