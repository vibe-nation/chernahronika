/**
 * One parliamentary election in `public/data/elections.json` — a snapshot of
 * izboren-den's `parliament_normalized.json`, which its `normalize.js` derives
 * from the ЦИК protocols in `parliament_raw.json`. Refreshing the data means
 * copying that file over again; nothing here is hand-written.
 */

/** A protocol figure: the number, and the ЦИК line it was read from. */
export interface ElectionMetric {
  value: number;
  quote?: string;
  /** Change against the previous election, filled in by the normaliser. */
  diff?: number;
  /** `"calculated"` on the 4% barrier, which no protocol prints. */
  meta_source?: string;
}

export interface ElectionParty {
  /** The list's name as the ballot printed it (`ГЕРБ-СДС`, `КП "Коалиция за България"`). */
  name: string;
  /** The normaliser's short, stable name (`ГЕРБ`, `БСП`) — one per party across the years. */
  alias?: string;
  votes: number;
  percent: number;
  /** Absent while ЦИК has not published the seat distribution. */
  mandates?: number;
  votesDiff?: number;
  votesDiffPercent?: number;
  mandatesDiff?: number;
}

/** A citation as the snapshot carries it: a ЦИК page, a Wikipedia article, or a
 *  path relative to izboren-den's `election-day/` folder (`data/….txt`). */
export interface ElectionSource {
  name: string;
  url: string;
}

export interface ElectionMetrics {
  registered?: ElectionMetric;
  voted?: ElectionMetric;
  validTotal?: ElectionMetric;
  /** Valid votes for candidate lists — printed on the protocol from 2017 on. */
  validForParties?: ElectionMetric;
  /** „Не подкрепям никого“ — from 2017 on. */
  validNone?: ElectionMetric;
  invalid?: ElectionMetric;
  /** The 4% threshold in votes, computed by the normaliser. */
  barrier?: ElectionMetric;
  parties: ElectionParty[];
}

export interface Election {
  /** ISO `YYYY-MM-DD` — election day. */
  date: string;
  /** ЦИК's site slug (`pe202410_ks`, `ns2023`); `null` before the results are in. */
  id: string | null;
  /** The ordinal of the assembly the election returned — the join key to the
   *  `Народно събрание` bars in `roles.json` (`48-о НС` → 48). */
  assembly: number;
  description: string;
  /** Turnout, per cent. */
  activity: number;
  activityDiff?: number;
  subtitle?: number;
  metrics: ElectionMetrics;
  sources: ElectionSource[];
}
