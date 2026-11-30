// FileSelector.tsx - UI Kit
// FileSelector.tsx — drag&drop зона выбора файлов со списком и валидацией.
//
// ИЗМЕНЕНИЯ:
//  • Валидация ПО КАЖДОМУ файлу: один большой/неподходящий файл больше не
//    отклоняет всю пачку — годные добавляются, отклонённые перечисляются
//    по именам с причиной (до 3 строк, дальше «и ещё N»).
//  • accept проверяется и при drag&drop (нативный фильтр диалога на drop
//    не действует): MIME, маска 'image/*' и расширения '.pdf'.
//  • Дедупликация по имени + размеру + lastModified — один и тот же файл
//    не попадает в список дважды.
//  • Ключи списка — устойчивый отпечаток файла, а не индекс.
//  • Сводка «файлов / общий размер» под списком.
import { useMemo, useRef, useState } from 'react';
import type { Theme } from '../themes/theme';
import { IcoFile, IcoX } from './icons';
import { IconActionButton } from './field';

export interface FileSelectorProps {
  /** Заголовок зоны. */
  label: string;
  /** Тема оформления. */
  theme: Theme;
  /** Accept-фильтр (например '.pdf,image/*'). Проверяется и при drag&drop. */
  accept?: string;
  /** Разрешить несколько файлов. */
  multiple?: boolean;
  /** Лимит размера одного файла, МБ. */
  maxSizeMb?: number;
  /** Колбэк со всем текущим списком файлов. */
  onFiles?: (files: File[]) => void;
  /** Внешняя ошибка. */
  error?: string;
  /** Блокировка. */
  disabled?: boolean;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

/** Отпечаток файла для дедупликации и ключей списка. */
const fileKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

/** MIME по расширению — для источников, не проставляющих File.type. */
const EXT_MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', pdf: 'application/pdf',
};

const extensionOf = (name: string) => {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
};

/** Совпадение с accept: '.ext', 'image/*' или точный MIME. */
function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true;
  const tokens = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;

  const name = file.name.toLowerCase();
  const type = (file.type || EXT_MIME[extensionOf(name)] || '').toLowerCase();

  return tokens.some((token) => {
    if (token.startsWith('.')) return name.endsWith(token);
    if (token.endsWith('/*')) return !!type && type.startsWith(token.slice(0, -1));
    // Тип неизвестен — проверить нечем, не отклоняем годный файл.
    return !type || type === token;
  });
}

interface Rejected { file: File; reason: string }

