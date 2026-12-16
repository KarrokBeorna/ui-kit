// ThemePickerModal.tsx — модальное окно выбора темы с превью палитр
// и переключателями оформления: новогодняя шапка (гирлянда + шапка Деда
// Мороза) и анимированный фон. Переключатели действуют мгновенно.
import { useMemo } from 'react';
import Modal, { type ModalField } from './Modal';
import Checkbox from './Checkbox';
import { themes, type Theme, type ThemeName } from '../themes/theme';
import { useResponsive } from '../context/AppContext';
import { useDecor } from '../decor';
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

/** Выбор темы + переключатели украшений. */
export default function ThemePickerModal({ isOpen, onClose, theme, onThemeChange }: ThemePickerModalProps) {
  const t = themes[theme];
  const { isMobile } = useResponsive();
  const { festiveHeader, themeBackground, setFestiveHeader, setThemeBackground } = useDecor();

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
            label="Анимированный фон страниц"
            description={`Сцена текущей темы: ${BACKGROUND_SCENE_LABELS[theme]}`} />
        </div>
        <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>
          При системной настройке «уменьшить движение» фон показывается статичным
          кадром, а гирлянда горит без мигания. Настройки сохраняются в браузере.
        </div>
      </div>
    ),
  }], [t, theme, isMobile, festiveHeader, themeBackground, setFestiveHeader, setThemeBackground, onThemeChange]);

  return (
    <Modal theme={t} isOpen={isOpen} onClose={onClose} onOk={onClose}
      title="Оформление и тема" okText="Готово" showCancel={false}
      width={560} columns={1} rows={1} fields={fields} />
  );
}