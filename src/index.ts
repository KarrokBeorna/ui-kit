// index.ts — UI Kit
// index.ts — публичный API UI Kit.
//
// ИЗМЕНЕНИЯ (инфраструктура в модуле + оформление):
//  • ./context/AppContext: createAppModule получил feedback, sessionTracking,
//    aclRegistry, sso, settingsStorage/settingsEndpoint/settingsDebounceMs,
//    storageSchemas, themeMeta и готовый роут SsoCallbackRoute. Типы опций
//    экспортированы (SettingsStorageMode / SessionTrackingOptions /
//    AclRegistryOptions / SsoModuleOptions).
//  • ./settingsSync: useSettingsBridge — гидратация настроек профиля при входе
//    и дебаунс-запись изменений (GET/PUT /api/me/settings).
//  • ./storage: версионирование и миграции ключей (registerStorageSchema /
//    registerStorageSchemas / storageSchemaFor / removeStoredKey + StorageSchema).
//  • ./tableGlass: useTableGlass / glassSolid — «стеклянная» палитра таблицы,
//    чтобы сервисные панели совпадали с ней по прозрачности.
//  • ./styles/global: setThemeMetaDefaults + ThemeMetaOptions — адресная строка
//    мобильного браузера и favicon в палитре активной темы.
//  • ./components/Feedback: useToastSafe (тосты без обязательного провайдера);
//    повторное вложение FeedbackProvider больше не плодит слои уведомлений.
//  • ./decor + ./components/festive + ThemeBackground + ThemePickerModal:
//    новогодняя гирлянда и шапка Деда Мороза, анимированный фон по теме
//    (снег/звёзды и планеты/неон и эквалайзер/кибер-город/листопад и лес/пляж),
//    прозрачность таблиц и единая модалка «Оформление и тема».
//
// Ранее: SSO (useSsoProviders / SsoButtons / SsoCallbackPage), Excel-выделение
// таблиц, usePersistentFilters, excel-хелперы, темы forest/beach, хелперы цвета,
// ключи хранилища, useMutation. Базовые стили инжектятся провайдерами.

/* Поля */
export { default as CustomInput } from './components/CustomInput';
export type { CustomInputProps, CustomInputType } from './components/CustomInput';
export { default as CustomSelect } from './components/CustomSelect';
export type { CustomSelectProps, SelectOption } from './components/CustomSelect';
export { default as CustomSuggest } from './components/CustomSuggest';
export type { CustomSuggestProps } from './components/CustomSuggest';
export { default as Checkbox } from './components/Checkbox';
export type { CheckboxProps } from './components/Checkbox';
export { default as RadioGroup } from './components/RadioGroup';
export type { RadioGroupProps, RadioOption } from './components/RadioGroup';
export { default as RangeSlider } from './components/RangeSlider';
export type { RangeSliderProps } from './components/RangeSlider';
export { default as FileSelector } from './components/FileSelector';
export type { FileSelectorProps } from './components/FileSelector';
export { default as Button } from './components/Button';
export type { ButtonProps } from './components/Button';
export { default as Badge } from './components/Badge';
export type { BadgeProps } from './components/Badge';

/* Данные */
export { default as Table, MobileCardList, ActionsColumn, useSort } from './components/Table';
export type {
  Column, TableProps, MobileCardListProps, MobileCardField, ActionsColumnOptions,
  ActionKind, SortState, SortDirection, StripeMode,
} from './components/Table';
export { default as DataTable, usePagedData } from './components/DataTable';
export type { DataTableProps } from './components/DataTable';
export { Pagination } from './components/Pagination';
export type { PaginationProps, PaginationSelectionInfo } from './components/Pagination';
export { default as DirectoryTree } from './components/DirectoryTree';
export type { DirectoryTreeProps, DirectoryApi, DirectoryItem } from './components/DirectoryTree';
export { default as Calendar } from './components/Calendar';
export type { CalendarProps, TemplateOption, ShiftOption, CalendarAssignment } from './components/Calendar';
export { FilterBar } from './components/FilterBar';
export type { FilterBarProps, FilterItem } from './components/FilterBar';

