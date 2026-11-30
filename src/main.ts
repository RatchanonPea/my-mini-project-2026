import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { watchInstallOffer } from './app/common/install-prompt';

watchInstallOffer();

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
