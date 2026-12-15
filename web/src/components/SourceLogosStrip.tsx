import type { ReactNode } from 'react';

interface SourceBrand {
  name: string;
  mark: ReactNode;
}

const SOURCE_BRANDS: SourceBrand[] = [
  {
    name: 'GitHub',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.48 2 2 6.59 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.36 9.36 0 0 1 12 6.95c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.25C22 6.59 17.52 2 12 2Z"
        />
      </svg>
    ),
  },
  {
    name: 'Cloudflare',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path d="M16.95 16.5H6.15a3.15 3.15 0 0 1-.4-6.27A4.9 4.9 0 0 1 15.1 9.2a3.35 3.35 0 0 1 4.1 3.27c0 .23-.02.45-.07.66a2.3 2.3 0 0 1-2.18 3.37Zm2.6-4.78a4.28 4.28 0 0 0-1.15-2.02l2.1-.62a.55.55 0 0 1 .68.38.55.55 0 0 1-.37.68l-1.26.37v1.21Zm1.4 2.18h1.5a.55.55 0 0 1 0 1.1h-1.5a.55.55 0 0 1 0-1.1Z" />
      </svg>
    ),
  },
  {
    name: 'Mozilla',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path d="M3 5h18v14H3V5Zm2.6 3.5v7h2.1v-4.2l1.6 3.2h1.4l1.6-3.2v4.2h2.1v-7h-2.2l-2.2 4.3L7.8 8.5H5.6Zm10.8 0v2h2v-2h-2Zm0 5v2h2v-2h-2Z" />
      </svg>
    ),
  },
  {
    name: 'Devpost',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6.3 4h11.4L23 12l-5.3 8H6.3L1 12 6.3 4Zm2.9 3.6v8.8h3.3c2.55 0 4.3-1.76 4.3-4.4 0-2.64-1.75-4.4-4.3-4.4H9.2Zm2.15 1.9h1.05c1.38 0 2.25.95 2.25 2.5s-.87 2.5-2.25 2.5h-1.05V9.5Z"
        />
      </svg>
    ),
  },
  {
    name: 'DoraHacks',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path d="M4 4h8.2c4.4 0 7.8 3.35 7.8 8s-3.4 8-7.8 8H4V4Zm3.2 3.1v9.8h4.7c2.65 0 4.65-2.02 4.65-4.9 0-2.88-2-4.9-4.65-4.9H7.2Zm3.1 2.5 2.9 2.4-2.9 2.4V9.6Z" />
      </svg>
    ),
  },
  {
    name: 'Vercel',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path d="M12 4 21.5 20h-19L12 4Z" />
      </svg>
    ),
  },
  {
    name: 'Protocol Labs',
    mark: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="sq-source-mark" fill="currentColor">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2.5 20.5 7.4v9.2L12 21.5l-8.5-4.9V7.4L12 2.5Zm0 2.3L5.6 8.5v7L12 19.2l6.4-3.7v-7L12 4.8Zm0 2.6 4.1 2.35v4.5L12 16.6l-4.1-2.35v-4.5L12 7.4Z"
        />
      </svg>
    ),
  },
];

export function SourceLogosStrip() {
  return (
    <section
      aria-label="Continuously monitored builder programs"
      className="border-b border-hair px-(--gutter-sm) py-10 sm:px-(--gutter) lg:px-12"
    >
      <p className="text-center type-body-sm text-text-3">
        Continuously monitoring live builder programs across
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-4 sm:gap-x-10">
        {SOURCE_BRANDS.map((brand) => (
          <span key={brand.name} className="sq-source-logo select-none">
            {brand.mark}
            <span className="type-label whitespace-nowrap">{brand.name}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
