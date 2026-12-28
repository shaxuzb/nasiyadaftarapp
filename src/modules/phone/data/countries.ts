import countryNames, { type LocaleData } from "i18n-iso-countries";
import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";

import type { Locale } from "../../../i18n/types";
import { flagOf } from "../utils/phoneNumber";
import { localeTag } from "../../../i18n/formatters";

// The app's languages (English also for searching, "Uzbekistan"). Each list of
// names is read the first time it is needed, not as the app starts.
/* eslint-disable @typescript-eslint/no-require-imports */
const NAME_LISTS: Readonly<Record<Locale, () => LocaleData>> = {
  en: () => require("i18n-iso-countries/langs/en.json"),
  ru: () => require("i18n-iso-countries/langs/ru.json"),
  uz: () => require("i18n-iso-countries/langs/uz.json"),
  kk: () => require("i18n-iso-countries/langs/kk.json"),
  ky: () => require("i18n-iso-countries/langs/ky.json"),
  tg: () => require("i18n-iso-countries/langs/tg.json"),
  tk: () => require("i18n-iso-countries/langs/tk.json"),
  tr: () => require("i18n-iso-countries/langs/tr.json"),
};
/* eslint-enable @typescript-eslint/no-require-imports */
const registered = new Set<Locale>();

function ensureNames(locale: Locale) {
  for (const language of [locale, "en"] as const) {
    if (registered.has(language) || !NAME_LISTS[language]) continue;
    countryNames.registerLocale(NAME_LISTS[language]());
    registered.add(language);
  }
}

export interface PhoneCountry {
  code: CountryCode;
  name: string;
  /** "+998" */
  callingCode: string;
  flag: string;
  /** Lower-cased name, English name, code and calling code, for searching. */
  searchText: string;
}

/** Shown first, before the rest in alphabetical order: where most of the
 * app's customers and their customers are. */
export const POPULAR_PHONE_COUNTRIES: readonly CountryCode[] = [
  "UZ", "RU", "KZ", "KG", "TJ", "TM", "TR", "US",
];

const cache = new Map<Locale, readonly PhoneCountry[]>();

export function getCountryName(code: CountryCode, locale: Locale): string {
  ensureNames(locale);
  return countryNames.getName(code, locale) ?? countryNames.getName(code, "en") ?? code;
}

/**
 * Every country with a calling code, named in `locale`: the popular ones
 * first, then the rest alphabetically. Built once per language.
 */
export function getPhoneCountries(locale: Locale): readonly PhoneCountry[] {
  const cached = cache.get(locale);
  if (cached) return cached;

  const all = getCountries().map((code): PhoneCountry => {
    const name = getCountryName(code, locale);
    const callingCode = `+${getCountryCallingCode(code)}`;
    const englishName = countryNames.getName(code, "en") ?? "";
    return {
      code,
      name,
      callingCode,
      flag: flagOf(code),
      searchText: `${name} ${englishName} ${code} ${callingCode} ${callingCode.slice(1)}`.toLowerCase(),
    };
  });
  const collator = new Intl.Collator(localeTag(locale));
  const popular = POPULAR_PHONE_COUNTRIES.map((code) => all.find((country) => country.code === code))
    .filter((country): country is PhoneCountry => Boolean(country));
  const rest = all
    .filter((country) => !POPULAR_PHONE_COUNTRIES.includes(country.code))
    .sort((left, right) => collator.compare(left.name, right.name));

  const list = [...popular, ...rest];
  cache.set(locale, list);
  return list;
}

/** Countries whose name, code or calling code contains the query. */
export function searchPhoneCountries(
  countries: readonly PhoneCountry[],
  query: string,
): readonly PhoneCountry[] {
  const needle = query.trim().toLowerCase().replace(/^\+/, "");
  if (!needle) return countries;
  return countries.filter((country) => country.searchText.includes(needle));
}
