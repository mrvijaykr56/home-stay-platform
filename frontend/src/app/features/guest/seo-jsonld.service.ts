import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class SeoJsonLdService {
  private readonly doc = inject(DOCUMENT);

  setLodgingBusinessSchema(data: {
    name: string;
    description: string;
    city: string;
    state: string;
    address: string;
    url: string;
    images?: string[];
  }): void {
    const existing = this.doc.getElementById('homestay-jsonld');
    if (existing) {
      existing.remove();
    }
    const script = this.doc.createElement('script');
    script.id = 'homestay-jsonld';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'LodgingBusiness',
      name: data.name,
      description: data.description,
      url: data.url,
      image: data.images ?? [],
      address: {
        '@type': 'PostalAddress',
        streetAddress: data.address,
        addressLocality: data.city,
        addressRegion: data.state,
        addressCountry: 'IN',
      },
    }).replaceAll('<', '\\u003c');
    this.doc.head.appendChild(script);
  }
}
