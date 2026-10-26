import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PATHS } from '../../site';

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
}