/* Excel-выделение таблиц (Desktop) */
export {
  useTableSelection, computeSelectionStats, selectionToTsv,
  copyTextToClipboard, cellKey, columnLetter,
} from './tableSelection';
export type { TableSelectionApi, TableSelectionState, SelectionStats } from './tableSelection';

/* Персистентные фильтры страниц */
export { usePersistentFilters } from './filters';
export type { UsePersistentFiltersOptions } from './filters';

/* Каркас */
export {
  Header, ThemeSwitcher, LayoutToggle, MobileMenuButton, MOBILE_HEADER_MIN,
} from './components/Header';
export type {
  HeaderProps, HeaderNavTab, HeaderNavTabChild, ThemeSwitcherProps, LayoutToggleProps, LayoutMode,
} from './components/Header';
export { PageLayout } from './components/PageLayout';
export type { PageLayoutProps, FooterConfig } from './components/PageLayout';
export * from './components/Nav';
export { Menu } from './components/Menu';
export type { MenuProps, MenuTab } from './components/Menu';
export { default as Modal } from './components/Modal';
export type { ModalProps, ModalField } from './components/Modal';
export { AuthPage } from './components/AuthPage';
export type { AuthPageProps } from './components/AuthPage';

/* Оформление: настройки, украшения, анимированный фон, модалка темы */
export { useDecor, TABLE_TRANSPARENCY_MAX } from './decor';
export type { DecorState, DecorApi } from './decor';
export { SantaHat, Garland, PaletteGlyph } from './components/festive';
export type { SantaHatProps, GarlandProps } from './components/festive';
export { default as ThemeBackground, BACKGROUND_SCENE_LABELS } from './components/ThemeBackground';
export type { ThemeBackgroundProps } from './components/ThemeBackground';
export { ThemeBackgroundScope, useThemeBackgroundScope } from './themeBackgroundScope';
export type { ThemeBackgroundScopeValue, ThemeBackgroundScopeProps } from './themeBackgroundScope';
export { default as ThemePickerModal } from './components/ThemePickerModal';
export type { ThemePickerModalProps } from './components/ThemePickerModal';
export { useTableGlass, glassSolid } from './tableGlass';

/* Вход через внешнего провайдера (Keycloak / любой OIDC) */
export {
  useSsoProviders, SsoLoginButton, SsoButtons, SsoCallbackPage,
  normalizeSsoProviders, ssoLoginUrl, ssoFullLogout, safeReturnTo,
} from './sso';
export type {
  SsoProvider, AuthProvidersResponse, SsoUserLike, UseSsoProvidersOptions,
  SsoLoginButtonProps, SsoButtonsProps, SsoCallbackPageProps,
} from './sso';

export { default as StatCard } from './components/StatCard';
export type { StatCardProps } from './components/StatCard';
export { default as LoadingOverlay } from './components/LoadingOverlay';
export type { LoadingOverlayProps } from './components/LoadingOverlay';
export { FeedbackProvider, useToast, useToastSafe, useConfirm } from './components/Feedback';
export type { ToastApi, ToastOptions, ConfirmOptions } from './components/Feedback';
export { default as PhotoViewerModal } from './components/PhotoViewerModal';
export type { PhotoViewerModalProps, ViewerPhoto } from './components/PhotoViewerModal';

/* Диаграммы */
export { PieChart } from './components/charts/PieChart';
export type { PieChartProps, PieDataItem, PieChartMargin } from './components/charts/PieChart';
export { Histogram } from './components/charts/Histogram';
export type { HistogramProps, HistogramDataItem } from './components/charts/Histogram';

