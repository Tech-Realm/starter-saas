// The chart library: sample brands to read, and your own private charts (Pro).
import { useState } from 'react';
import { api } from '../api.js';
import { ErrorNote, Loading, PageHead, RANGE_LABEL, SelectField, TextField, useLoad, useSession } from '../ui.jsx';
import { fmtRange, lenToCm, lenUnit, lenValue } from '../units.js';

function ChartTable({ garment, sizes, units }) {
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>Size</th>{garment.areas.map((a) => <th key={a.id}>{a.chart === 'height' ? 'Height' : a.label} ({lenUnit(units)})</th>)}</tr></thead>
        <tbody>
          {sizes.map((size) => (
            <tr key={size.label}><td><b>{size.label}</b></td>{garment.areas.map((a) => <td key={a.id} className="num">{fmtRange(size[a.chart], units)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const blankRows = (garment) => ['S', 'M', 'L'].map((label) => ({ label, ...Object.fromEntries(garment.areas.map((a) => [a.chart, ['', '']])) }));

function ChartEditor({ brand, onDone, onCancel }) {
  const { config, units } = useSession();
  const startGarment = brand ? Object.keys(brand.charts)[0] : 'tee';
  const spec = (id) => config.garments.find((g) => g.id === id);
  const [name, setName] = useState(brand?.name || '');
  const [garment, setGarment] = useState(startGarment);
  const [rows, setRows] = useState(() => (brand
    ? brand.charts[startGarment].sizes.map((s) => ({ label: s.label, ...Object.fromEntries(spec(startGarment).areas.map((a) => [a.chart, s[a.chart].map((v) => lenValue(v, units))])) }))
    : blankRows(spec('tee'))));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const areas = spec(garment).areas;
  const changeGarment = (id) => { setGarment(id); setRows(blankRows(spec(id))); };
  const setCell = (index, key, side, value) => setRows((all) => all.map((row, i) => {
    if (i !== index) return row;
    if (key === 'label') return { ...row, label: value };
    const pair = [...row[key]]; pair[side] = value;
    return { ...row, [key]: pair };
  }));
  const save = async (event) => {
    event.preventDefault();
    setFailure(null);
    const sizes = [];
    for (const row of rows) {
      const size = { label: row.label.trim() };
      for (const area of areas) {
        const pair = row[area.chart].map((text) => parseFloat(String(text).replace(',', '.')));
        if (pair.some(Number.isNaN)) { setFailure({ message: `Size ${row.label || '?'}: fill in min and max for ${area.label.toLowerCase()}.` }); return; }
        size[area.chart] = pair.map((v) => Math.round(lenToCm(v, units) * 10) / 10);
      }
      sizes.push(size);
    }
    setBusy(true);
    try {
      const out = await api(brand ? `/charts/custom/${brand.chart_id}` : '/charts/custom', { method: brand ? 'PUT' : 'POST', body: { name, garment, sizes } });
      onDone(out.brand);
    } catch (err) { setFailure(err); setBusy(false); }
  };
  return (
    <form className="card stack" onSubmit={save}>
      <h2>{brand ? 'Edit chart' : 'New private chart'}</h2>
      <div className="form-grid">
        <TextField label="Brand or chart name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField label="Garment" value={garment} disabled={Boolean(brand)} onChange={(e) => changeGarment(e.target.value)} options={config.garments.map((g) => [g.id, g.label])} />
      </div>
      <p className="small muted">For each size, enter the body range it is made for, smallest size first, in {lenUnit(units)}. "Height" is the height range the length suits.</p>
      <div className="table-scroll">
        <table className="chart-editor">
          <thead><tr><th>Size</th>{areas.map((a) => <th key={a.id}>{a.chart === 'height' ? 'Height' : a.label} min / max</th>)}<th><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <td><input className="input" aria-label={`Size ${index + 1} label`} maxLength={8} required value={row.label} onChange={(e) => setCell(index, 'label', 0, e.target.value)} /></td>
                {areas.map((a) => (
                  <td key={a.id}><div className="pair">
                    {[0, 1].map((side) => (
                      <input key={side} className="input" inputMode="decimal" required aria-label={`${row.label || `Size ${index + 1}`} ${a.label} ${side ? 'max' : 'min'}`}
                        value={row[a.chart][side]} onChange={(e) => setCell(index, a.chart, side, e.target.value)} />
                    ))}
                  </div></td>
                ))}
                <td><button type="button" className="btn small quiet" disabled={rows.length <= 2} aria-label={`Remove size ${row.label || index + 1}`} onClick={() => setRows(rows.filter((_, i) => i !== index))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div><button type="button" className="btn small quiet" disabled={rows.length >= 12}
        onClick={() => setRows([...rows, { label: '', ...Object.fromEntries(areas.map((a) => [a.chart, ['', '']])) }])}>Add a size</button></div>
      <ErrorNote error={failure} />
      <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save chart'}</button><button type="button" className="btn quiet" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function Charts() {
  const { config, units, user } = useSession();
  const { data, error, loading, reload } = useLoad(() => api('/charts'));
  const [editing, setEditing] = useState(null);   // null | 'new' | brand
  const [open, setOpen] = useState(null);
  const [failure, setFailure] = useState(null);
  const isPro = user.plan === 'pro';
  const remove = async (brand) => {
    try { await api(`/charts/custom/${brand.chart_id}`, { method: 'DELETE' }); reload(); } catch (err) { setFailure(err); }
  };
  const custom = data ? data.brands.filter((b) => b.custom) : [];
  const samples = data ? data.brands.filter((b) => !b.custom) : [];
  const garmentOf = (id) => config.garments.find((g) => g.id === id);
  return (
    <div className="page">
      <PageHead eyebrow="Size charts" title="Chart library">Every chart lists the body range each size is made for.</PageHead>
      <ErrorNote error={error || failure} onRetry={error ? reload : undefined} />
      {loading && <Loading />}
      {data && (
        <>
          <section className="stack" aria-labelledby="mine">
            <div className="spread">
              <h2 id="mine">Your charts <span className="tag pro">Pro</span></h2>
              {isPro && !editing && <button type="button" className="btn primary" onClick={() => setEditing('new')}>Add a chart</button>}
            </div>
            {editing && <ChartEditor brand={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
            {!editing && custom.length === 0 && (
              <div className="card stitched">
                <p>{isPro ? 'No private charts yet. Add the size chart of a brand you buy from, or your own label, and it shows up in every size check. Only you can see it.' : 'On Pro you can add any brand\'s chart yourself: type in its size table once and use it in every check. Private to your account.'}</p>
                {!isPro && <p className="after"><a className="btn" href="#/app/billing">See plans</a></p>}
              </div>
            )}
            {!editing && custom.map((brand) => {
              const garment = garmentOf(Object.keys(brand.charts)[0]);
              return (
                <article key={brand.id} className="card stack">
                  <div className="spread">
                    <div><h3>{brand.name}</h3><span className="small muted">{garment.label} · private to you{!isPro && ' · locked on the Free plan'}</span></div>
                    <div className="row">
                      {isPro && <button type="button" className="btn small quiet" onClick={() => setEditing(brand)}>Edit</button>}
                      <button type="button" className="btn small quiet" onClick={() => remove(brand)}>Delete</button>
                    </div>
                  </div>
                  <ChartTable garment={garment} sizes={brand.charts[garment.id].sizes} units={units} />
                </article>
              );
            })}
          </section>
          <section className="stack" aria-labelledby="samples">
            <h2 id="samples">Sample brands</h2>
            <p className="small muted">Made-up brands with invented numbers, here so the app works out of the box.</p>
            {samples.map((brand) => (
              <article key={brand.id} className="card stack">
                <div className="spread">
                  <div><h3>{brand.name}</h3><span className="small muted">{RANGE_LABEL[brand.range]} · {brand.blurb}</span></div>
                </div>
                <div className="row">
                  {Object.keys(brand.charts).map((id) => {
                    const key = `${brand.id}:${id}`;
                    return <button key={id} type="button" className={`btn small ${open === key ? 'on' : 'quiet'}`} aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{garmentOf(id).label}</button>;
                  })}
                </div>
                {open?.startsWith(`${brand.id}:`) && <ChartTable garment={garmentOf(open.split(':')[1])} sizes={brand.charts[open.split(':')[1]].sizes} units={units} />}
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
