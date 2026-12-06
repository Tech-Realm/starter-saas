// Measurement profiles: the list and the editor (with "help me estimate").
import { useState } from 'react';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { Empty, ErrorNote, LengthField, Loading, PageHead, RANGE_LABEL, Segmented, SelectField, TextField, useLoad, useSession } from '../ui.jsx';
import { fmtLen, weightToKg, weightUnit, weightValue } from '../units.js';

const MEASURES = [
  ['chest', 'Chest / bust', 'Around the fullest part, tape level, arms down.'],
  ['waist', 'Waist', 'Around the narrowest part, above the navel.'],
  ['hips', 'Hips', 'Around the fullest part of the seat.'],
  ['inseam', 'Inseam', 'Crotch to floor along the inside of the leg.'],
  ['shoulder', 'Shoulder width (optional)', 'Across the back, shoulder point to shoulder point.'],
];
const BUILDS = [['slim', 'Slim'], ['average', 'Average'], ['athletic', 'Athletic'], ['broad', 'Broad']];

export function Profiles() {
  const { units, user } = useSession();
  const { data, error, loading, reload } = useLoad(() => api('/profiles'));
  const full = data && data.profiles.length >= data.limit;
  return (
    <div className="page">
      <PageHead eyebrow="Profiles" title="Measurement profiles"
        action={data && !full ? <a className="btn primary" href="#/app/profiles/new">Add a profile</a> : null}>
        One profile per person you buy clothes for.
      </PageHead>
      <ErrorNote error={error} onRetry={reload} />
      {loading && <Loading />}
      {data && data.profiles.length === 0 && (
        <div className="card"><Empty title="No profiles yet" action={<a className="btn primary" href="#/app/profiles/new">Add your measurements</a>}>
          Height and weight are enough to start. Tapewise can estimate the rest and will label it as an estimate.
        </Empty></div>
      )}
      {data && data.profiles.length > 0 && (
        <div className="cols-2">
          {data.profiles.map((p) => (
            <article key={p.id} className="card stack">
              <div className="spread"><h2>{p.name}</h2><span className="tag">{RANGE_LABEL[p.range]}</span></div>
              <dl className="facts">
                <div><dt>Height</dt><dd className="mono">{fmtLen(p.height, units)}</dd></div>
                {MEASURES.map(([key, label]) => (
                  <div key={key}><dt>{label.replace(' (optional)', '')} {p.estimated.includes(key) && <span className="tag est">estimate</span>}</dt>
                    <dd className="mono">{p[key] == null ? (p.weight ? 'estimated when needed' : 'not set') : fmtLen(p[key], units)}</dd></div>
                ))}
              </dl>
              <div className="row">
                <a className="btn primary" href={`#/app/new?profile=${p.id}`}>Size check</a>
                <a className="btn quiet" href={`#/app/profiles/${p.id}`}>Edit</a>
              </div>
            </article>
          ))}
        </div>
      )}
      {full && user.plan === 'free' && (
        <div className="note info">The Free plan keeps 1 profile. <a className="inline" href="#/app/billing">Pro</a> keeps up to 10, for family or clients.</div>
      )}
    </div>
  );
}

const BLANK = { name: '', range: 'mens', build: 'average', height: null, weight: null, chest: null, waist: null, hips: null, inseam: null, shoulder: null, estimated: [] };

export function ProfileEditor({ params }) {
  const isNew = params.id === 'new';
  const { data, error, loading, reload } = useLoad(() => (isNew ? Promise.resolve({ profile: BLANK }) : api(`/profiles/${params.id}`)), [params.id]);
  if (loading) return <div className="page narrow"><Loading /></div>;
  if (error) return <div className="page narrow"><ErrorNote error={error} onRetry={error.status === 404 ? undefined : reload} /><a className="btn" href="#/app/profiles">Back to profiles</a></div>;
  return <ProfileForm initial={data.profile} isNew={isNew} />;
}

