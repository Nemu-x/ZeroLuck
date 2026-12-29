import { createTranslate, type Locale, type Translate } from '@zeroluck/localization';
import { createContext, useContext } from 'react';

export interface I18n {
  readonly locale: Locale;
  readonly t: Translate;
}

export const I18nContext = createContext<I18n>({ locale: 'en', t: createTranslate('en') });
export const useI18n = (): I18n => useContext(I18nContext);
export const useT = (): Translate => useI18n().t;
