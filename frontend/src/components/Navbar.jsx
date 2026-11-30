import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { User, LogOut, LayoutDashboard } from 'lucide-react';
import { logout } from '@/utils/storage';
import { signOut } from 'firebase/auth';
import { auth } from '@/firebase/config';
import { useLanguage } from '@/context/LanguageContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useNavAuth } from '@/hooks/useNavAuth';

export const Navbar = () => {
  const location = useLocation();
  const { currentLanguage, setLanguage, t } = useLanguage();
  const {
    loggedIn,
    isPro,
    isBasic,
    isLifetime,
    isTrialActive,
    trialDaysLeft,
    userInitial,
  } = useNavAuth();

  const isActive = (path) =>
    location.pathname === path || (path === '/favorilerim' && location.pathname === '/tekrar');

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Logout error:', error);
    }
    logout();
    window.location.href = '/login';
  };

  const isTr = currentLanguage !== 'en';

  const navLinks = loggedIn
    ? [
        { path: '/dashboard', label: t('dashboard', 'Panel'), icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
        { path: '/study', label: t('navStudy', isTr ? 'Çalış' : 'Study') },
        { path: '/favorilerim', label: t('navFavorites', 'Favorilerim') },
        { path: '/morphemes', label: t('morphemes', 'Morfemler') },
        { path: '/games', label: t('games') },
        { path: '/rehber', label: isTr ? 'Rehber' : 'Guide' },
        { path: '/pricing', label: t('pricing', 'Tarifeler') },
        { path: '/progress', label: t('progress') },
      ]
    : [
        { path: '/', label: t('home', 'Ana Sayfa') },
        { path: '/study', label: t('study') },
        { path: '/morphemes', label: t('morphemes', 'Morfemler') },
        { path: '/games', label: t('games') },
        { path: '/rehber', label: isTr ? 'Rehber' : 'Guide' },
        { path: '/pricing', label: t('pricing', 'Tarifeler') },
        { path: '/progress', label: t('progress') },
      ];

  const LanguageSwitcher = ({ compact = false }) => (
    <div
      className={`flex items-center bg-card border border-border rounded-lg ${
        compact ? 'p-0.5 min-[400px]:p-1 text-[11px] min-[400px]:text-xs' : 'p-1 text-xs'
      } font-semibold shadow-sm`}
    >
      <button
        onClick={() => setLanguage('tr')}
        className={`${
          compact ? 'px-1.5 py-0.5 min-[400px]:px-2.5 min-[400px]:py-1' : 'px-2.5 py-1'
        } rounded transition-colors ${
          currentLanguage === 'tr'
            ? 'bg-primary text-primary-foreground font-bold'
            : 'text-muted-foreground hover:text-foreground'
        }`}
        title="Türkçe"
      >
        TR
      </button>
      <button
        onClick={() => setLanguage('en')}
        className={`${
          compact ? 'px-1.5 py-0.5 min-[400px]:px-2.5 min-[400px]:py-1' : 'px-2.5 py-1'
        } rounded transition-colors ${
          currentLanguage === 'en'
            ? 'bg-primary text-primary-foreground font-bold'
            : 'text-muted-foreground hover:text-foreground'
        }`}
        title="English"
      >
        EN
      </button>
    </div>
  );

  return (
    <nav className="sticky top-0 z-50 bg-background/95 backdrop-blur-md border-b border-border" data-purpose="main-header">
      <div className={`w-full max-w-[1720px] 2xl:max-w-[1840px] mx-auto ${!loggedIn ? 'px-3 min-[400px]:px-4 sm:px-6 lg:px-8' : 'px-4 sm:px-6 lg:px-8'}`}>
        <div className={`flex justify-between items-center h-20 ${!loggedIn ? 'gap-1 desktop:gap-2' : 'gap-2'}`}>
          {/* Logo — giriş yapmış kullanıcıda /dashboard'a götürür */}
          <Link to={loggedIn ? '/dashboard' : '/'} className={`flex items-center ${!loggedIn ? 'gap-1.5 desktop:gap-2.5' : 'gap-2.5'} flex-shrink-0 group`}>
            <img
              src="/logo-mark.png"
              alt="HealthLexMed Logo"
              className="w-9 h-9 object-contain transition-transform group-hover:scale-105"
            />
            <span className={`${!loggedIn ? 'hidden min-[360px]:inline text-lg desktop:text-xl' : 'text-xl'} font-bold tracking-tight text-foreground`}>
              Health<span className="text-primary font-semibold font-serif italic">Lex</span>Med
            </span>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden desktop:flex space-x-1 items-center">
            {navLinks.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                className={`flex items-center gap-1.5 px-2 min-[1280px]:px-3.5 py-2 text-[0.92rem] font-medium transition-all ${
                  isActive(link.path)
                    ? 'bg-card border border-border text-foreground shadow-sm rounded-lg font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg'
                }`}
              >
                {link.icon && <span className="opacity-70">{link.icon}</span>}
                {link.label}
              </Link>
            ))}
          </div>

          {/* User Menu / Auth Actions + Language Switcher */}
          <div className="hidden desktop:flex items-center gap-4">
            <LanguageSwitcher />

            {loggedIn ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <div className="flex items-center gap-[12px] cursor-pointer select-none">
                    {isLifetime ? (
                      <div className="lifetime-badge flex items-center gap-1.5 bg-gradient-to-r from-purple-500/15 via-indigo-500/20 to-purple-500/15 dark:from-purple-400/20 dark:to-indigo-500/20 border border-purple-500/40 text-purple-700 dark:text-purple-300 font-extrabold text-[13px] px-3 py-1.5 rounded-[9px] whitespace-nowrap shadow-xs hover:shadow-sm transition-all select-none">
                        <span className="text-purple-500 dark:text-purple-400 font-black text-sm leading-none">👑</span>
                        <span className="tracking-wide">{currentLanguage === 'en' ? 'LIFETIME' : 'ÖMÜR BOYU'}</span>
                      </div>
                    ) : isPro ? (
                      <div className="pro-badge flex items-center gap-1.5 bg-gradient-to-r from-amber-500/15 via-yellow-500/20 to-amber-500/15 dark:from-amber-400/20 dark:to-yellow-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-extrabold text-[13px] px-3 py-1.5 rounded-[9px] whitespace-nowrap shadow-xs hover:shadow-sm transition-all select-none">
                        <span className="text-amber-500 dark:text-amber-400 font-black text-sm leading-none">★</span>
                        <span className="tracking-wide">PRO</span>
                      </div>
                    ) : isBasic ? (
                      <div className="basic-badge flex items-center gap-1.5 bg-blue-500/15 border border-blue-500/40 text-blue-700 dark:text-blue-300 font-extrabold text-[13px] px-3 py-1.5 rounded-[9px] whitespace-nowrap shadow-xs">
                        <span className="tracking-wide">TEMEL</span>
                      </div>
                    ) : isTrialActive ? (
                      trialDaysLeft <= 1 ? (
                        <div className="trial-badge flex items-center gap-2 bg-[#fff4e6] dark:bg-amber-950/40 border border-[#ffe0b8] dark:border-amber-800 text-[#b45309] dark:text-amber-300 font-extrabold text-[13px] px-3 py-1.5 rounded-[9px] whitespace-nowrap shadow-xs">
                          <span className="w-2 h-2 rounded-full bg-[#f97316] animate-pulse" />
                          <span>{currentLanguage === 'en' ? 'Trial · Last day' : 'Deneme · Son gün'}</span>
                        </div>
                      ) : (
                        <div className="trial-badge flex items-center gap-2 bg-[#e8f0fe] dark:bg-blue-950/40 border border-[#c7d9fb] dark:border-blue-800 text-[#1d4ed8] dark:text-blue-300 font-extrabold text-[13px] px-3 py-1.5 rounded-[9px] whitespace-nowrap shadow-xs">
                          <span className="w-2 h-2 rounded-full bg-[#2563eb] animate-pulse" />
                          <span>{currentLanguage === 'en' ? `Trial · ${trialDaysLeft} days left` : `Deneme · ${trialDaysLeft} gün kaldı`}</span>
                        </div>
                      )
                    ) : null}
                    <div className="avatar w-[36px] h-[36px] rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-[0.95rem] shadow-xs">
                      {userInitial}
                    </div>
                  </div>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 bg-card border border-border">
                  <DropdownMenuItem asChild>
                    <Link to="/profile" className="flex items-center cursor-pointer px-4 py-2 text-foreground hover:bg-muted">
                      <User className="w-4 h-4 mr-2 text-muted-foreground" />
                      {t('myProfile')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive cursor-pointer px-4 py-2 hover:bg-destructive/10">
                    <LogOut className="w-4 h-4 mr-2" />
                    {t('logout')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-4">
                <Link to="/login" className="px-6 py-2 border border-border rounded-lg font-medium text-foreground hover:bg-muted transition-colors bg-card">
                  {t('login')}
                </Link>
                <Link
                  to="/register"
                  onClick={() => { try { sessionStorage.removeItem('healthlex_selected_plan'); } catch (e) {} }}
                  className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity shadow-sm"
                >
                  {t('startFree')}
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Top Actions: Language switcher + compact CTA for guests */}
          <div className={`desktop:hidden flex items-center ${!loggedIn ? 'gap-1.5 sm:gap-3' : 'gap-2 sm:gap-3'} shrink-0`}>
            <LanguageSwitcher compact={!loggedIn} />
            {!loggedIn && (
              <Link
                to="/register"
                onClick={() => { try { sessionStorage.removeItem('healthlex_selected_plan'); } catch (e) {} }}
                className="px-2 sm:px-3.5 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap"
              >
                {t('startFree')}
              </Link>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};
