import {
  FileUp,
  Languages,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  PencilRuler,
} from 'lucide-react';
import { useI18n, type TKey } from '../i18n';
import { useSave } from '../state/SaveContext';
import type { TabId } from '../types';
import { BrandMark } from './BrandMark';
import { truncate } from '../lib/format';

const TABS: { id: TabId; label: TKey; icon: typeof FileUp }[] = [
  { id: 'import', label: 'nav.import', icon: FileUp },
  { id: 'dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'nav.map', icon: MapIcon },
  { id: 'checklist', label: 'nav.checklist', icon: ListChecks },
  { id: 'editor', label: 'nav.editor', icon: PencilRuler },
];

export function Header({ tab, onNavigate }: { tab: TabId; onNavigate: (tab: TabId) => void }) {
  const { t, lang, setLang } = useI18n();
  const { record, isDirty } = useSave();
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <button type="button" className="brand" onClick={() => onNavigate('import')}>
          <BrandMark size={38} />
          <span className="brand__text">
            <span className="brand__name">{t('app.name')}</span>
            <span className="brand__tag">{t('app.tagline')}</span>
          </span>
        </button>

        <nav className="tabs" aria-label="Navigasi utama">
          {TABS.map(({ id, label, icon: Icon }) => {
            const locked = id !== 'import' && !record;
            return (
              <button
                key={id}
                type="button"
                className={`tab ${tab === id ? 'is-active' : ''}`}
                onClick={() => onNavigate(id)}
                disabled={locked}
                title={locked ? t('nav.needSave') : undefined}
                aria-current={tab === id ? 'page' : undefined}
              >
                <Icon size={16} strokeWidth={2} aria-hidden="true" />
                <span>{t(label)}</span>
              </button>
            );
          })}
        </nav>

        <div className="topbar__right">
          {record ? (
            <button
              type="button"
              className="save-chip"
              onClick={() => onNavigate('import')}
              title={t('topbar.change')}
            >
              <span className={`save-chip__dot ${isDirty ? 'is-dirty' : ''}`} />
              <span className="save-chip__name">{truncate(record.fileName, 22)}</span>
            </button>
          ) : null}
          <div className="lang-switch" role="group" aria-label={t('lang.label')}>
            <Languages size={15} aria-hidden="true" />
            <button
              type="button"
              className={lang === 'id' ? 'is-active' : ''}
              onClick={() => setLang('id')}
              aria-pressed={lang === 'id'}
            >
              ID
            </button>
            <span className="lang-switch__sep">/</span>
            <button
              type="button"
              className={lang === 'en' ? 'is-active' : ''}
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div className="footer__inner">
        <p className="footer__privacy">
          <BrandMark size={20} />
          <span>{t('footer.privacy')}</span>
        </p>
        <p className="footer__credits">{t('footer.credits')}</p>
        <p className="footer__disclaimer">{t('footer.disclaimer')}</p>
      </div>
    </footer>
  );
}
