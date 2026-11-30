// PageLayout.tsx — каркас страницы: Header + заголовок + контент + футер.
//
// ИЗМЕНЕНИЯ (Блок 2):
//  • Проп mergeMobileHeader (default true): на мобильном при наличии
//    блока «заголовок + Actions» полноценный Header не рендерится —
//    бургер + иконка сервиса встраиваются в строку заголовка страницы.
//  • При скрытии шапки добавляется paddingTop с safe-area-inset-top.
//
// ИЗМЕНЕНИЯ (Блок 3):
//  • Проп allowFullscreen (default false): кнопка полноэкранного режима
//    рядом с заголовком. Скрывает браузерные элементы (адресная строка,
//    навигация) через Fullscreen API.
//
// Ранее:
//  • Переменные скроллбаров/color-scheme выставляет useGlobalStyles(theme).
//  • Футер: line-height зафиксирован как 'normal'.
import React, { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header, type HeaderProps, type LayoutMode } from './Header';
import { colorScheme, themes, type Theme, type ThemeName } from '../themes/theme';
import { useResponsive } from '../context/AppContext';
import { useStyleTag, useFullscreen } from '../hooks';
import { useGlobalStyles } from '../styles/global';
import { filterNavTabs, matchActiveTab, type NavTab, type NavUser } from './Nav';
import { IcoFullscreen, IcoExitFullscreen } from './icons';

/** Подпись автора в футере. */
export interface FooterConfig {
  email?: string;
  authorName?: string;
  brand?: string;
  orgName?: string;
  subject?: string;
}

export interface PageLayoutProps<TUser extends NavUser = NavUser> {
  /** Название сайта. */
  siteName: string;
  /** Логотип. */
  logo?: React.ReactNode;
  /** Текущий пользователь (null — гость). */
  user: (TUser & { name?: string }) | null;
  /** Навигация с правилами видимости. */
  tabs: readonly NavTab<TUser>[];
  /** Показывать навигацию гостям. */
  guestTabs?: boolean;
  /** Логаут. */
  onSignOut: () => Promise<void> | void;
  /** Активная тема. */
  theme: ThemeName;
  /** Смена темы. */
  onThemeChange: (t: ThemeName) => void;
  /** Раскладка шапки (десктоп). */
  layout: LayoutMode;
  /** Смена раскладки. */
  onLayoutChange: (l: LayoutMode) => void;
  /** Показывать навигацию: пункты меню, бургер и мобильный drawer. @default true */
  showNavigation?: boolean;
  /**
   * Мобильный: объединять шапку с блоком заголовка страницы (бургер + иконка
   * сервиса рядом с title), не рендеря отдельный Header. Отключите, если
   * странице нужна полная шапка даже при наличии actions. @default true
   */
  mergeMobileHeader?: boolean;
  /**
   * Показывать кнопку полноэкранного режима рядом с заголовком.
   * Полноэкранный режим скрывает браузерную адресную строку и навигацию,
   * освобождая максимум пространства на мобильном. @default false
   */
  allowFullscreen?: boolean;
  /** Заголовок страницы. */
  title?: string;
  /** Действия справа от заголовка. */
  actions?: React.ReactNode;
  /** Padding контентной области. */
  padding?: string;
  /** Нижний padding контентной области. */
  paddingBottom?: string;
  /** 'content' — скроллится контент; 'inner' — страницы скроллятся сами. @default 'content' */
  scrollMode?: 'content' | 'inner';
  /** Клик «Профиль». */
  onProfileClick?: () => void;
  /** Проброс пропсов в Header. */
  headerProps?: Partial<HeaderProps>;
  /** Футер: конфиг или false. */
  footer?: FooterConfig | false;
  /** Содержимое страницы. */
  children: React.ReactNode;
}

