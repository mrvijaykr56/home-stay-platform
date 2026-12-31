import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastHostComponent } from '@homestay/shared-models';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastHostComponent],
  template: `
    <div class="min-h-screen bg-stone-50">
      <header class="border-b border-stone-200 bg-stone-900 px-4 py-3 text-white sm:px-6">
        <span class="text-base font-semibold sm:text-lg">Homestay Platform — Homeowner Portal</span>
      </header>
      <router-outlet />
      <lib-toast-host />
    </div>
  `,
})
export class App {}
