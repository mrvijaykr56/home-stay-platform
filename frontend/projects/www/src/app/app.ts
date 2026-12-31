import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ToastHostComponent } from '@homestay/shared-models';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, ToastHostComponent],
  template: `
    <div class="min-h-screen overflow-x-hidden bg-stone-50 text-stone-900">
      <header class="border-b border-stone-200 bg-white">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a routerLink="/" class="font-serif text-xl font-semibold tracking-tight text-stone-900">
            Haven &amp; Hearth
          </a>
          <nav class="flex items-center gap-3 text-sm font-medium text-stone-600 sm:gap-4">
            <a routerLink="/stays/nainital" class="hover:text-stone-900">Nainital</a>
            <a routerLink="/stays/mussoorie" class="hover:text-stone-900">Mussoorie</a>
            <a routerLink="/stays/rishikesh" class="hidden hover:text-stone-900 sm:inline">Rishikesh</a>
            <a routerLink="/stays/jim-corbett" class="hidden hover:text-stone-900 md:inline">Jim Corbett</a>
            <a routerLink="/stays/mukteshwar" class="hidden hover:text-stone-900 md:inline">Mukteshwar</a>
          </nav>
        </div>
      </header>
      <main>
        <router-outlet />
      </main>
      <lib-toast-host />
    </div>
  `,
})
export class App {}