/** Зона загрузки файлов: клик, drag&drop, клавиатура; список с удалением. */
export default function FileSelector({
  label, theme: t, accept, multiple = false, maxSizeMb, onFiles,
  error: externalError, disabled = false,
}: FileSelectorProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const error = externalError || validationError;
  const totalSize = useMemo(() => files.reduce((sum, f) => sum + f.size, 0), [files]);

  const processFiles = (incoming: FileList | File[] | null) => {
    if (disabled || !incoming) return;
    const arr = Array.from(incoming);
    if (arr.length === 0) return;

    const limit = maxSizeMb ? maxSizeMb * 1024 * 1024 : null;
    const accepted: File[] = [];
    const rejected: Rejected[] = [];
    const seen = new Set(multiple ? files.map(fileKey) : []);

    for (const file of arr) {
      if (!matchesAccept(file, accept)) {
        rejected.push({ file, reason: 'неподходящий формат' });
        continue;
      }
      if (limit !== null && file.size > limit) {
        rejected.push({ file, reason: `больше ${maxSizeMb} МБ (${formatSize(file.size)})` });
        continue;
      }
      const key = fileKey(file);
      if (seen.has(key)) {
        rejected.push({ file, reason: 'уже добавлен' });
        continue;
      }
      seen.add(key);
      accepted.push(file);
      if (!multiple) break; // одиночный режим — берём первый годный
    }

    if (rejected.length > 0) {
      const shown = rejected.slice(0, 3).map((r) => `«${r.file.name}» — ${r.reason}`);
      const rest = rejected.length - shown.length;
      setValidationError(shown.join('; ') + (rest > 0 ? `; и ещё ${rest}` : ''));
    } else {
      setValidationError('');
    }

    if (accepted.length === 0) return;

    const next = multiple ? [...files, ...accepted] : accepted.slice(0, 1);
    setFiles(next);
    onFiles?.(next);
  };

  const removeFile = (index: number) => {
    if (disabled) return;
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    setValidationError('');
    onFiles?.(next);
  };

  const openDialog = () => { if (!disabled) inputRef.current?.click(); };

  return (
    <div style={{ width: '100%', opacity: disabled ? 0.5 : 1 }}>
      <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em', color: t.placeholder, marginBottom: 10 }}>
        {label}
      </div>

      <div
        role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
        aria-label={`${label}: загрузить файл`}
        onClick={openDialog}
        onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDialog(); } }}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onDragOver={(e) => { if (!disabled) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={() => { if (!disabled) setDragging(false); }}
        onDrop={(e) => { if (!disabled) { e.preventDefault(); setDragging(false); processFiles(e.dataTransfer.files); } }}
        style={{
          border: `1.5px dashed ${error ? t.danger : dragging ? t.accent : t.border}`,
          borderRadius: 12, padding: '28px 20px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
          cursor: disabled ? 'not-allowed' : 'pointer',
          background: dragging ? `color-mix(in srgb, ${t.accent} 5%, transparent)` : t.bg,
          transition: 'border-color 0.2s ease, background 0.2s ease',
          pointerEvents: disabled ? 'none' : 'auto', touchAction: 'manipulation',
          outline: 'none', boxShadow: focused ? `0 0 0 3px ${t.accentGlow}` : 'none',
        }}
      >
        <div style={{
          width: 44, height: 44, borderRadius: 12,
          background: `color-mix(in srgb, ${t.accent} 10%, transparent)`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.accent,
        }}>
          <IcoFile type="file" s={22} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 14, color: t.text, fontWeight: 500 }}>
            Перетащите файл{multiple ? 'ы' : ''} или <span style={{ color: t.accent }}>выберите</span>
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: t.placeholder }}>
            {accept ? accept.replace(/,/g, ', ') : 'Любой формат'}{maxSizeMb ? ` · до ${maxSizeMb} МБ` : ''}
          </p>
        </div>
        <input
          ref={inputRef} type="file" accept={accept} multiple={multiple} disabled={disabled}
          style={{ display: 'none' }}
          onChange={(e) => { processFiles(e.target.files); e.target.value = ''; }}
        />
      </div>

      {files.length > 0 && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {files.map((f, i) => (
            <div key={fileKey(f)} style={{
              display: 'flex', alignItems: 'center', gap: 10, background: t.bg,
              border: `1px solid ${t.border}`, borderRadius: 8, padding: '8px 12px',
            }}>
              <div style={{ color: t.accent, flexShrink: 0 }}>
                <IcoFile type={f.type.startsWith('image/') ? 'image' : f.type === 'application/pdf' ? 'pdf' : 'file'} s={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div title={f.name} style={{ fontSize: 13, color: t.text, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.name}
                </div>
                <div style={{ fontSize: 11, color: t.placeholder }}>{formatSize(f.size)}</div>
              </div>
              <IconActionButton onClick={() => removeFile(i)} t={t} disabled={disabled} ariaLabel={`Удалить ${f.name}`}>
                <IcoX s={14} />
              </IconActionButton>
            </div>
          ))}
          <div style={{ fontSize: 11, color: t.placeholder, textAlign: 'right' }}>
            Файлов: {files.length} · {formatSize(totalSize)}
          </div>
        </div>
      )}

      {error && <p style={{ margin: '6px 0 0 0', fontSize: 12, color: t.danger, lineHeight: 1.5 }}>{error}</p>}
    </div>
  );
}