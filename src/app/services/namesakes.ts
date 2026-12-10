import { MagnitskyEvent, Victim } from '../models';

/**
 * A victim's name is the key the whole app joins on: the header search, the
 * person pages and their addresses, the timeline's `?persons=` pick and the
 * portrait lookup. A victim who only shares an office-holder's name would
 * merge with them and wear their face, so a `namesake` qualifier joins the
 * name here, once, as the data is loaded — „Николай Тодоров (бизнесмен)“ —
 * and everything downstream keeps reading `name` alone.
 */
export function withNamesakesApart(events: readonly MagnitskyEvent[]): MagnitskyEvent[] {
  return events.map((event) =>
    event.victims?.some((victim) => victim.namesake) ? { ...event, victims: event.victims.map(apart) } : event
  );
}

function apart(victim: Victim): Victim {
  if (!victim.namesake) return victim;
  const { namesake, ...rest } = victim;
  return { ...rest, name: `${victim.name} (${namesake})` };
}
