import { Election, Source } from '../models';
import { stringToColor } from './chart/utils';

/** The one `roles.json` group whose bars are assemblies rather than people. */
export const PARLIAMENT_GROUP_NAME = 'Народно събрание';

/** Where izboren-den serves its `public/` folder — the snapshot's relative
 *  citations (`data/….txt`, the ЦИК screenshots) resolve against this. */
export const ELECTION_DATA_BASE = 'https://prizemjavane.github.io/izboren-den/data/election-day/';

/** `48-о НС` → 48. The Grand National Assembly (`VII ВНС`) has no ordinal in
 *  this numbering and no election in the snapshot, so it yields null. */
export function assemblyNumber(barName: string): number | null {
  const match = /^(\d+)-/.exec(barName);
  return match ? Number(match[1]) : null;
}

/** A `roles.json` item as this file sees it: the bar's name, and the election
 *  `attachElections` hangs on it. */
export interface ParliamentBar {
  name?: string;
  election?: Election;
}

interface RoleGroupLike {
  name?: string;
  items?: ParliamentBar[];
}

/** Hangs each election on the bar of the assembly it returned (`item.election`),
 *  so the bar builder can carry it into `content` for the tooltip and the card.
 *  Mutates the groups in place, like `adjustImpreciseOverlaps` before it; the
 *  groups arrive as parsed json, hence the loose input type. */
export function attachElections(groups: readonly unknown[], elections: readonly Election[]): void {
  const byAssembly = new Map(elections.map((election) => [election.assembly, election]));
  for (const group of groups as readonly RoleGroupLike[]) {
    if (group?.name !== PARLIAMENT_GROUP_NAME) continue;
    for (const item of group.items ?? []) {
      const assembly = assemblyNumber(item.name ?? '');
      const election = assembly === null ? undefined : byAssembly.get(assembly);
      if (election) item.election = election;
    }
  }
}

/* The hues izboren-den paints these parties in, keyed by the normaliser's alias
   so one entry covers every ballot name the party ran under. АПС is the one
   departure: izboren-den gives it the ДПС blue, but on a seat bar the two lists
   that split from ДПС in 2024 have to read as two blocks. Everyone else gets the
   deterministic name hash the chart already uses. */
const PARTY_COLORS: Record<string, string> = {
  БСП: '#df0000',
  ДПС: '#0060aa',
  'ДПС-Ново начало': '#0060aa',
  АПС: '#7fb2e5',
  СДС: '#003f8a',
  НДСВ: '#f7cb24',
  ГЕРБ: '#5789c4',
  ИТН: '#4bb7de',
  АТАКА: '#000000',
  'Продължаваме Промяната': '#0211c9',
  'ПРОДЪЛЖАВАМЕ ПРОМЯНАТА – ДЕМОКРАТИЧНА БЪЛГАРИЯ': '#530cb7',
  'ДЕМОКРАТИЧНА БЪЛГАРИЯ': '#1e3a5f',
  ВЪЗРАЖДАНЕ: '#1a5e1f',
};

export function partyColor(alias: string): string {
  return PARTY_COLORS[alias] ?? stringToColor(alias);
}

/** One seat-winning list, as the seat bar and the results table print it. */
export interface SeatRow {
  /** Short name — the normaliser's alias, or the ballot name when it has none. */
  alias: string;
  /** The ballot name, for the hover tip. */
  name: string;
  votes: number;
  percent: number;
  mandates: number;
  color: string;
  /** Fraction of the house, for the bar segment's width. */
  share: number;
}

/** Seats awarded in all — 240 for an ordinary assembly, but summed rather than
 *  assumed, so a snapshot ЦИК has not finished stays consistent with itself. */
export function totalSeats(election: Election): number {
  return election.metrics.parties.reduce((sum, party) => sum + (party.mandates ?? 0), 0);
}

export function seatRows(election: Election): SeatRow[] {
  const total = totalSeats(election);
  return election.metrics.parties
    .filter((party) => (party.mandates ?? 0) > 0)
    .sort((a, b) => b.mandates! - a.mandates! || b.votes - a.votes)
    .map((party) => {
      const alias = party.alias ?? party.name;
      return {
        alias,
        name: party.name,
        votes: party.votes,
        percent: party.percent,
        mandates: party.mandates!,
        color: partyColor(alias),
        share: total ? party.mandates! / total : 0,
      };
    });
}

/** The snapshot's citations in the card's `Source` shape. A relative path is a
 *  copy izboren-den keeps beside its data; it is served from that site. */
export function electionSources(election: Election, base = ELECTION_DATA_BASE): Source[] {
  return election.sources.map((source) => ({
    name: source.name,
    link: [/^https?:\/\//.test(source.url) ? source.url : base + source.url],
  }));
}

const VOTES_FORMAT = new Intl.NumberFormat('bg-BG', { useGrouping: true, maximumFractionDigits: 0 });
const PERCENT_FORMAT = new Intl.NumberFormat('bg-BG', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatVotes(votes: number): string {
  return VOTES_FORMAT.format(votes);
}

export function formatPercent(percent: number): string {
  return `${PERCENT_FORMAT.format(percent)} %`;
}

/**
 * The seat bar and the party list as an html string, for the chart tooltip.
 *
 * The tooltip is written with `innerHTML`, so it cannot host a component; like
 * the person pills it borrows global classes (`.election-seat*` in styles.scss),
 * and the detail card draws the same bar from the same classes in its template.
 * Built through the dom so party names are escaped for us.
 */
export function electionSeatsHtml(election: Election): string {
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  root.className = 'election-seats';

  const bar = doc.createElement('div');
  bar.className = 'election-seat-bar';
  const list = doc.createElement('ul');
  list.className = 'election-seat-list';

  for (const row of seatRows(election)) {
    const segment = doc.createElement('span');
    segment.className = 'election-seat';
    segment.style.width = `${(row.share * 100).toFixed(3)}%`;
    segment.style.background = row.color;
    segment.title = `${row.alias} — ${row.mandates}`;
    bar.append(segment);

    const item = doc.createElement('li');
    item.className = 'election-seat-row';
    const dot = doc.createElement('span');
    dot.className = 'election-seat-dot';
    dot.style.background = row.color;
    const alias = doc.createElement('span');
    alias.className = 'election-seat-alias';
    alias.textContent = row.alias;
    const mandates = doc.createElement('span');
    mandates.className = 'election-seat-mandates';
    mandates.textContent = String(row.mandates);
    const percent = doc.createElement('span');
    percent.className = 'election-seat-percent';
    percent.textContent = formatPercent(row.percent);
    item.append(dot, alias, mandates, percent);
    list.append(item);
  }

  root.append(bar, list);
  return root.outerHTML;
}
