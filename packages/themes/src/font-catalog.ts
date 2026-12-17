/**
 * Single catalog of self-hosted woff2 font files and metadata.
 * `FontSlug` is derived directly from `THEME_FONTS` keys to avoid duplicate unions.
 */

/** Latin unicode-range subset used across all self-hosted theme fonts. */
export const LATIN_UNICODE_RANGE =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";

/** Default public URL prefix where apps serve woff2 files. */
export const FONT_BASE_PATH = "/fonts";

interface ThemeFontFileSpec {
  readonly family: string;
  /** Relative path inside `packages/themes/fonts`. */
  readonly file: string;
  /** Variable font weight range. */
  readonly weight: string;
  readonly style: "normal";
  readonly unicodeRange: string;
  readonly license: "OFL-1.1";
  /** License file path inside `packages/themes/fonts`. */
  readonly licenseFile: string;
  readonly copyright: string;
  readonly source: string;
}

const FONT_SPECS = {
  fraunces: {
    family: "Fraunces",
    file: "fraunces-latin.woff2",
    weight: "100 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/fraunces-OFL.txt",
    copyright: "Copyright 2018 The Fraunces Project Authors",
    source: "https://fonts.google.com/specimen/Fraunces",
  },
  figtree: {
    family: "Figtree",
    file: "figtree-latin.woff2",
    weight: "300 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/figtree-OFL.txt",
    copyright: "Copyright 2022 The Figtree Project Authors",
    source: "https://fonts.google.com/specimen/Figtree",
  },
  overpass: {
    family: "Overpass",
    file: "overpass-latin.woff2",
    weight: "400 700",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/overpass-OFL.txt",
    copyright: "Copyright 2021 The Overpass Project Authors (https://github.com/RedHatOfficial/Overpass)",
    source: "https://fonts.google.com/specimen/Overpass",
  },
  "azeret-mono": {
    family: "Azeret Mono",
    file: "azeret-mono-latin.woff2",
    weight: "400 500",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/azeret-mono-OFL.txt",
    copyright: "Copyright 2021 The Azeret Project Authors (https://github.com/displaay/azeret)",
    source: "https://fonts.google.com/specimen/Azeret+Mono",
  },
  "cormorant-garamond": {
    family: "Cormorant Garamond",
    file: "cormorant-garamond-latin.woff2",
    weight: "300 700",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/cormorant-garamond-OFL.txt",
    copyright: "Copyright 2015 the Cormorant Project Authors",
    source: "https://fonts.google.com/specimen/Cormorant+Garamond",
  },
  inter: {
    family: "Inter",
    file: "inter-latin.woff2",
    weight: "100 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/inter-OFL.txt",
    copyright: "Copyright 2020 The Inter Project Authors",
    source: "https://fonts.google.com/specimen/Inter",
  },
  "playfair-display": {
    family: "Playfair Display",
    file: "playfair-display-latin.woff2",
    weight: "400 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/playfair-display-OFL.txt",
    copyright: "Copyright 2017 The Playfair Display Project Authors",
    source: "https://fonts.google.com/specimen/Playfair+Display",
  },
  raleway: {
    family: "Raleway",
    file: "raleway-latin.woff2",
    weight: "400 700",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/raleway-OFL.txt",
    copyright: "Copyright 2010 The Raleway Project Authors (impallari@gmail.com)",
    source: "https://fonts.google.com/specimen/Raleway",
  },
  "spline-sans-mono": {
    family: "Spline Sans Mono",
    file: "spline-sans-mono-latin.woff2",
    weight: "400 500",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/spline-sans-mono-OFL.txt",
    copyright: "Copyright 2022 The Spline Sans Mono Project Authors (https://github.com/SorkinType/SplineSansMono)",
    source: "https://fonts.google.com/specimen/Spline+Sans+Mono",
  },
  fredoka: {
    family: "Fredoka",
    file: "fredoka-latin.woff2",
    weight: "300 700",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/fredoka-OFL.txt",
    copyright: "Copyright 2016 The Fredoka Project Authors",
    source: "https://fonts.google.com/specimen/Fredoka",
  },
  nunito: {
    family: "Nunito",
    file: "nunito-latin.woff2",
    weight: "200 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/nunito-OFL.txt",
    copyright: "Copyright 2014 The Nunito Project Authors",
    source: "https://fonts.google.com/specimen/Nunito",
  },
  outfit: {
    family: "Outfit",
    file: "outfit-latin.woff2",
    weight: "100 900",
    style: "normal",
    unicodeRange: LATIN_UNICODE_RANGE,
    license: "OFL-1.1",
    licenseFile: "licenses/outfit-OFL.txt",
    copyright: "Copyright 2021 The Outfit Project Authors",
    source: "https://fonts.google.com/specimen/Outfit",
  },
} as const satisfies Record<string, ThemeFontFileSpec>;

export type FontSlug = keyof typeof FONT_SPECS;

export interface ThemeFontFile extends ThemeFontFileSpec {
  readonly slug: FontSlug;
}

export const THEME_FONTS = Object.fromEntries(
  (Object.keys(FONT_SPECS) as FontSlug[]).map((slug) => [
    slug,
    { slug, ...FONT_SPECS[slug] },
  ]),
) as Record<FontSlug, ThemeFontFile>;
