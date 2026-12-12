import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BRAND } from '../../config/brand';
import { useAuth } from '../../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About Us', end: false },
  { to: '/research-approach', label: 'Research Approach', end: false },
  { to: '/insights', label: 'Market Insights', end: false },
  { to: '/research-categories', label: 'Research Categories', end: false },
  { to: '/membership', label: 'Membership', end: false },
  { to: '/contact', label: 'Contact', end: false },
] as const;

export function SiteHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user } = useAuth();
  const portalTarget = user ? '/dashboard' : '/portal';
  const portalLabel = user ? 'Member Dashboard' : 'Member Login';

  return (
    <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E5E9EF]">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/"
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex items-center gap-2.5 font-serif text-base sm:text-lg font-semibold tracking-[0.08em] text-[#172B4D] whitespace-nowrap shrink-0 hover:text-[#0F1E38] transition-colors"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="1.5" y="1.5" width="21" height="21" stroke="#172B4D" strokeWidth="1.5" />
            <path d="M6.5 17.5L12 6.5L17.5 17.5" stroke="#172B4D" strokeWidth="1.6" />
            <path d="M8.8 14.2H15.2" stroke="#B39457" strokeWidth="1.6" />
          </svg>
          <span>{BRAND.name}</span>
        </Link>

        {/* Zone 2: Clean Single-Line Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden xl:flex items-center gap-5 text-[13px] font-medium text-[#526174]"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `py-1 whitespace-nowrap shrink-0 border-b transition-colors duration-150 ${
                  isActive
                    ? 'text-[#172B4D] border-[#B39457]'
                    : 'border-transparent hover:text-[#172B4D] hover:border-[#E5E9EF]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Member Login + Primary CTA */}
        <div className="flex items-center gap-4 shrink-0">
          <Link
            to={portalTarget}
            className="hidden md:inline-block text-[13px] font-medium text-[#526174] hover:text-[#172B4D] transition-colors whitespace-nowrap shrink-0"
          >
            {portalLabel}
          </Link>

          <Link
            to="/research-categories"
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold tracking-wide text-white bg-[#172B4D] hover:bg-[#0F1E38] transition-colors duration-150 whitespace-nowrap shrink-0 rounded-sm"
          >
            Explore Our Research
          </Link>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="xl:hidden inline-flex items-center justify-center w-10 h-10 text-[#172B4D] border border-[#E5E9EF] rounded-sm hover:bg-[#F3F5F8] transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Tablet / Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden bg-[#FFFFFF] border-b border-[#E5E9EF] px-6 py-5 shadow-sm">
          <nav aria-label="Mobile navigation" className="flex flex-col">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `py-3 text-sm font-medium border-b border-[#E5E9EF]/70 transition-colors ${
                    isActive ? 'text-[#172B4D] font-semibold' : 'text-[#526174] hover:text-[#172B4D]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                to={portalTarget}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] transition-colors rounded-sm"
              >
                {portalLabel}
              </Link>
              <Link
                to="/research-categories"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] transition-colors rounded-sm"
              >
                Explore Our Research
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
