// New size check: profile, garment, brand, fit. Also used to re-run a saved check
// with another brand (#/app/new?from=<check id>).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { GarmentIcon } from '../components/Silhouette.jsx';
import { navigate } from '../router.js';
import { Empty, ErrorNote, FIT_OPTIONS, Loading, PageHead, RANGE_LABEL, Segmented, useLoad, useSession } from '../ui.jsx';

export default function NewCheck({ query }) {
  const { user, config, setUser } = useSession();
  const from = query.get('from');
  const { data, error, loading, reload } = useLoad(async () => {
    const [profiles, charts, source] = await Promise.all([
      api('/profiles'), api('/charts'), from ? api(`/checks/${from}`).catch(() => null) : null,
    ]);
    return { profiles: profiles.profiles, brands: charts.brands, source: source?.check || null };
  }, [from]);
  const [profileId, setProfileId] = useState(null);
  const [garment, setGarment] = useState(query.get('garment') || 'tee');
  const [brandId, setBrandId] = useState(null);
  const [fit, setFit] = useState(user.fit_pref);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!data) return;
    if (data.source) { setGarment(data.source.garment); setFit(data.source.fit); }
    const wanted = Number(query.get('profile'));
    setProfileId((current) => {
      const pick = current ?? wanted;
      return data.profiles.some((p) => p.id === pick) ? pick : data.profiles[0]?.id ?? null;
    });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="page"><Loading /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>;
  const { profiles, brands, source } = data;
  if (profiles.length === 0 && !source) {
    return (
      <div className="page narrow">
        <PageHead eyebrow="New size check" title="First, your measurements" />
        <div className="card"><Empty title="No profile yet" action={<a className="btn primary" href="#/app/profiles/new">Add a profile</a>}>
          A size check compares a measurement profile with a brand chart. Add one profile and you are ready.
        </Empty></div>
      </div>
    );
  }
  const available = brands.filter((b) => b.charts[garment]);
  const chosenBrand = available.find((b) => b.id === brandId) || null;
  const locked = (brand) => brand.custom && user.plan !== 'pro';

  const run = async (event) => {
    event.preventDefault();
    if (!chosenBrand) { setFailure({ message: 'Choose a brand chart.' }); return; }
    setBusy(true); setFailure(null);
    try {
      const body = { garment, brand_id: chosenBrand.id, fit };
      if (source) body.from_check = source.id; else body.profile_id = profileId;
      const out = await api('/checks', { method: 'POST', body });
      setUser(out.user);
      navigate(`/app/checks/${out.check.id}`);
    } catch (err) { setFailure(err); setBusy(false); }
  };

  return (
    <form className="page" onSubmit={run}>
      <PageHead eyebrow="New size check" title={source ? 'Try another brand' : 'What are you buying?'}>
        {source ? `Same measurements as your ${source.brand.name} check (${source.profile.name}).` : 'Four quick choices. The answer is computed on our own server in an instant.'}
      </PageHead>

      {!source && (
        <section className="card">
          <div className="step-title"><span className="n">01</span><h2>Who is it for?</h2></div>
          <div className="choices wide" role="radiogroup" aria-label="Profile">
            {profiles.map((p) => (
              <label key={p.id} className="choice">
                <input type="radio" name="profile" checked={profileId === p.id} onChange={() => setProfileId(p.id)} />
                <span className="box"><span className="name">{p.name}</span><span className="small muted">{RANGE_LABEL[p.range]}</span></span>
              </label>
            ))}
          </div>
          <p className="small after"><a className="inline" href="#/app/profiles">Edit profiles</a></p>
        </section>
      )}

      <section className="card">
        <div className="step-title"><span className="n">{source ? '01' : '02'}</span><h2>Garment</h2></div>
        <div className="choices" role="radiogroup" aria-label="Garment">
          {config.garments.map((g) => (
            <label key={g.id} className="choice">
              <input type="radio" name="garment" checked={garment === g.id} onChange={() => { setGarment(g.id); setBrandId(null); }} />
              <span className="box"><GarmentIcon garment={g.id} /><span className="name">{g.label}</span>
                <span className="small muted">{g.areas.map((a) => a.label.toLowerCase()).join(', ')}</span></span>
            </label>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="step-title"><span className="n">{source ? '02' : '03'}</span><h2>Brand chart</h2></div>
        {available.length === 0
          ? <p className="muted">No chart in the library has this garment yet. <a className="inline" href="#/app/charts">Add your own chart</a>.</p>
          : (
            <div className="choices wide" role="radiogroup" aria-label="Brand chart">
              {available.map((b) => (
                <label key={b.id} className="choice">
                  <input type="radio" name="brand" checked={brandId === b.id} disabled={locked(b)} onChange={() => setBrandId(b.id)} />
                  <span className="box">
                    <span className="spread"><span className="name">{b.name}</span><span className={`tag ${b.custom ? 'pro' : ''}`}>{b.custom ? 'yours' : RANGE_LABEL[b.range]}</span></span>
                    <span className="small muted">{locked(b) ? 'Custom charts need the Pro plan.' : b.blurb}</span>
                    <span className="small mono muted">{b.charts[garment].sizes.map((s) => s.label).join(' ')}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
      </section>

      <section className="card stack">
        <div className="step-title flat"><span className="n">{source ? '03' : '04'}</span><h2>How do you like it to fit?</h2></div>
        <Segmented legend="Fit preference" name="fit" value={fit} onChange={setFit} options={FIT_OPTIONS} />
        <ErrorNote error={failure} />
        {(failure?.code === 'check_limit' || failure?.code === 'pro_required') && <a className="btn" href="#/app/billing">See plans</a>}
        <div><button className="btn primary" disabled={busy}>{busy ? 'Measuring…' : 'Get my size'}</button></div>
      </section>
    </form>
  );
}
