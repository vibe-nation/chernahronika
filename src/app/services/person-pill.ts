import { ageAt } from './utils';
import { PersonPhoto, initialsOf, personByExactName, personByName } from './person-photo';

/** A tagged person as rendered in a name pill: portrait when we have one, initials otherwise. */
export interface PersonPill {
  name: string;
  /** A victim's nickname, written after the name: „Михаил Михов – Мишо Бирата“ —
      also on a tagged person who is a victim in another event. */
  nickname?: string;
  photo?: string;
  initials: string;
  /** The person's age at `atDate`, when both their date of birth and `atDate` are known. */
  age?: number;
}

/** @param atDate When given together with a known date of birth, the pill carries the person's age at that date. */
export function toPersonPill(name: string, people: readonly PersonPhoto[], atDate?: string): PersonPill {
  return pillOf(name, personByName(name, people), atDate);
}

export function toPersonPills(names: readonly string[], people: readonly PersonPhoto[], atDate?: string): PersonPill[] {
  return names.map((name) => toPersonPill(name, people, atDate));
}

/**
 * Pills for an event's `victims`. A victim's name is written out in full and is
 * mostly not an office-holder's, so only an exact match lends it a portrait: the
 * loose matcher of {@link toPersonPill} finds a name anywhere inside another and
 * would give the 1994 victim „Цветан Цветанов Георгиев“ the face of the minister
 * Цветан Цветанов.
 */
export function toVictimPills(
  names: readonly string[],
  people: readonly PersonPhoto[],
  atDate?: string,
  nicknames?: Readonly<Record<string, string>>
): PersonPill[] {
  return names.map((name) => {
    const pill = pillOf(name, personByExactName(name, people), atDate);
    const nickname = nicknames?.[name];
    return nickname ? { ...pill, nickname } : pill;
  });
}

/**
 * An event's pills: whom it happened to first, then the tagged office-holders
 * not already among them — what the detail card and the hover tooltips show.
 * The title names the victim too, but a face is what places the event.
 */
export function eventPills(
  victims: readonly string[],
  persons: readonly string[],
  people: readonly PersonPhoto[],
  atDate?: string,
  nicknames?: Readonly<Record<string, string>>
): PersonPill[] {
  const victimNames = [...new Set(victims)];
  const others = [...new Set(persons)].filter((name) => !victimNames.includes(name));
  const tagged = toPersonPills(others, people, atDate).map((pill) => (nicknames?.[pill.name] ? { ...pill, nickname: nicknames[pill.name] } : pill));
  return [...toVictimPills(victimNames, people, atDate, nicknames), ...tagged];
}

function pillOf(name: string, match: PersonPhoto | undefined, atDate?: string): PersonPill {
  return {
    name,
    photo: match?.photo,
    initials: initialsOf(name),
    age: match?.dateOfBirth && atDate ? ageAt(match.dateOfBirth, atDate) : undefined,
  };
}

/**
 * The same pill `<app-person-pill>` renders, as an html string.
 *
 * The echarts tooltip is written into the dom with `innerHTML`, so it cannot host an
 * Angular component; it borrows the global `.person-pill` styles instead — which is why
 * those live in `styles.scss` and not in a component stylesheet. Built through the dom
 * rather than by concatenation so names and file paths are escaped for us.
 */
/* One scratch document for every call rather than a new one each time: making
   a document is the dearest step of building the pills, and the chart
   tooltip builds them on every hover. Having no browsing context, it fetches
   no images for the `<img>` elements made in it. */
let scratch: Document | null = null;
function scratchDocument(): Document {
  return (scratch ??= document.implementation.createHTMLDocument(''));
}

export function personPillsHtml(pills: readonly PersonPill[]): string {
  const doc = scratchDocument();
  const root = doc.createElement('div');

  for (const pill of pills) {
    const wrapper = doc.createElement('span');
    wrapper.className = 'person-pill';

    if (pill.photo) {
      const img = doc.createElement('img');
      img.className = 'person-pill-avatar';
      img.setAttribute('src', pill.photo);
      img.setAttribute('alt', '');
      img.setAttribute('aria-hidden', 'true');
      wrapper.append(img);
    } else {
      const initials = doc.createElement('span');
      initials.className = 'person-pill-avatar person-pill-avatar--initials';
      initials.setAttribute('aria-hidden', 'true');
      initials.textContent = pill.initials;
      wrapper.append(initials);
    }

    const name = doc.createElement('span');
    name.className = 'person-pill-name';
    name.textContent = pill.name;
    if (pill.nickname) {
      const nickname = doc.createElement('span');
      nickname.className = 'person-pill-nickname';
      nickname.textContent = ` – ${pill.nickname}`;
      name.append(nickname);
    }
    wrapper.append(name);

    if (pill.age !== undefined) {
      const age = doc.createElement('span');
      age.className = 'person-pill-age';
      age.textContent = `${pill.age} г.`;
      wrapper.append(age);
    }

    root.append(wrapper);
  }

  return root.innerHTML;
}
