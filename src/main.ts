import { bootstrapApplication } from '@angular/platform-browser';
import moment from 'moment';
import 'moment/locale/bg';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

moment.locale('bg');

/* The site used to keep its route after a `#` (`…/prehod/#/?type=event&…`).
   Links shared then still open what they showed: the part after `#/` becomes
   the address, before the router reads it. */
if (location.hash.startsWith('#/')) {
  const target = new URL(location.hash.slice(2), document.baseURI);
  history.replaceState(history.state, '', target.pathname + target.search + target.hash);
}

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
