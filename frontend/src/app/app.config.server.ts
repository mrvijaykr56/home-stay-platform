import { ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { API_BASE_URL_TOKEN } from '@homestay/shared-models';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    {
      provide: API_BASE_URL_TOKEN,
      useFactory: () => process.env['API_UPSTREAM_URL'] || 'http://localhost:8080',
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