function ProfileForm({ initial, isNew }) {
  const { units, user } = useSession();
  const [form, setForm] = useState({ ...initial, name: initial.name || (isNew ? (user.name.split(' ')[0] || 'Me') : '') });
  const [weightText, setWeightText] = useState(weightValue(initial.weight, units));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setMeasure = (key, value) => setForm((f) => ({ ...f, [key]: value, estimated: f.estimated.filter((k) => k !== key) }));
  const setWeight = (text) => {
    setWeightText(text);
    const number = parseFloat(text.replace(',', '.'));
    set('weight', text.trim() === '' || Number.isNaN(number) ? null : Math.round(weightToKg(number, units) * 10) / 10);
  };

  const estimate = async () => {
    setFailure(null); setNotice(null);
    if (!form.height || !form.weight) { setFailure({ message: 'Enter height and weight first. The estimate is based on them.' }); return; }
    try {
      const out = await api('/estimate', { method: 'POST', body: { height: form.height, weight: form.weight, range: form.range, build: form.build } });
      const filled = MEASURES.map(([key]) => key).filter((key) => form[key] == null || form.estimated.includes(key));
      if (filled.length === 0) { setNotice('Every measurement is already filled in by you, so nothing was estimated.'); return; }
      setForm((f) => {
        const next = { ...f, estimated: [...new Set([...f.estimated, ...filled])] };
        filled.forEach((key) => { next[key] = out.estimated[key]; });
        return next;
      });
      setNotice(`Estimated ${filled.length} measurement${filled.length === 1 ? '' : 's'} from height, weight and build. They are marked "estimate"; replace any of them with a real measurement when you can.`);
    } catch (err) { setFailure(err); }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.height) { setFailure({ message: 'Height is needed.' }); return; }
    setBusy(true); setFailure(null);
    try {
      const out = await api(isNew ? '/profiles' : `/profiles/${initial.id}`, { method: isNew ? 'POST' : 'PUT', body: form });
      navigate(isNew ? `/app/new?profile=${out.profile.id}` : '/app/profiles');
    } catch (err) { setFailure(err); setBusy(false); }
  };
  const remove = async () => {
    try { await api(`/profiles/${initial.id}`, { method: 'DELETE' }); navigate('/app/profiles'); } catch (err) { setFailure(err); }
  };

  return (
    <form className="page narrow" onSubmit={save} noValidate>
      <PageHead eyebrow="Profile" title={isNew ? 'Add your measurements' : `Edit ${initial.name}`}
        action={<a className="btn quiet" href="#/app/profiles">Cancel</a>}>
        Units: {units === 'in' ? 'inches and pounds' : 'centimetres and kilograms'}. <a className="inline" href="#/app/settings">Change</a>
      </PageHead>
      <section className="card stack">
        <h2>The basics</h2>
        <div className="form-grid">
          <TextField label="Profile name" required maxLength={40} value={form.name} onChange={(e) => set('name', e.target.value)} />
          <SelectField label="Usual size range" value={form.range} onChange={(e) => set('range', e.target.value)}
            options={[['mens', "Men's sizing"], ['womens', "Women's sizing"]]} hint="Used for estimates only. Any profile works with any brand." />
          <LengthField label="Height" cm={form.height} units={units} onChange={(v) => set('height', v)} required className="" />
          <div className="field">
            <label htmlFor="weight">Weight</label>
            <div className="with-unit">
              <input id="weight" className="input" inputMode="decimal" autoComplete="off" value={weightText} onChange={(e) => setWeight(e.target.value)} aria-describedby="weight-hint" />
              <span className="unit">{weightUnit(units)}</span>
            </div>
            <span id="weight-hint" className="hint">Optional. Only used to estimate missing measurements.</span>
          </div>
          <div className="wide"><Segmented legend="Build" name="build" value={form.build} onChange={(v) => set('build', v)} options={BUILDS} /></div>
        </div>
      </section>
      <section className="card stack">
        <div className="spread">
          <h2>Measurements</h2>
          <button type="button" className="btn" onClick={estimate}>Help me estimate</button>
        </div>
        <p className="small muted">Fill in what you know. Leave the rest empty, or let Tapewise estimate it from height, weight and build.</p>
        {notice && <div className="note info" role="status">{notice}</div>}
        <div className="form-grid">
          {MEASURES.map(([key, label, hint]) => (
            <LengthField key={key} label={label} hint={hint} cm={form[key]} units={units} onChange={(v) => setMeasure(key, v)}
              tag={form.estimated.includes(key) && form[key] != null ? <span className="tag est">estimate</span> : null} />
          ))}
        </div>
      </section>
      <ErrorNote error={failure} />
      <div className="spread">
        <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : isNew ? 'Save and pick a garment' : 'Save profile'}</button>
        {!isNew && (confirming
          ? <span className="row"><span className="small">Delete this profile? Past checks stay.</span><button type="button" className="btn small danger" onClick={remove}>Delete</button><button type="button" className="btn small quiet" onClick={() => setConfirming(false)}>Keep</button></span>
          : <button type="button" className="linkish small" onClick={() => setConfirming(true)}>Delete profile</button>)}
      </div>
    </form>
  );
}
