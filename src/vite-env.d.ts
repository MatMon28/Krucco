/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'virtual:krucco-official-decks' {
  export interface RawOfficialDecks {
    mag: unknown;
    wag: unknown;
    body: unknown;
    hall: unknown;
  }
  export const RAW_OFFICIAL_DECKS: RawOfficialDecks;
}
