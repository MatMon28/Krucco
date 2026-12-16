import {createRoot} from 'react-dom/client';
import {loadCachedOfficialDeck} from './domain/deckCache';
import {preloadOfficialDecks} from './domain/officialDeckLoader';
import App from './App.tsx';
import './index.css';

// On first-ever load (no local cache yet), overlap fetching the 4 JSON decks with React mount
if (!loadCachedOfficialDeck()) {
  void preloadOfficialDecks().catch(() => {
    // Error is handled gracefully in App when awaiting preloadOfficialDecks()
  });
}

createRoot(document.getElementById('root')!).render(<App />);
