import { Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-luxury-file-dropzone',
  template: `
    <div
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
      class="rounded-2xl border-2 border-dashed p-4 transition"
      [class.border-[#1F3A32]]="dragging() || selectedFile() !== null"
      [class.bg-[#F2ECE4]/55]="dragging()"
      [class.border-[#E7E0D6]]="!dragging() && !selectedFile()"
      [class.bg-[#FAF8F5]]="!dragging()"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <p class="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
            {{ label() }}
          </p>
          @if (selectedFile(); as file) {
            <p class="mt-1 truncate text-xs font-semibold text-[#1F3A32]">
              {{ file.name }} ({{ formatKb(file.size) }} KB)
            </p>
          } @else {
            <p class="mt-1 text-xs text-[#57534E]">
              {{ hint() }}
            </p>
          }
        </div>
        <div class="flex items-center gap-2">
          <label
            [attr.for]="inputId()"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#1F3A32]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1F3A32] transition hover:border-[#1F3A32] hover:bg-[#F2ECE4]"
          >
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
            </svg>
            {{ selectedFile() ? 'Change File' : browseLabel() }}
          </label>
          <input
            [attr.id]="inputId()"
            type="file"
            [attr.accept]="accept()"
            (change)="onInputChange($event)"
            [attr.aria-label]="label()"
            [attr.data-testid]="inputTestId()"
            class="sr-only"
          />
        </div>
      </div>
    </div>
  `,
})
export class LuxuryFileDropzoneComponent {
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly accept = input<string>('*/*');
  readonly hint = input<string>('Drag & drop a file here or browse from device.');
  readonly browseLabel = input<string>('Choose File');
  readonly inputTestId = input<string | null>(null);
  readonly selectedFile = input<File | null>(null);

  readonly fileSelected = output<File | null>();
  readonly dragging = signal(false);

  onInputChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.fileSelected.emit(inputEl.files?.[0] ?? null);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (file) {
      this.fileSelected.emit(file);
    }
  }

  formatKb(bytes: number): string {
    return (bytes / 1024).toFixed(1);
  }
}
