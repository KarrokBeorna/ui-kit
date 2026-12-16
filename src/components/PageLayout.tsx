// PageLayout.tsx — каркас страницы: Header + заголовок + контент + футер.
//
// ИЗМЕНЕНИЕ: проп themeBackground (по умолчанию true).
// false — страница НИКОГДА не показывает анимированный фон темы: канвас не
// монтируется вовсе, а вся страница оборачивается в ThemeBackgroundScope,
// поэтому запрет наследуют и вложенные компоненты, и модалка оформления
// (переключатель фона в ней блокируется с пояснением themeBackgroundNote).
// Глобальная настройка пользователя при этом не изменяется — на остальных
// страницах фон продолжает работать.
//
// Ранее: анимированный фон темы под контентом (z0), контент поднят на z1,
// модалка «Оформление и тема» по кнопке-палитре в шапке, mergeMobileHeader,
// allowFullscreen, CSS-футер, scrollMode content/inner, safe-area.
import React, { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header, type HeaderProps, type LayoutMode } from './Header';
import { colorScheme, themes, type Theme, type ThemeName } from '../themes/theme';
import { useResponsive } from '../context/AppContext';
import { useStyleTag, useFullscreen } from '../hooks';
import { useGlobalStyles } from '../styles/global';
import { filterNavTabs, matchActiveTab, type NavTab, type NavUser } from './Nav';
import { IcoFullscreen, IcoExitFullscreen } from './icons';
import ThemeBackground from './ThemeBackground';
import ThemePickerModal from './ThemePickerModal';
import { ThemeBackgroundScope } from '../themeBackgroundScope';

export interface FooterConfig {
  email?: string;
  authorName?: string;
  brand?: string;
  orgName?: string;
  subject?: string;
}

export interface PageLayoutProps<TUser extends NavUser = NavUser> {
  siteName: string;
  logo?: React.ReactNode;
  user: (TUser & { name?: string }) | null;
  tabs: readonly NavTab<TUser>[];
  guestTabs?: boolean;
  onSignOut: () => Promise<void> | void;
  theme: ThemeName;
  onThemeChange: (t: ThemeName) => void;
  layout: LayoutMode;
  onLayoutChange: (l: LayoutMode) => void;
  showNavigation?: boolean;
  mergeMobileHeader?: boolean;
  allowFullscreen?: boolean;
  /**
   * Анимированный фон темы на этой странице.
   * false — не показывать никогда, независимо от настройки пользователя.
   * @default true
   */
  themeBackground?: boolean;
  /** Причина запрета — покажется в модалке «Оформление и тема». */
  themeBackgroundNote?: string;
  title?: string;
  actions?: React.ReactNode;
  padding?: string;
  paddingBottom?: string;
  scrollMode?: 'content' | 'inner';
  onProfileClick?: () => void;
  headerProps?: Partial<HeaderProps>;
  footer?: FooterConfig | false;
  children: React.ReactNode;
}

const FOOTER_CSS = `
.kbs-footer { opacity: .6; transition: opacity .15s ease; }
.kbs-footer-link {
color: inherit; font-weight: 500; text-decoration: none; cursor: pointer;
border-bottom: 1px dotted transparent; touch-action: manipulation;
transition: color .15s ease, border-bottom-color .15s ease;
}
@media (hover: hover) {
.kbs-footer:hover { opacity: 1; }
.kbs-footer-link:hover { color: var(--kbs-footer-accent); border-bottom-color: var(--kbs-footer-accent); }
}
.kbs-footer-link:focus-visible, .kbs-footer-link:active {
color: var(--kbs-footer-accent); border-bottom-color: var(--kbs-footer-accent);
outline: none;
}
.kbs-page-fs-btn {
background: transparent; border: 1px solid var(--kbs-page-border);
color: var(--kbs-page-icon);
transition: color .15s ease, border-color .15s ease, background .15s ease;
}
@media (hover: hover) {
.kbs-page-fs-btn:hover {
color: var(--kbs-page-accent); border-color: var(--kbs-page-accent);
background: var(--kbs-page-hover);
}
}
.kbs-page-fs-btn:focus-visible { outline: 2px solid var(--kbs-page-accent); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
.kbs-footer, .kbs-footer-link, .kbs-page-fs-btn { transition: none !important; }
}
`;

const CreatorFooter = ({ siteName, theme, config }: { siteName: string; theme: Theme; config: FooterConfig }) => {
  const {
    email = 'Dmitriy.Savelyev@agr.auto', authorName = 'Савельев Дмитрий',
    brand = 'KBS', orgName = 'АГР Тех', subject,
  } = config;
  const mailSubject = subject ?? `Баг/Предложение по модификации. ${siteName}`;
  const sep = <span style={{ margin: '0 6px' }}>·</span>;
  return (
    <footer className="kbs-footer" style={{
      flexShrink: 0, paddingTop: 4, borderTop: `1px solid ${theme.borderSubtle}`,
      textAlign: 'center', fontSize: 11, lineHeight: 'normal', letterSpacing: '0.02em',
      color: theme.textMuted, fontFamily: 'system-ui, -apple-system, sans-serif',
      userSelect: 'text', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      '--kbs-footer-accent': theme.accent,
    } as React.CSSProperties}>
      <span style={{ fontWeight: 600, color: theme.text, opacity: 0.9 }}>{brand}</span>
      {sep}<span>{orgName}</span>{sep}
      <a className="kbs-footer-link"
        href={`mailto:${email}?subject=${encodeURIComponent(mailSubject)}`}
        title={`Написать письмо: ${email}`}>
        {authorName}
      </a>
      {sep}<span>© {new Date().getFullYear()}</span>
    </footer>
  );
};

