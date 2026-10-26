import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, TransferState, inject, makeStateKey } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { MagnitskyEvent, PersonEntry } from '../models';
import { Catalog, RawData, buildCatalog } from './catalog';
import { RoleGroup } from './role-order';

/**
 * Where the pages' data comes from. In the browser, `public/data/` over HTTP,
 * as the timeline reads it; the build that renders the pages to HTML provides
 * a loader that reads the same files from disk (`app.config.server.ts`).
 */
export const RAW_DATA_LOADER = new InjectionToken<() => Promise<RawData>>('RAW_DATA_LOADER', {
  providedIn: 'root',
  factory: () => {
    const http = inject(HttpClient);
    return () =>
      firstValueFrom(
        forkJoin({
          events: http.get<MagnitskyEvent[]>('data/events.json'),
          persons: http.get<PersonEntry[]>('data/persons.json'),
          roles: http.get<RoleGroup[]>('data/roles.json'),
        })
      );
  },
});

/** The catalog of the event and person pages, built once per visit (or per build). */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly load = inject(RAW_DATA_LOADER);
  private readonly transferState = inject(TransferState);
  private catalog: Promise<Catalog> | null = null;

  get(): Promise<Catalog> {
    return (this.catalog ??= this.load().then(buildCatalog));
  }

  /**
   * What a page prints, under `key`. The build puts it into the page's HTML
   * (TransferState), so the browser opening that page starts from it instead
   * of downloading the three files only to print the same thing again; a page
   * reached by a link inside the site computes it here.
   */
  async pageData<T>(key: string, compute: (catalog: Catalog) => T): Promise<T> {
    const stateKey = makeStateKey<T>(`page:${key}`);
    if (this.transferState.hasKey(stateKey)) {
      const stored = this.transferState.get(stateKey, null as T);
      this.transferState.remove(stateKey);
      return stored;
    }
    const value = compute(await this.get());
    this.transferState.set(stateKey, value);
    return value;
  }
}
