import { useEffect, useState } from 'react';
import { Footer } from './components/Header';
import { Header } from './components/Header';
import { Dashboard } from './components/Dashboard';
import { ImportView } from './components/ImportView';
import { MapView } from './components/MapView';
import { ChecklistView } from './components/ChecklistView';
import { EditorView } from './components/EditorView';
import { useI18n } from './i18n';
import { useSave } from './state/SaveContext';
import type { TabId } from './types';

export default function App() {
  const [tab, setTab] = useState<TabId>('import');
  const { record } = useSave();
  useI18n();

  useEffect(() => {
    if (!record && tab !== 'import') setTab('import');
  }, [record, tab]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  return (
    <div className="app">
      <Header tab={tab} onNavigate={setTab} />
      <main className="main">
        {tab === 'import' ? <ImportView onNavigate={setTab} /> : null}
        {tab === 'dashboard' && record ? <Dashboard onNavigate={setTab} /> : null}
        {tab === 'map' ? <MapView onNavigate={setTab} /> : null}
        {tab === 'checklist' && record ? <ChecklistView /> : null}
        {tab === 'editor' && record ? <EditorView onNavigate={setTab} /> : null}
      </main>
      <Footer />
    </div>
  );
}