/** Каркас страницы с адаптивной шапкой, анимированным фоном темы и футером. */
export function PageLayout<TUser extends NavUser = NavUser>({
  siteName, logo, user, tabs, guestTabs = false, onSignOut,
  theme, onThemeChange, layout, onLayoutChange, showNavigation = true,
  mergeMobileHeader = true, allowFullscreen = false,
  themeBackground = true, themeBackgroundNote,
  title, actions, padding, paddingBottom,
  scrollMode = 'content', onProfileClick, headerProps, footer, children,
}: PageLayoutProps<TUser>) {
  const t = themes[theme];
  useGlobalStyles(t);
  useStyleTag('kbs-page-layout-css', FOOTER_CSS);
  const navigate = useNavigate();
  const location = useLocation();
  const { isMobile } = useResponsive();
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();
  const [themeModalOpen, setThemeModalOpen] = useState(false);

  const handleSignIn = useCallback(() => navigate('/login'), [navigate]);
  const handleSignOut = useCallback(async () => { await onSignOut(); navigate('/login'); }, [onSignOut, navigate]);
  const effectiveLayout: LayoutMode = isMobile || !showNavigation ? 'horizontal' : layout;
  const navTabs = useMemo(
    () => (showNavigation ? filterNavTabs(tabs, user, { guestTabs }) : []),
    [tabs, user, guestTabs, showNavigation]);
  const activeTab = matchActiveTab(location.pathname, navTabs);
  const showHeaderBlock = Boolean(title) || Boolean(actions);
  const hideMobileHeader = isMobile && mergeMobileHeader && showHeaderBlock;

  const headerCommonProps: HeaderProps = {
    t, layout: effectiveLayout,
    activeTab, onTabChange: navigate,
    isLoggedIn: !!user, onSignIn: handleSignIn, onSignOut: handleSignOut,
    userName: user?.name, navTabs, showNavigation,
    siteName, logoSvg: logo,
    onProfileClick, showSettings: false,
    showMoscowTime: true, showLayoutToggle: !isMobile && showNavigation, showThemeSwitcher: true,
    onLayoutChange, currentTheme: theme, onThemeChange,
    onThemeSettingsClick: () => setThemeModalOpen(true),
    ...headerProps,
  };

  const contentPadding = padding ?? 'clamp(12px, 3vw, 24px)';

  return (
    <ThemeBackgroundScope enabled={themeBackground} reason={themeBackgroundNote}>
      <div className="kbs-shell" style={{
        height: '100dvh', overflow: 'hidden', display: 'flex', boxSizing: 'border-box',
        flexDirection: effectiveLayout === 'vertical' ? 'row' : 'column',
        background: t.bg, color: t.text, colorScheme: colorScheme(t.bg),
      }}>
        {/* Фон темы: под шапкой и контентом, не выделяется.
            На страницах с themeBackground={false} не монтируется вовсе. */}
        {themeBackground && <ThemeBackground theme={theme} />}
        {!hideMobileHeader && <Header {...headerCommonProps} />}
        <div className="kbs-content" style={{
          flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, boxSizing: 'border-box',
          position: 'relative', zIndex: 1,
          padding: contentPadding,
          paddingBottom: paddingBottom ?? 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
          paddingTop: hideMobileHeader
            ? `calc(env(safe-area-inset-top, 0px) + ${contentPadding})`
            : '12px',
        }}>
          {showHeaderBlock && (
            <div className="kbs-page-head" style={{
              flexShrink: 0, display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                {hideMobileHeader && <Header {...headerCommonProps} mobileEmbedded />}
                {allowFullscreen && (
                  <button type="button" className="kbs-page-fs-btn" onClick={toggleFullscreen}
                    aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
                    title={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
                    style={{
                      borderRadius: 8, cursor: 'pointer', padding: 6,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      minWidth: 36, minHeight: 36, flexShrink: 0, touchAction: 'manipulation',
                      '--kbs-page-border': t.border, '--kbs-page-icon': t.iconColor,
                      '--kbs-page-accent': t.accent, '--kbs-page-hover': t.navHoverBg,
                    } as React.CSSProperties}>
                    {isFullscreen ? <IcoExitFullscreen s={16} /> : <IcoFullscreen s={16} />}
                  </button>
                )}
                {title && (
                  <h2 className="kbs-page-title" style={{
                    margin: 0, color: t.text, fontSize: 'clamp(18px, 2.5vw, 24px)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0,
                  }}>{title}</h2>
                )}
              </div>
              {actions && <div className="kbs-page-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
            </div>
          )}
          <div className="kbs-scroll" style={{
            flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            overflow: scrollMode === 'content' ? 'auto' : 'visible', overscrollBehavior: 'contain',
          }}>
            {children}
          </div>
          {footer !== false && <CreatorFooter siteName={siteName} theme={t} config={footer ?? {}} />}
        </div>
        <ThemePickerModal
          isOpen={themeModalOpen} onClose={() => setThemeModalOpen(false)}
          theme={theme} onThemeChange={onThemeChange}
        />
      </div>
    </ThemeBackgroundScope>
  );
}