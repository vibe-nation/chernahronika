import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideCalendar, LucideChevronDown, LucideClock3, LucideDynamicIcon, provideLucideIcons } from '@lucide/angular';
import { HumanDateDiff, HumanDatePipe } from '../../pipes/human-date.pipe';
import { RelatedTenureRow } from '../../services/chart/utils';
import { DetailContent } from '../../services/chart/content';
import { Election, Source } from '../../models';
import { electionSources, formatPercent, formatVotes, SeatRow, seatRows, totalSeats } from '../../services/elections';
import { PersonPhoto } from '../../services/person-photo';
import { PersonPill, eventPills } from '../../services/person-pill';
import { SourceRow, toSourceRow } from '../../services/source-row';
import { SourceEntriesComponent } from '../source-entries/source-entries.component';
import { durationParts, fullDuration, sumDurations } from '../../services/utils';
import { PersonPillComponent } from '../person-pill/person-pill.component';
import { TipDirective } from '../../directives/tip.directive';
import { eventSlug } from '../../services/slugs';
import { PATHS } from '../../site';

/** A tenure row plus its pre-rendered "7 години, 11 месеца, 7 дни" duration. */
interface TenureRow extends RelatedTenureRow {
  duration: string;
}

@Component({
  selector: 'app-detail-card-body',
  imports: [RouterLink, LucideDynamicIcon, HumanDatePipe, HumanDateDiff, PersonPillComponent, TipDirective, SourceEntriesComponent],
  templateUrl: './detail-card-body.component.html',
  styleUrl: './detail-card-body.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideLucideIcons(LucideCalendar, LucideChevronDown, LucideClock3)],
})
export class DetailCardBodyComponent {
  readonly content = input.required<DetailContent>();
  /** Portrait roster used to illustrate the tagged-person pills. */
  readonly people = input<readonly PersonPhoto[]>([]);
  /** Names the header search can pick — the pills of these are buttons. */
  readonly pickableNames = input<ReadonlySet<string>>(new Set());
  /** A pickable pill was pressed: add that person to the header search's picks. */
  readonly pickPerson = output<string>();
  /** The selected bar's person's other roles/tenures, chronological. */
  readonly relatedTenures = input<readonly RelatedTenureRow[]>([]);
  /** Emitted when a related-tenure row is clicked, to re-select that bar on the chart. */
  readonly selectTenure = output<Pick<RelatedTenureRow, 'seriesId' | 'dataIndex'>>();
  /** The date row was clicked: bring what the card describes back into the
   *  chart's view. The panel's corner button does the same. */
  readonly locate = output<void>();

  /* Collapsed by default to keep the card short; deliberately not reset when the
     selection changes, so browsing a career through the list keeps it open. The
     component lives inside the panel's @if, so closing the panel resets it. */
  readonly tenuresOpen = signal(false);

  /* The card's headline is always the person. On the roles grid that is `name`
     (`group` is the office); on the Magnitsky grid the slots are swapped
     (`photoOnGroup`) and the person sits in `group`. Events carry no group and
     fall through to their own name. */
  readonly headName = computed<string>(() => {
    const c = this.content();
    if (!c) return '';
    if (c.photoOnGroup) return c.group ?? '';
    return c.name && c.name !== c.group ? c.name : '';
  });

  /* An event's own page (`/sabitie/<slug>`). An event is the content that
     carries a `victims` list (`buildMarkLineItems`); a bar has none. */
  readonly eventPage = computed<string | null>(() => {
    const c = this.content();
    if (!c?.date || c.period || !c.name || !Array.isArray(c.victims)) return null;
    return `/${PATHS.event}/${eventSlug({ date: c.date, title: c.name })}`;
  });

  /* The office/sanction printed under the person — whichever slot the headline
     didn't take. */
  readonly roleUnderName = computed<string>(() => {
    const c = this.content();
    if (!c || !this.headName()) return '';
    const role = c.photoOnGroup ? c.name : c.group;
    return role && role !== this.headName() ? role : '';
  });

  /* The full office name behind an abbreviated row label — only when the
     line under the name is that row's label. */
  readonly roleTitle = computed<string>(() => {
    const c = this.content();
    return c && !c.photoOnGroup && this.roleUnderName() ? (c.groupTitle ?? '') : '';
  });

  /* Latest first — the reader lands on the current or most recent role. */
  readonly tenureRows = computed<readonly TenureRow[]>(() =>
    [...this.relatedTenures()].reverse().map((row) => ({ ...row, duration: fullDuration(durationParts(row.from, row.to)) }))
  );

  /* Printed in the section heading, so it is legible with the list collapsed.
     It is the sum of the rows, which is what the reader can check by adding
     them up — concurrent roles are therefore counted once each, not merged. */
  readonly tenuresTotal = computed<string>(() => fullDuration(sumDurations(this.relatedTenures().map((row) => [row.from, row.to] as const))));

  /* A Народно събрание bar carries the election that returned it (see
     `attachElections`); every other bar has none and the section stays out. */
  readonly election = computed<Election | null>(() => this.content()?.election ?? null);
  readonly seatRows = computed<SeatRow[]>(() => {
    const election = this.election();
    return election ? seatRows(election) : [];
  });
  readonly totalSeats = computed<number>(() => {
    const election = this.election();
    return election ? totalSeats(election) : 0;
  });
  readonly electionSources = computed<Source[]>(() => {
    const election = this.election();
    return election ? electionSources(election) : [];
  });

  /* Whom the event happened to leads, then the tagged office-holders — see
     `eventPills`. Victims take a portrait only on an exact name match. */
  readonly personPills = computed<PersonPill[]>(() => {
    const c = this.content();
    return eventPills(c?.victims ?? [], c?.persons ?? [], this.people(), c?.date, c?.nicknames);
  });

  /* Rendered by <app-source-entries>, which the event page shares. */
  readonly sources = computed<SourceRow[]>(() => (this.content()?.sources ?? []).map(toSourceRow));

  onTenureClick(row: RelatedTenureRow): void {
    if (row.isCurrent) return;
    this.selectTenure.emit({ seriesId: row.seriesId, dataIndex: row.dataIndex });
  }

  votes(value: number): string {
    return formatVotes(value);
  }

  percent(value: number): string {
    return formatPercent(value);
  }

  firstSourceUrl(content: DetailContent): string {
    return content?.sources?.[0]?.link?.[0] ?? '';
  }
}
