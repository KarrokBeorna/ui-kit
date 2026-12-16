// themeBackgroundScope.tsx — запрет анимированного фона на странице.
//
// Глобальная настройка useDecor().themeBackground — preference пользователя:
// «мне нравятся анимации». Но есть страницы, где фон неуместен конструктивно:
// киоск-схема на весь экран, печатная форма, дашборд на видеостене. Там фон
// должен быть выключён НАВСЕГДА, независимо от настройки и от того, что
// пользователь отметит в модалке «Оформление и тема» на соседней странице.
//
// Решение — декларативная область видимости на React-контексте:
//  • запрет виден уже на первом рендере (никакого «кадра-вспышки» до эффекта);
//  • вложенный скоуп не может включить фон обратно внутри запрещённой страницы;
//  • модалка оформления читает тот же скоуп и показывает переключатель
//    заблокированным с причиной — настройка не выглядит «сломанной».
//
//   <ThemeBackgroundScope enabled={false} reason="киоск-схема">…</ThemeBackgroundScope>
//   <PageLayout themeBackground={false} themeBackgroundNote="схема на весь экран">…</PageLayout>
import { createContext, useContext, useMemo, type ReactNode } from 'react';

export interface ThemeBackgroundScopeValue {
  /** Разрешён ли анимированный фон в этой области. */
  enabled: boolean;
  /** Человекочитаемая причина запрета — показывается в модалке оформления. */
  reason?: string;
}

/** Стабильная ссылка для разрешённого состояния: не пересоздаём value на рендер. */
const ALLOWED: ThemeBackgroundScopeValue = { enabled: true };

const ScopeCtx = createContext<ThemeBackgroundScopeValue>(ALLOWED);

export interface ThemeBackgroundScopeProps extends ThemeBackgroundScopeValue {
  children: ReactNode;
}

/** Область, в которой анимированный фон темы разрешён или запрещён навсегда. */
export function ThemeBackgroundScope({ enabled, reason, children }: ThemeBackgroundScopeProps) {
  const parent = useContext(ScopeCtx);
  const value = useMemo<ThemeBackgroundScopeValue>(() => {
    // Внешний запрет сильнее внутреннего разрешения: страница, помеченная
    // как «без фона», не может быть переопределена вложенным компонентом.
    if (!parent.enabled) return parent;
    if (enabled) return ALLOWED;
    return { enabled: false, reason };
  }, [parent, enabled, reason]);

  return <ScopeCtx.Provider value={value}>{children}</ScopeCtx.Provider>;
}

/** Текущее правило для фона: { enabled, reason }. Без провайдера — разрешён. */
export function useThemeBackgroundScope(): ThemeBackgroundScopeValue {
  return useContext(ScopeCtx);
}