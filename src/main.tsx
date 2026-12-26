import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource-variable/manrope';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import App from './App';
import { LanguageProvider } from './i18n';
import { SaveProvider } from './state/SaveContext';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <SaveProvider>
      <App />
    </SaveProvider>
  </LanguageProvider>,
);
