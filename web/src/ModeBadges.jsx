// One small badge per provider: mock (amber), LogicPacks mock (amber), live (green).
const LABEL = { stripe: 'Stripe', supabase: 'Supabase', openai: 'OpenAI' };
const MODE = { mock: 'mock', lpmock: 'LogicPacks mock', live: 'live' };

export default function ModeBadges({ services, compact = false }) {
  if (!services) return null;
  return (
    <div className="badges" data-testid="mode-badges">
      {Object.entries(services).map(([k, m]) => (
        <span key={k} className={`badge ${m === 'live' ? 'live' : 'mock'}`} title={m === 'live' ? `${LABEL[k]} uses your real key` : `${LABEL[k]} runs on a local mock, no key needed`}>
          {LABEL[k]}{compact ? '' : ` · ${MODE[m]}`}
        </span>
      ))}
    </div>
  );
}
