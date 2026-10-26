export interface Source {
  name: string;
  link: string[];
  date?: string;
  media?: string;
  /** Anything the citation itself needs to say — the gazette issue, a caveat. */
  comment?: string;
}
