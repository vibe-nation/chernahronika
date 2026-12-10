/** One entry of `public/data/quotes.json`, shown by the carousel under the chart. */
export interface Quote {
  quote: string;
  person: string;
  link: string;
  /** ISO day, `YYYY-MM-DD`. */
  date: string;
}
