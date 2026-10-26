import { MagnitskyPerson, PartyAffiliation, PersonEntry } from '../models';

/** A sanctioned person that has a portrait, together with the pattern that finds their name in text. */
export interface PersonPhoto {
  /** Stable latin key, derived from the photo file name; also used as the css modifier. */
  key: string;
  name: string;
  photo: string;
  parties: PartyAffiliation[];
  matcher: RegExp;
  /** ISO `YYYY-MM-DD`, when known — only the sanctioned people carry this. */
  dateOfBirth?: string;
}

// `\b` is ascii-only in JS, which would break on Cyrillic — use letter/digit lookarounds instead.
const BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}])';
const BOUNDARY_AFTER = '(?![\\p{L}\\p{N}])';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function surname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? '';
}

/**
 * @param includeSurname Also match a bare surname. On for the sanctioned people, whose
 *   names have to be found inside running document text; off for the office-holder
 *   registry, where ~200 people share a handful of surnames and a wrong portrait would
 *   be worse than none.
 */
function buildMatcher(spellings: readonly (string | undefined)[], includeSurname: boolean): RegExp {
  const variants = new Set<string>();
  for (const spelling of spellings.filter((value): value is string => !!value)) {
    variants.add(spelling);
    if (includeSurname) variants.add(surname(spelling));
  }

  // Longest first so "Делян Славчев Пеевски" wins over the bare surname.
  const alternatives = [...variants]
    .filter((variant) => variant.length > 1)
    .sort((a, b) => b.length - a.length)
    .map((variant) => escapeRegExp(variant).replace(/\s+/g, '\\s+'));

  return new RegExp(`${BOUNDARY_BEFORE}(?:${alternatives.join('|')})${BOUNDARY_AFTER}`, 'giu');
}

function photoKey(photo: string): string {
  return photo.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
}

export function toPersonPhotos(people: readonly MagnitskyPerson[]): PersonPhoto[] {
  return people
    .filter((person): person is MagnitskyPerson & { photo: string } => !!person.photo)
    .map((person) => ({
      key: photoKey(person.photo),
      name: person.name,
      photo: person.photo,
      parties: person.parties ?? [],
      matcher: buildMatcher([person.fullName, person.name, ...(person.aliases ?? [])], true),
      dateOfBirth: person.dateOfBirth,
    }));
}

/**
 * The portrait roster for the index chart: the sanctioned people from `magnitsky.json`
 * plus the office-holders from `persons.json`.
 *
 * The sanctioned people come first and win on name collisions — they carry aliases,
 * party logos and surname matching that a bare registry entry does not, and the one
 * person listed in both files (Делян Пеевски) should keep the richer record.
 */
export function toPersonRoster(people: readonly MagnitskyPerson[], persons: readonly PersonEntry[]): PersonPhoto[] {
  const roster = toPersonPhotos(people);
  const covered = new Set(roster.map((person) => person.name));

  for (const entry of persons) {
    if (!entry.photo || covered.has(entry.name)) continue;
    covered.add(entry.name);
    roster.push({
      key: photoKey(entry.photo),
      name: entry.name,
      photo: entry.photo,
      parties: [],
      matcher: buildMatcher([entry.fullName, entry.name, ...(entry.aliases ?? [])], false),
    });
  }

  return roster;
}

/**
 * Resolves a bare person name (as carried by an event's `persons[]`) to a portrait.
 * Goes through the same matcher as the document highlighting, so a short name, a
 * full name or a transliteration all land on the same person.
 */
export function personByName(name: string, people: readonly PersonPhoto[]): PersonPhoto | undefined {
  const text = name.trim();
  if (!text) return undefined;
  return people.find((person) => {
    person.matcher.lastIndex = 0;
    return person.matcher.test(text);
  });
}

/**
 * Resolves a name that is known to be written out in full, as the office-holder names
 * in `roles.json` are.
 *
 * Deliberately not {@link personByName}: the sanctioned people also match on a bare
 * surname, so "Росен Желязков" would be captured by Илко Желязков, and both "Георги
 * Николов" and "Любомир Николов" by Александър Николов. Full names are unambiguous, so
 * nothing is gained by matching them loosely.
 */
export function personByExactName(name: string, people: readonly PersonPhoto[]): PersonPhoto | undefined {
  const text = exactNameKey(name);
  if (!text) return undefined;
  return people.find((person) => exactNameKey(person.name) === text);
}

/** The form two names are compared in by {@link personByExactName}: trimmed,
    single-spaced, lowercased for Bulgarian. */
export function exactNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('bg');
}

/** The roster keyed by {@link exactNameKey}. */
export type PersonIndex = ReadonlyMap<string, PersonPhoto>;

/**
 * The roster as a lookup, for a loop that resolves hundreds of names — the
 * bar builder, once per rebuild. `personByExactName` normalises every roster
 * entry on every call, and the Bulgarian-locale lowercasing is slow enough
 * that 370 bars against 330 names cost tens of milliseconds; this does each
 * entry once. The first entry wins a collision, as `find` does — the
 * sanctioned record over the registry's, see `toPersonRoster`.
 */
export function indexPeople(people: readonly PersonPhoto[]): PersonIndex {
  const index = new Map<string, PersonPhoto>();
  for (const person of people) {
    const key = exactNameKey(person.name);
    if (!index.has(key)) index.set(key, person);
  }
  return index;
}

/** Monogram shown in place of a portrait for people we have no photo of. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}
