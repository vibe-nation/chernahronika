import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { HumanDatePipe } from '../../pipes/human-date.pipe';
import { EventSummary } from '../../services/catalog';
import { SeoService } from '../../services/seo.service';
import { PATHS, absoluteUrl } from '../../site';
import { breadcrumbs } from '../event-page/event-page.component';

/** `/sabitiya`: every event of the chronicle, by year — the way in for a reader without the chart, and for search engines. */
@Component({
  selector: 'app-event-list',
  imports: [RouterLink, NavigationComponent, HumanDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-navigation />
    <main class="pg">
      <nav class="pg-crumbs" aria-label="Път"><a routerLink="/">Хронология</a></nav>
      <h1 class="pg-title">Съдържание</h1>
      @for (year of years(); track year.year) {
        <section class="pg-year" [attr.aria-labelledby]="'y' + year.year">
          <h2 class="pg-h2" [id]="'y' + year.year">{{ year.year }}</h2>
          <ul class="pg-events">
            @for (event of year.events; track event.slug) {
              <li class="pg-event">
                <time class="pg-event-date" [attr.datetime]="event.date">{{ event.date | humanDate }}</time>
                <a class="pg-event-title" [routerLink]="[eventPath, event.slug]">{{ event.title }}</a>
                @if (event.categoryTag) {
                  <span class="pg-tag" [attr.data-category]="event.category">{{ event.categoryTag }}</span>
                }
              </li>
            }
          </ul>
        </section>
      }
    </main>
  `,
})
export class EventListComponent {
  readonly events = input<EventSummary[]>([]);
  readonly eventPath = `/${PATHS.event}`;

  /* Latest year first: the reader comes for the recent ones as often as for the nineties. */
  readonly years = computed(() => {
    const byYear = new Map<string, EventSummary[]>();
    for (const event of this.events()) {
      const year = event.date.slice(0, 4);
      byYear.set(year, [...(byYear.get(year) ?? []), event]);
    }
    return [...byYear].sort(([a], [b]) => b.localeCompare(a)).map(([year, events]) => ({ year, events }));
  });

  constructor() {
    inject(SeoService).set({
      title: 'Съдържание',
      description:
        'Всички събития от черната хроника на прехода: убийства, опити за убийство, нещастни случаи и съмнителни смърти в България от 1989 г. насам, с източници.',
      path: PATHS.events,
      jsonLd: {
        '@graph': [
          { '@type': 'CollectionPage', name: 'Съдържание', url: absoluteUrl(PATHS.events), inLanguage: 'bg' },
          breadcrumbs([['Съдържание', PATHS.events]]),
        ],
      },
    });
  }
}
