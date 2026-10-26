import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavigationComponent } from '../../component/navigation/navigation.component';
import { PersonPillComponent } from '../../component/person-pill/person-pill.component';
import { HumanDateDiff, HumanDatePipe } from '../../pipes/human-date.pipe';
import { EventPageData } from '../../services/catalog';
import { SeoService } from '../../services/seo.service';
import { PATHS, SITE_IMAGE, SITE_NAME, SITE_URL, absoluteUrl, fileUrl } from '../../site';
import { NotFoundComponent } from '../not-found/not-found.component';
import { SourceEntriesComponent } from '../../component/source-entries/source-entries.component';

/** `/sabitie/<slug>`: one event of the chronicle as a page of its own. */
@Component({
  selector: 'app-event-page',
  imports: [RouterLink, NavigationComponent, PersonPillComponent, HumanDatePipe, HumanDateDiff, SourceEntriesComponent, NotFoundComponent],
  templateUrl: './event-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventPageComponent {
  /** From the route's resolver; null for an address no event has. */
  readonly event = input<EventPageData | null>(null);

  readonly eventsPath = `/${PATHS.events}`;
  readonly eventPath = `/${PATHS.event}`;
  readonly personPath = `/${PATHS.person}`;

  /* One pill row, as the side panel has it: whom it happened to, then the
     office-holders tagged on it. */
  readonly people = computed(() => {
    const event = this.event();
    return event ? [...event.victims, ...event.persons] : [];
  });

  readonly lead = computed(() => {
    const event = this.event();
    return event ? [event.categoryTag, event.subtitle].filter(Boolean).join('. ') : '';
  });

  constructor() {
    const seo = inject(SeoService);
    effect(() => {
      const event = this.event();
      if (!event) {
        seo.set({ title: 'Няма такова събитие', path: `${PATHS.event}/`, noindex: true });
        return;
      }
      const path = `${PATHS.event}/${event.slug}`;
      const description = event.description ?? [event.categoryTag, event.subtitle, event.title].filter(Boolean).join('. ');
      const people = [...event.victims, ...event.persons];
      /* The first victim's portrait, if there is one, is what a link to the page shows. */
      const portrait = event.victims.find(({ pill }) => pill.photo)?.pill.photo;
      const image = portrait ? fileUrl(portrait) : undefined;
      seo.set({
        title: event.title,
        description,
        path,
        image,
        type: 'article',
        jsonLd: {
          '@graph': [
            {
              '@type': 'Article',
              headline: event.title,
              description,
              inLanguage: 'bg',
              url: absoluteUrl(path),
              mainEntityOfPage: absoluteUrl(path),
              image: image ?? SITE_IMAGE,
              isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
              about: people.map(({ pill, slug }) => ({
                '@type': 'Person',
                name: pill.name,
                ...(slug ? { url: absoluteUrl(`${PATHS.person}/${slug}`) } : {}),
              })),
              citation: event.sources.filter((source) => source.url).map((source) => source.url),
            },
            breadcrumbs([
              ['Съдържание', PATHS.events],
              [event.title, path],
            ]),
          ],
        },
      });
    });
  }
}

/** schema.org's trail from the timeline to a page. */
export function breadcrumbs(trail: [name: string, path: string][]): object {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [[SITE_NAME, ''] as const, ...trail].map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}
