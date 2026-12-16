// ThemePickerModal.tsx — единая точка настройки оформления.
//
// ИЗМЕНЕНИЕ: если страница запретила фон (ThemeBackgroundScope /
// PageLayout themeBackground={false}), переключатель «Анимированный фон
// страниц» показывается заблокированным с причиной. Значение настройки
// остаётся видимым — пользователь понимает, что на других страницах фон
// работает, а здесь он выключен конструктивно, а не «сломался».
//
// Ранее: палитры шести тем, гирлянда/шапка, регулятор прозрачности таблиц
// с живым предпросмотром настоящих слоёв таблицы.
import { useMemo } from 'react';
import Modal, { type ModalField } from './Modal';
import Checkbox from './Checkbox';
import RangeSlider from './RangeSlider';
import { themes, type Theme, type ThemeName } from '../themes/theme';
import { useResponsive } from '../context/AppContext';
import { useDecor, TABLE_TRANSPARENCY_MAX } from '../decor';
import { useTableGlass, glassSolid } from '../tableGlass';
import { useThemeBackgroundScope } from '../themeBackgroundScope';
import { BACKGROUND_SCENE_LABELS } from './ThemeBackground';

export interface ThemePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeName;
  onThemeChange: (t: ThemeName) => void;
}

function ThemeCard({ th, active, onSelect, t }: {
  th: Theme; active: boolean; onSelect: () => void; t: Theme;
}) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={active}
      style={{
        display: 'flex', flexDirection: 'column', gap: 8, padding: 10,
        borderRadius: 12, cursor: 'pointer', textAlign: 'left',
        border: `2px solid ${active ? t.accent : t.border}`,
        background: t.bgSurface, fontFamily: 'inherit',
        boxShadow: active ? `0 0 0 3px ${t.accentGlow}` : 'none',
        transition: 'border-color .15s, box-shadow .15s',
        touchAction: 'manipulation',
      }}>
      <div style={{
        height: 46, borderRadius: 8, background: th.bg,
        border: `1px solid ${th.border}`, padding: 6,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
      }}>
        <div style={{ height: 12, borderRadius: 4, background: th.bgSurface, border: `1px solid ${th.border}` }} />
        <div style={{ display: 'flex', gap: 4 }}>
          {[th.accent, th.danger, th.success, th.pending].map((c, i) => (
            <span key={i} style={{ width: 10, height: 10, borderRadius: '50%', background: c }} />
          ))}
        </div>
      </div>
      <span style={{
        fontSize: 13, fontWeight: active ? 700 : 500,
        color: active ? t.accent : t.text,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        {th.label}{active && <span aria-hidden>✓</span>}
      </span>
    </button>
  );
}

/** Живая миниатюра: те же слои, что и в настоящей таблице. */
function GlassPreview({ t, pct }: { t: Theme; pct: number }) {
  const glass = useTableGlass(t, pct, 2);
  const solid = glassSolid(t, pct);
  return (
    <div style={{
      position: 'relative', height: 104, borderRadius: 10, overflow: 'hidden',
      border: `1px solid ${t.border}`, background: t.bg,
    }}>
      <div aria-hidden style={{
        position: 'absolute', inset: 0,
        background:
          `radial-gradient(circle at 18% 82%, ${t.accent}66 0%, transparent 58%),` +
          `radial-gradient(circle at 82% 22%, ${t.pending}55 0%, transparent 52%),` +
          `radial-gradient(circle at 55% 60%, ${t.success}44 0%, transparent 45%)`,
      }} />
      <div style={{
        position: 'absolute', inset: 10, borderRadius: 8, overflow: 'hidden',
        border: `1px solid ${t.border}`, background: glass.bgSurface,
      }}>
        <div style={{
          height: 20, background: solid, borderBottom: `1px solid ${t.border}`,
          display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px',
        }}>
          {[26, 40, 30].map((w, i) => (
            <span key={i} style={{ width: w, height: 5, borderRadius: 3, background: t.textMuted, opacity: .8 }} />
          ))}
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{
            height: 20, display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px',
            background: i % 2 ? glass.stripeBg : glass.bgSurface,
            borderBottom: `1px solid ${t.borderSubtle}`,
          }}>
            {[22, 46, 34].map((w, k) => (
              <span key={k} style={{ width: w, height: 5, borderRadius: 3, background: t.text, opacity: .55 }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Выбор темы + переключатели украшений + прозрачность таблиц. */
export default function ThemePickerModal({ isOpen, onClose, theme, onThemeChange }: ThemePickerModalProps) {
  const t = themes[theme];
  const { isMobile } = useResponsive();
  const backgroundScope = useThemeBackgroundScope();
  const {
    festiveHeader, themeBackground, tableTransparency,
    setFestiveHeader, setThemeBackground, setTableTransparency,
  } = useDecor();

  const backgroundDescription = backgroundScope.enabled
    ? `Сцена текущей темы: ${BACKGROUND_SCENE_LABELS[theme]}`
    : `На этой странице фон выключен навсегда${backgroundScope.reason ? ` — ${backgroundScope.reason}` : ''}. `
      + 'Настройка сохранится для остальных страниц.';

  const fields = useMemo<ModalField[]>(() => [{
    row: 0, col: 0,
    content: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{
          display: 'grid', gap: 10,
          gridTemplateColumns: `repeat(${isMobile ? 2 : 3}, 1fr)`,
        }}>
          {(Object.keys(themes) as ThemeName[]).map((name) => (
            <ThemeCard key={name} th={themes[name]} active={name === theme}
              onSelect={() => onThemeChange(name)} t={t} />
          ))}
        </div>

        <div style={{ borderTop: `1px solid ${t.borderSubtle}`, paddingTop: 8 }}>
          <Checkbox theme={t} checked={festiveHeader} onChange={setFestiveHeader}
            label="Новогоднее оформление шапки"
            description="Мигающая гирлянда и шапка Деда Мороза на логотипе" />
          <Checkbox theme={t} checked={themeBackground} onChange={setThemeBackground}
            disabled={!backgroundScope.enabled}
            label="Анимированный фон страниц"
            description={backgroundDescription} />
        </div>

        <div style={{ borderTop: `1px solid ${t.borderSubtle}`, paddingTop: 14 }}>
          <RangeSlider
            label="Прозрачность таблиц" theme={t}
            min={0} max={TABLE_TRANSPARENCY_MAX} step={5}
            value={tableTransparency} onChange={setTableTransparency}
            formatValue={(v) => `${v ?? 0}%`}
          />
          <div style={{ marginTop: 12 }}>
            <GlassPreview t={t} pct={tableTransparency} />
            <div style={{ fontSize: 12, color: t.textMuted, marginTop: 8, lineHeight: 1.5 }}>
              {tableTransparency === 0
                ? 'Таблица непрозрачна — фон темы виден только вокруг неё.'
                : `Фон темы просвечивает сквозь строки на ${tableTransparency}%. Шапка и закреплённые колонки остаются плотными, чтобы текст не двоился при прокрутке.`}
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>
          При системной настройке «уменьшить движение» фон показывается статичным
          кадром, а гирлянда горит без мигания. Настройки сохраняются в браузере.
        </div>
      </div>
    ),
  }], [t, theme, isMobile, festiveHeader, themeBackground, tableTransparency,
    backgroundScope.enabled, backgroundDescription,
    setFestiveHeader, setThemeBackground, setTableTransparency, onThemeChange]);

  return (
    <Modal theme={t} isOpen={isOpen} onClose={onClose} onOk={onClose}
      title="Оформление и тема" okText="Готово" showCancel={false}
      width={580} columns={1} rows={1} fields={fields} />
  );
}