/* Ролевая модель */
export {
  AclProvider, useAcl, useAclResources, useAclResource, registerResource,
  canView, canEdit, Acl,
} from './acl';
export type { AclKind, AclResource, AclGrants, AclUser, AclProviderProps, AclProps } from './acl';

/* Контекст приложения */
export {
  AppProvider, useResponsive, useMediaQuery, usePersistentState,
  createAppModule, setting, oneOf,
} from './context/AppContext';
export type {
  AppProviderProps, ResponsiveConfig, ResponsiveValue,
  BaseUser, AuthEndpoints, AuthContextType, BaseUIState,
  AppContextType, AppModuleOptions, ModuleProviderProps, ProfileModalProps,
  SettingDef, SettingsSchema, SettingValues, SettingSetters,
  UsePersistentStateOptions, BoundPageLayoutProps,
  SettingsStorageMode, SessionTrackingOptions, AclRegistryOptions, SsoModuleOptions,
} from './context/AppContext';

/* Настройки профиля на сервере (гидратация + дебаунс-запись) */
export { useSettingsBridge } from './settingsSync';
export type { SettingsBridgeOptions, SettingsBridgeResult } from './settingsSync';

/* Хуки */
export {
  useFetch, useModalForm, useAutoRefresh, isOverlayOpen, useAutofocus,
  useDebouncedValue, useResizeObserver, useBodyScrollLock, useStyleTag,
  useIsoLayoutEffect, watchLayout,
  useScrollGuard, useFullscreen, useHistoryBackClose, useOverlayLayer,
  OVERLAY_BASE_Z, OVERLAY_Z_STEP,
  useHttpClient,
  describeFetchError, describeFetchErrorAsync, setFetchErrorHandler,
  useMutation, useDebouncedCallback, usePageVisibility,
} from './hooks';
export type {
  UseFetchOptions, UseFetchResult, UseAutoRefreshOptions, UseAutofocusOptions,
  ScrollGuardResult, UseFullscreenResult, FetchErrorInfo, OverlayLayer,
  UseMutationOptions, UseMutationResult, MutationRunResult, MutationCancelReason,
} from './hooks';

/* Утилиты, поиск, базовые стили и оболочка браузера */
export * from './utils';
export * from './highlight';
export { useGlobalStyles, setThemeMetaDefaults, GLOBAL_CSS, GLOBAL_STYLE_ID } from './styles/global';
export type { ThemeMetaOptions } from './styles/global';

/* Excel: сборка и стилизация .xlsx (без зависимости от exceljs) */
export {
  EXCEL_BORDER, styleExcelHeader, styleExcelBody, styleExcelCell,
  cellText, downloadXlsx, fileTimestamp, sanitizeFileName,
} from './excel';
export type {
  ExcelBorderStyle, ExcelBorderSide, ExcelBorders,
  ExcelCellLike, ExcelRowLike, ExcelColumnLike, ExcelWorksheetLike, ExcelWorkbookLike,
  ExcelCellStyleOptions, ExcelCellColumn,
} from './excel';

/* Хранилище: ключи, версии и миграции настроек таблиц и фильтров */
export {
  TABLE_COLUMNS_PREFIX, TABLE_MOBILE_FIELDS_PREFIX, FILTERS_PREFIX,
  tableColumnsKey, tableMobileFieldsKey, filtersKey,
  hasBrowserStorage, readStoredJson, writeStoredJson, removeStoredKey,
  registerStorageSchema, registerStorageSchemas, storageSchemaFor,
} from './storage';
export type { StorageSchema } from './storage';

/* Иконки и темы */
export * from './components/icons';
export * from './components/iconsExtra';
export { themes, colorScheme, readableOn } from './themes/theme';
export type { Theme, ThemeName } from './themes/theme';
export {
  parseColor, withAlpha, mixColors, colorLuminance, readableTextOn, contrastRatio,
} from './themes/color';
export type { RGBA } from './themes/color';