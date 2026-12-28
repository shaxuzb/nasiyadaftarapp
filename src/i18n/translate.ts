import {
  DEFAULT_LOCALE,
  DeepKeys,
  Locale,
  TranslateParams,
  TranslationTree,
} from "./types";
import { uzTranslations } from "./translations/uz";

export type TranslateKey = DeepKeys<typeof uzTranslations>;
export type Translate = (
  key: TranslateKey,
  params?: TranslateParams,
) => string;

/**
 * Every language, complete: each file is typed against the Uzbek one, so none
 * can miss a key. Uzbek is always loaded (it is the fallback); the others are
 * read the first time they are chosen, so the app does not build all eight
 * dictionaries as it starts.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const LOADERS: Readonly<Record<Locale, () => TranslationTree>> = {
  uz: () => uzTranslations,
  ru: () => require("./translations/ru").ruTranslations,
  en: () => require("./translations/en").enTranslations,
  kk: () => require("./translations/kk").kkTranslations,
  tg: () => require("./translations/tg").tgTranslations,
  ky: () => require("./translations/ky").kyTranslations,
  tr: () => require("./translations/tr").trTranslations,
  tk: () => require("./translations/tk").tkTranslations,
};
/* eslint-enable @typescript-eslint/no-require-imports */
const loaded = new Map<Locale, TranslationTree>();

function dictionaryFor(locale: Locale): TranslationTree {
  let dictionary = loaded.get(locale);
  if (!dictionary) {
    dictionary = LOADERS[locale]?.() ?? uzTranslations;
    loaded.set(locale, dictionary);
  }
  return dictionary;
}

export const SUPPORTED_LOCALES = Object.keys(LOADERS) as readonly Locale[];

export function isSupportedLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    SUPPORTED_LOCALES.includes(value as Locale)
  );
}

function getValue(dictionary: TranslationTree, key: string): string | undefined {
  const value = key.split(".").reduce<unknown>((current, part) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[part];
  }, dictionary);

  return typeof value === "string" ? value : undefined;
}

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;

  return template.replace(/\{([\w.]+)\}/g, (token, name: string) => {
    const value = params[name];
    return value === null || value === undefined ? token : String(value);
  });
}

export function createTranslator(locale: Locale): Translate {
  const dictionary = isSupportedLocale(locale) ? dictionaryFor(locale) : uzTranslations;

  return (key, params) => {
    const value =
      getValue(dictionary, key) ??
      getValue(uzTranslations, key) ??
      (typeof __DEV__ !== "undefined" && __DEV__
        ? `[missing:${key}]`
        : key);

    return interpolate(value, params);
  };
}

export { DEFAULT_LOCALE };
