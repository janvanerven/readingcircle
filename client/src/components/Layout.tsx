import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { BookOpen, Users, Calendar, CircleHelp, Home, LogOut, Menu, X, Shield, Settings, ChartColumn } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
import { AppIcon, IconButton } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { helpSectionFor } from '@/lib/help';

/** A row in the menu that opens on small screens */
const mobileItem = 'flex items-center gap-3 w-full min-h-11 px-3 rounded-control text-sm font-bold cursor-pointer transition-colors';

export function Layout() {
  const { user, logout } = useAuth();
  const { t } = useTranslation();

  const baseNavItems = [
    { to: '/', icon: Home, label: t('nav.home') },
    { to: '/books', icon: BookOpen, label: t('nav.readingList') },
    { to: '/meets', icon: Calendar, label: t('nav.meets') },
    { to: '/members', icon: Users, label: t('nav.members') },
    { to: '/stats', icon: ChartColumn, label: t('nav.stats') },
  ];

  const navItems = user?.isAdmin
    ? [...baseNavItems, { to: '/admin', icon: Shield, label: t('nav.admin') }]
    : baseNavItems;
  const navigate = useNavigate();
  // Help opens at the tutorial for the page the reader is on
  const helpSection = helpSectionFor(useLocation().pathname);
  const helpLink = helpSection ? `/help#${helpSection}` : '/help';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-canvas">
      {/* Header */}
      <header className="bg-canvas border-b border-line sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-6 h-16">
            <NavLink to="/" className="flex items-center gap-2 rounded-sm shrink-0">
              <AppIcon />
              <span className="font-heading text-[22px] leading-none font-bold tracking-[-0.035em] text-primary">{t('nav.readingCircle')}</span>
            </NavLink>

            {/* Desktop nav */}
            <nav className="hidden lg:flex items-stretch gap-5 self-stretch mr-auto">
              {navItems.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => cn(
                    'flex items-center gap-2 px-px border-b-2 text-sm font-bold transition-colors -mb-px',
                    isActive
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted hover:text-primary'
                  )}
                >
                  <item.icon />
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="hidden lg:flex items-center gap-1">
              <span className="text-xs text-muted inline-flex items-center gap-1.5 mr-2">
                {user && <Avatar userId={user.id} username={user.username} size="sm" />}
                {user?.username}
                {user?.isAdmin && (
                  <span title={t('common.admin')}><Shield className="size-3.5 text-primary" /></span>
                )}
              </span>
              <NavLink
                to={helpLink}
                className={({ isActive }) => cn(
                  'inline-flex items-center justify-center size-control rounded-control transition-colors hover:text-primary hover:bg-tint',
                  isActive ? 'text-primary' : 'text-muted'
                )}
                title={t('nav.help')}
                aria-label={t('nav.help')}
              >
                <CircleHelp />
              </NavLink>
              <NavLink
                to="/settings"
                className={({ isActive }) => cn(
                  'inline-flex items-center justify-center size-control rounded-control transition-colors hover:text-primary hover:bg-tint',
                  isActive ? 'text-primary' : 'text-muted'
                )}
                title={t('nav.settings')}
                aria-label={t('nav.settings')}
              >
                <Settings />
              </NavLink>
              <IconButton onClick={handleLogout} label={t('nav.logout')}>
                <LogOut />
              </IconButton>
            </div>

            {/* Mobile menu button */}
            <IconButton
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden size-11 text-ink"
              label={mobileMenuOpen ? t('common.close') : t('common.menu')}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X /> : <Menu />}
            </IconButton>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-line bg-canvas">
            <nav className="px-4 py-3 space-y-1">
              {navItems.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => cn(
                    mobileItem,
                    isActive
                      ? 'bg-tint text-primary'
                      : 'text-ink hover:bg-tint'
                  )}
                >
                  <item.icon />
                  {item.label}
                </NavLink>
              ))}
              <div className="border-t border-line pt-3 mt-3">
                <div className="px-3 py-2 text-xs text-muted inline-flex items-center gap-1 flex-wrap">
                  {user && <Avatar userId={user.id} username={user.username} size="sm" />}
                  {t('nav.signedInAs')} <strong className="text-ink">{user?.username}</strong>
                  {user?.isAdmin && (
                    <span title={t('common.admin')}><Shield className="size-3.5 text-primary" /></span>
                  )}
                </div>
                <NavLink
                  to={helpLink}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => cn(mobileItem, isActive ? 'bg-tint text-primary' : 'text-ink hover:bg-tint')}
                >
                  <CircleHelp />
                  {t('nav.help')}
                </NavLink>
                <NavLink
                  to="/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => cn(mobileItem, isActive ? 'bg-tint text-primary' : 'text-ink hover:bg-tint')}
                >
                  <Settings />
                  {t('nav.settings')}
                </NavLink>
                <button
                  onClick={handleLogout}
                  className={cn(mobileItem, 'text-ink hover:bg-tint')}
                >
                  <LogOut />
                  {t('nav.logout')}
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>
    </div>
  );
}
