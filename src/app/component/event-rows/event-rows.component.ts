import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventSummary } from '../../services/catalog';
import { eventLineColor } from '../../services/chart/event-style-presets';
import { eventCategoryShortTag } from '../../services/event-categories';
import { titleNicknameParts } from '../../services/event-lines';
import { humanDate, humanDayMonth } from '../../services/utils';
import { PATHS } from '../../site';

/**
 * A list of events, one line each: date, category, title. The Съдържание list
 * and the person pages draw their events with it. Styled by the global
 * `.pg-events` rules of `pages.scss`, with the rest of the pages.
 */
@Component({
  selector: 'app-event-rows',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="pg-events" [class.pg-events-no-year]="withoutYear()">
      @for (row of rows(); track row.event.slug) {
        <li class="pg-event">
          <time class="pg-event-date" [attr.datetime]="row.event.date">{{ row.dateText }}</time>
          @if (row.shortTag) {
            <span class="pg-tag" [attr.data-category]="row.event.category" [title]="row.event.categoryTag"
              ><span class="sr-only">{{ row.event.categoryTag }}</span><span aria-hidden="true">{{ row.shortTag }}</span></span
            >
          } @else {
            <!-- An event that is no killing, attempt or accident: news the chronicle keeps,
                 dotted in the colour its line is drawn in on the chart. -->
            <span class="pg-tag" data-category="chronicle" [style.--pg-dot]="row.lineColor">Хроника</span>
          }
          <!-- The nicknames it names in their own colour; one line, so no space creeps in between the runs. -->
          <a class="pg-event-title" [routerLink]="[eventPath, row.event.slug]" [title]="row.event.title"
            >@for (part of row.titleParts; track $index) {<span [class.pg-event-nickname]="part.nickname">{{ part.text }}</span>}</a
          >
        </li>
      }
    </ul>
  `,
})
export class EventRowsComponent {
  readonly events = input.required<readonly EventSummary[]>();
  /** Day and month only: the Съдържание list heads each year itself. */
  readonly withoutYear = input(false, { transform: booleanAttribute });
  readonly eventPath = `/${PATHS.event}`;

  readonly rows = computed(() =>
    this.events().map((event) => ({
      event,
      dateText: this.withoutYear() ? humanDayMonth(event.date) : humanDate(event.date),
      shortTag: eventCategoryShortTag(event.category),
      lineColor: eventLineColor(event.style),
      titleParts: titleNicknameParts(event.title, event.nicknames ?? []),
    }))
  );
}
