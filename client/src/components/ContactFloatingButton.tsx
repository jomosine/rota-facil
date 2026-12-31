import { useEffect, useRef, useState } from 'react';
import { Mail, Phone } from 'lucide-react';

const CONTACT_PHONE_DISPLAY = '85-985221780';
const CONTACT_PHONE_HREF = 'tel:+5585985221780';
const CONTACT_EMAIL = 'jomosine@hotmail.com';

/**
 * Botão flutuante permanente no canto inferior direito que revela
 * telefone e e-mail ao passar o cursor (ou ao focar/tocar).
 */
export function ContactFloatingButton() {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const isOpen = hovered || pinned;

  useEffect(() => {
    if (!pinned) return;

    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPinned(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pinned]);

  return (
    <div
      ref={containerRef}
      className="fixed bottom-4 right-4 z-40"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Card de contato revelado no hover / foco / clique */}
      <div
        className={`absolute bottom-full right-0 pb-3 transition-all duration-200 origin-bottom-right ${
          isOpen
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none translate-y-1.5 scale-95 opacity-0'
        }`}
        aria-hidden={!isOpen}
      >
        <div className="w-64 rounded-2xl border border-slate-200 bg-white/95 p-3.5 shadow-xl backdrop-blur-md dark:border-br-navy-border dark:bg-br-navy-card/95">
          <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-br-navy-border">
            <span className="text-xs font-bold uppercase tracking-wider text-br-blue dark:text-br-yellow">
              Contato
            </span>
            <span className="h-2 w-2 rounded-full bg-br-green" aria-hidden="true" />
          </div>

          <div className="space-y-2 text-xs">
            <a
              href={CONTACT_PHONE_HREF}
              tabIndex={isOpen ? 0 : -1}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-br-blue dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-br-yellow"
            >
              <Phone className="h-4 w-4 shrink-0 text-br-green" />
              <span className="select-all">{CONTACT_PHONE_DISPLAY}</span>
            </a>

            <a
              href={`mailto:${CONTACT_EMAIL}`}
              tabIndex={isOpen ? 0 : -1}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-br-blue dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-br-yellow"
            >
              <Mail className="h-4 w-4 shrink-0 text-br-green" />
              <span className="truncate select-all">{CONTACT_EMAIL}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Botão circular metálico permanente */}
      <button
        type="button"
        onClick={() => setPinned((prev) => !prev)}
        onFocus={() => setHovered(true)}
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget as Node)) {
            setHovered(false);
          }
        }}
        aria-label="Contato: telefone e e-mail"
        aria-expanded={isOpen}
        title="Contato"
        className="group relative flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition-transform duration-200 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-br-yellow cursor-pointer"
      >
        <svg
          viewBox="0 0 64 64"
          className="h-24 w-24 drop-shadow-sm"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="metalRing" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="28%" stopColor="#94a3b8" />
              <stop offset="52%" stopColor="#e2e8f0" />
              <stop offset="76%" stopColor="#64748b" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id="metalInner" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#e2e8f0" />
            </linearGradient>
            <linearGradient id="metalHandset" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="35%" stopColor="#94a3b8" />
              <stop offset="65%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>

          {/* Fundo interno limpo para contraste em temas claro e escuro */}
          <circle cx="32" cy="32" r="27" fill="url(#metalInner)" />

          {/* Anel externo metálico */}
          <circle
            cx="32"
            cy="32"
            r="28.5"
            fill="none"
            stroke="url(#metalRing)"
            strokeWidth="5"
          />

          {/* Ícone de telefone metálico */}
          <path
            d="M23.8 18.6c1.2-.8 2.8-.5 3.6.7l3.2 4.6c.7 1 .5 2.4-.4 3.2l-2 1.8c-.5.4-.6 1.1-.3 1.7 1.4 2.8 3.6 5 6.4 6.4.6.3 1.3.2 1.7-.3l1.8-2c.8-.9 2.2-1.1 3.2-.4l4.6 3.2c1.2.8 1.5 2.4.7 3.6l-1.5 2.2c-1.1 1.6-3.1 2.4-5 2-6.9-1.6-13.9-8.6-15.5-15.5-.4-1.9.4-3.9 2-5l2.5-1.9z"
            fill="url(#metalHandset)"
            stroke="#475569"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
