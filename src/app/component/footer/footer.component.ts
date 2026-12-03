import { Component, ChangeDetectionStrategy, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PATHS } from '../../site';
import { GithubStats, GithubStatsService } from '../../services/github-stats';

@Component({
  selector: 'app-footer',
  imports: [RouterLink],
  templateUrl: './footer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './footer.component.css',
})
export class FooterComponent {
  githubUrl = environment.githubUrl;
  readonly eventsPath = `/${PATHS.events}`;
  readonly personsPath = `/${PATHS.persons}`;
  /** Null until the counts arrive; stays null when GitHub cannot be reached. */
  readonly stats = signal<GithubStats | null>(null);

  constructor() {
    const service = inject(GithubStatsService);
    const destroyRef = inject(DestroyRef);
    /* Browser only: the prerender would bake the build day's counts into the HTML. */
    afterNextRender(() => {
      service
        .get(this.githubUrl)
        /* On failure (offline, rate limit) the counts stay hidden. */
        .pipe(takeUntilDestroyed(destroyRef), catchError(() => EMPTY))
        .subscribe((s) => this.stats.set(s));
    });
  }
}
