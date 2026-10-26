import { Source } from './source';

export type DateRange = [string, string | null];

export interface MagnitskyItem {
  name: string;
  value: DateRange;
  comment?: string;
  sources: Source[];
}

export interface PartyAffiliation {
  name: string;
  /** Path to a logo under `public/assets/`, relative to the app base href. */
  logo: string;
  /** Where `logo` came from — the licence on these images requires attribution. */
  logoSource?: string;
}

export interface MagnitskyPerson {
  name: string;
  fullName: string;
  /** ISO `YYYY-MM-DD`; see `dateOfBirthSources` for the citation. */
  dateOfBirth?: string;
  /** Path to a portrait under `public/assets/`, relative to the app base href. */
  photo?: string;
  /** Where `photo` came from — the licence on these images requires attribution. */
  photoSource?: string;
  /** Parties the person held elected/appointed office under, shown next to the portrait. */
  parties?: PartyAffiliation[];
  /** Extra spellings (transliterations) used to find the name inside document text. */
  aliases?: string[];
  items: MagnitskyItem[];
}
