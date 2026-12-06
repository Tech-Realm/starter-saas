// Compare two brands for the same profile and garment (Pro).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Ladder from '../components/Ladder.jsx';
import { Confidence, FitNotes } from '../components/ResultView.jsx';
import Silhouette from '../components/Silhouette.jsx';
import { Empty, ErrorNote, FIT_OPTIONS, Loading, PageHead, ProGate, Segmented, SelectField, useLoad, useSession } from '../ui.jsx';

export default function Compare({ query }) {
  const { user, config, units } = useSession();
  const isPro = user.plan === 'pro';
  const { data, error, loading, reload } = useLoad(async () => {
    if (!isPro) return null;
    const [profiles, charts] = await Promise.all([api('/profiles'), api('/charts')]);
    return { profiles: profiles.profiles, brands: charts.brands };
  }, [isPro]);
  const [form, setForm] = useState({ profile: query.get('profile') || '', garment: query.get('garment') || 'tee', a: query.get('a') || '', b: '', fit: user.fit_pref });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const set = (key, value) => { setForm((f) => ({ ...f, [key]: value })); setResult(null); };
  const brands = data ? data.brands.filter((b) => b.charts[form.garment]) : [];

  useEffect(() => {
    if (!data) return;
    setForm((f) => {
      const ids = brands.map((b) => b.id);
      const a = ids.includes(f.a) ? f.a : ids[0] || '';
      const b = ids.includes(f.b) && f.b !== a ? f.b : ids.find((id) => id !== a) || '';
      const profile = data.profiles.some((p) => String(p.id) === String(f.profile)) ? f.profile : String(data.profiles[0]?.id || '');
      return { ...f, a, b, profile };
    });
  }, [data, form.garment]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isPro) {
    return (
      <div className="page narrow">
        <PageHead eyebrow="Compare" title="Compare two brands" />
        <ProGate title="See two brands side by side">An M in one brand can be an L in another. On Pro, run one profile against two charts at once and see both fit pictures together.</ProGate>
      </div>
    );
  }
  const run = async (event) => {
    event.preventDefault();
    setBusy(true); setFailure(null);
    try {
      setResult(await api('/compare', { method: 'POST', body: { profile_id: Number(form.profile), garment: form.garment, brand_a: form.a, brand_b: form.b, fit: form.fit } }));
    } catch (err) { setFailure(err); }
    setBusy(false);
  };
  const garmentLabel = config.garments.find((g) => g.id === form.garment)?.label || '';
  return (
    <div className="page">
      <PageHead eyebrow="Compare" title="Two brands, one body">Same profile, same garment, two charts.</PageHead>
      <ErrorNote error={error} onRetry={reload} />
      {loading && <Loading />}
      {data && data.profiles.length === 0 && <div className="card"><Empty title="Add a profile first" action={<a className="btn primary" href="#/app/profiles/new">Add a profile</a>} /></div>}
      {data && data.profiles.length > 0 && (
        <form className="card stack" onSubmit={run}>
          <div className="form-grid">
            <SelectField label="Profile" value={form.profile} onChange={(e) => set('profile', e.target.value)} options={data.profiles.map((p) => [String(p.id), p.name])} />
            <SelectField label="Garment" value={form.garment} onChange={(e) => set('garment', e.target.value)} options={config.garments.map((g) => [g.id, g.label])} />
            <SelectField label="Brand A" value={form.a} onChange={(e) => set('a', e.target.value)} options={brands.map((b) => [b.id, b.name])} />
            <SelectField label="Brand B" value={form.b} onChange={(e) => set('b', e.target.value)} options={brands.map((b) => [b.id, b.name])} />
          </div>
          <Segmented legend="Fit preference" name="fit" value={form.fit} onChange={(v) => set('fit', v)} options={FIT_OPTIONS} />
          {brands.length < 2 && <p className="note">Only one chart has this garment. Pick another garment or add your own chart.</p>}
          <ErrorNote error={failure} />
          <div><button className="btn primary" disabled={busy || brands.length < 2}>{busy ? 'Comparing…' : 'Compare'}</button></div>
        </form>
      )}
      {result && (
        <div className="compare rise">
          {[result.a, result.b].map((side) => (
            <section key={side.brand.id} className="card stack" aria-label={side.brand.name}>
              <div className="spread"><h2>{side.brand.name}</h2><span className="tag">{garmentLabel}</span></div>
              <div className="compare-top">
                <div className="stack">
                  <div className="size-tag"><span className="eyebrow">Size</span><span className="big">{side.result.size}</span></div>
                  <Confidence confidence={side.result.confidence} />
                  {side.result.runner_up && <p className="small muted">Runner-up {side.result.runner_up}</p>}
                </div>
                <div className="figure"><Silhouette garment={result.garment} areas={side.result.areas} title={`${side.brand.name}: ${side.result.summary}`} /></div>
              </div>
              <FitNotes areas={side.result.areas} units={units} />
              <Ladder ladder={side.result.ladder} pick={side.result.size} runnerUp={side.result.runner_up} viewing={side.result.size} units={units} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
