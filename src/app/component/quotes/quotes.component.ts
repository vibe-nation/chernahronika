import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { PersonEntry, Quote } from '../../models';
import { NgTemplateOutlet } from '@angular/common';
import { HumanDatePipe } from '../../pipes/human-date.pipe';
import { DataService } from '../../services/data.service';

/** The quotes of `quotes.json`, oldest first, one at a time, with ‹ › to step
 *  through them. The ends wrap round. Each speaker's portrait comes from
 *  `persons.json`, matched on the exact name. A speaker the chart can show
 *  (`pickableNames`) is a button: the press makes them the only pick on the chart.
 *  Nothing is drawn while the list is empty or missing. */
@Component({
  selector: 'app-quotes',
  imports: [HumanDatePipe, NgTemplateOutlet],
  templateUrl: './quotes.component.html',
  styleUrl: './quotes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuotesComponent {
  private readonly dataService = inject(DataService);

  /** Every name the chart can pick — which speakers are pressable. */
  readonly pickableNames = input<ReadonlySet<string>>(new Set());
  readonly pickPerson = output<string>();

  private readonly rawQuotes = toSignal(this.dataService.getData<Quote[]>('quotes.json').pipe(catchError(() => of([] as Quote[]))), {
    initialValue: [] as Quote[],
  });
  private readonly persons = toSignal(this.dataService.getData<PersonEntry[]>('persons.json').pipe(catchError(() => of([] as PersonEntry[]))), {
    initialValue: [] as PersonEntry[],
  });

  /** ISO days compare correctly as strings; undated quotes go last. */
  readonly quotes = computed(() => [...this.rawQuotes()].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')));
  readonly index = signal(0);
  readonly current = computed<Quote | null>(() => this.quotes()[this.index()] ?? null);

  private readonly photos = computed(
    () =>
      new Map(
        this.persons()
          .filter((p) => p.photo)
          .map((p) => [p.name, p.photo])
      )
  );
  readonly photo = computed(() => {
    const quote = this.current();
    return quote ? (this.photos().get(quote.person.trim()) ?? null) : null;
  });

  prev(): void {
    this.step(-1);
  }

  next(): void {
    this.step(1);
  }

  private step(delta: number): void {
    const count = this.quotes().length;
    if (count) this.index.update((i) => (i + delta + count) % count);
  }
}
