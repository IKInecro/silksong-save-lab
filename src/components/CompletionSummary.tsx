import { CircleCheck, Info, TriangleAlert, Trophy } from 'lucide-react';
import { useI18n } from '../i18n';
import { completionCategoryLabel } from '../labels';
import { formatPct } from '../lib/format';
import type { CompletionResult } from '../lib/completion';
import { ProgressBar } from './ui';

export function CompletionSummary({
  result,
  gameCompletion,
}: {
  result: CompletionResult;
  gameCompletion: number | null;
}) {
  const { t, lang } = useI18n();
  const weighted = result.categories.filter((c) => c.maxPercent > 0);
  const diff = gameCompletion == null ? null : Math.abs(gameCompletion - result.score);
  return (
    <section className="panel score-panel">
      <div className="score-panel__main">
        <div className="eyebrow eyebrow--gold">
          <Trophy size={14} /> {t('score.title')}
        </div>
        <div className="score-panel__big">
          <span className="score-panel__value" data-testid="score-value">
            {formatPct(result.score, 2)}
            <span className="score-panel__percent">%</span>
          </span>
          <span className="score-panel__of">/ {formatPct(result.totalPercent, 0)}%</span>
        </div>
        <div className="score-panel__meta">
          {t('score.model', { max: formatPct(result.totalPercent, 0) })} ·{' '}
          {t('score.relative', { pct: formatPct(result.rating, 1) })}
        </div>
        <ProgressBar value={result.score} max={result.totalPercent} tone="gold" label={t('score.title')} />
        <div className="score-panel__foot">
          <span>{t('score.scoredItems', { done: result.unlockedScored, total: result.totalScored })}</span>
          {gameCompletion != null ? (
            <span className="score-panel__chip">
              {t('score.gameField', { value: formatPct(gameCompletion, 1) })}
            </span>
          ) : (
            <span className="score-panel__chip">{t('score.gameFieldMissing')}</span>
          )}
        </div>
        {gameCompletion != null && diff != null ? (
          <p className={`score-panel__note ${diff > 1 ? 'is-warn' : 'is-ok'}`}>
            {diff > 1 ? <TriangleAlert size={15} /> : <CircleCheck size={15} />}
            <span>{diff > 1 ? t('score.mismatch') : t('score.match')}</span>
          </p>
        ) : null}
        {result.unlockedScored === 0 ? (
          <p className="score-panel__note is-muted">
            <Info size={15} />
            <span>{t('score.none')}</span>
          </p>
        ) : null}
      </div>
      <div className="score-panel__breakdown">
        <div className="score-panel__breakdown-title">{t('score.breakdown')}</div>
        {weighted.map((cat) => (
          <div key={cat.id} className="score-row">
            <div className="score-row__head">
              <span className="score-row__name">{completionCategoryLabel(cat.id, cat.name, lang)}</span>
              <span className="score-row__val">
                {formatPct(cat.score, 2)} <span className="muted">/ {formatPct(cat.maxPercent, 0)}%</span>
              </span>
            </div>
            <ProgressBar value={cat.score} max={cat.maxPercent} tone="red" thin />
          </div>
        ))}
      </div>
    </section>
  );
}