const FOOTER_CSS = `
.kbs-footer-link { transition: color .15s ease, border-bottom-color .15s ease; }
@media (hover: hover) {
  .kbs-footer:hover { opacity: 1; }
  .kbs-footer-link:hover { color: var(--kbs-footer-accent); border-bottom-color: var(--kbs-footer-accent); }
}
.kbs-footer-link:focus-visible, .kbs-footer-link:active {
  color: var(--kbs-footer-accent); border-bottom-color: var(--kbs-footer-accent); outline: none;
}
@media (prefers-reduced-motion: reduce) { .kbs-footer, .kbs-footer-link { transition: none !important; } }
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
      color: theme.textMuted, opacity: 0.6, fontFamily: 'system-ui, -apple-system, sans-serif',
      userSelect: 'text', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      transition: 'opacity .15s ease', '--kbs-footer-accent': theme.accent,
    } as React.CSSProperties}>
      <span style={{ fontWeight: 600, color: theme.text, opacity: 0.9 }}>{brand}</span>
      {sep}<span>{orgName}</span>{sep}
      <a className="kbs-footer-link"
        href={`mailto:${email}?subject=${encodeURIComponent(mailSubject)}`}
        title={`Написать письмо: ${email}`}
        style={{ color: 'inherit', fontWeight: 500, textDecoration: 'none', cursor: 'pointer', borderBottom: '1px dotted transparent', touchAction: 'manipulation' }}>
        {authorName}
      </a>
      {sep}<span>© {new Date().getFullYear()}</span>
    </footer>
  );
};

/** Каркас страницы с адаптивной шапкой, скроллом и футером. */
export function PageLayout<TUser extends NavUser = NavUser>({
  siteName, logo, user, tabs, guestTabs = false, onSignOut,
  theme, onThemeChange, layout, onLayoutChange, showNavigation = true,
  mergeMobileHeader = true,
  allowFullscreen = false,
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
  const handleSignIn = useCallback(() => navigate('/login'), [navigate]);
  const handleSignOut = useCallback(async () => { await onSignOut(); navigate('/login'); }, [onSignOut, navigate]);
  const effectiveLayout: LayoutMode = isMobile || !showNavigation ? 'horizontal' : layout;
  const navTabs = useMemo(
    () => (showNavigation ? filterNavTabs(tabs, user, { guestTabs }) : []),
    [tabs, user, guestTabs, showNavigation]);
  const activeTab = matchActiveTab(location.pathname, navTabs);
  const showHeaderBlock = Boolean(title) || Boolean(actions);

  // Блок 2.1: на мобильном при наличии блока «заголовок + Actions» отдельная
  // шапка не рендерится — бургер и иконка сервиса встраиваются в строку заголовка.
  const hideMobileHeader = isMobile && mergeMobileHeader && showHeaderBlock;

  // Общие пропсы шапки — используются и обычным, и embedded-рендером.
  const headerCommonProps: HeaderProps = {
    t, layout: effectiveLayout,
    activeTab, onTabChange: navigate,
    isLoggedIn: !!user, onSignIn: handleSignIn, onSignOut: handleSignOut,
    userName: user?.name, navTabs, showNavigation,
    siteName, logoSvg: logo,
    onProfileClick, showSettings: false,
    showMoscowTime: true, showLayoutToggle: !isMobile && showNavigation, showThemeSwitcher: true,
    onLayoutChange, currentTheme: theme, onThemeChange,
    ...headerProps,
  };

  const contentPadding = padding ?? 'clamp(12px, 3vw, 24px)';

  return (
    <div className="kbs-shell" style={{
      height: '100dvh', overflow: 'hidden', display: 'flex', boxSizing: 'border-box',
      flexDirection: effectiveLayout === 'vertical' ? 'row' : 'column',
      background: t.bg, color: t.text, colorScheme: colorScheme(t.bg),
    }}>
      {/* Рендерим полноценный Header только если не скрываем его на мобильном */}
      {!hideMobileHeader && <Header {...headerCommonProps} />}
      <div className="kbs-content" style={{
        flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, boxSizing: 'border-box',
        padding: contentPadding,
        paddingBottom: paddingBottom ?? 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
        // Мобильный: отступ сверху под системную строку состояния, раз шапка скрыта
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
              {/* Блок 2.1: бургер + логотип вместо полноценной шапки */}
              {hideMobileHeader && <Header {...headerCommonProps} mobileEmbedded />}
              {/* Блок 3.3: кнопка полноэкранного режима */}
              {allowFullscreen && (
                <button type="button" onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
                  title={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
                  style={{
                    background: 'transparent', border: `1px solid ${t.border}`, borderRadius: 8,
                    color: t.iconColor, cursor: 'pointer', padding: 6,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    minWidth: 36, minHeight: 36, flexShrink: 0, touchAction: 'manipulation',
                    transition: 'color 0.15s, border-color 0.15s',
                  }}>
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
    </div>
  );
}