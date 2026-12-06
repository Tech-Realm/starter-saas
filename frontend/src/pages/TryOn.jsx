// Try-on preview (beta, mock). Off unless the server runs with TRYON_PREVIEW=1.
import { useState } from 'react';
import { api } from '../api.js';
import { ErrorNote, PageHead, SelectField, useSession } from '../ui.jsx';

const COLORS = [['#1d2530', 'Ink', 'c-ink'], ['#2b46c8', 'Cobalt', 'c-blue'], ['#b5432a', 'Clay', 'c-clay'], ['#5d7052', 'Moss', 'c-moss'], ['#e9dfc8', 'Cream', 'c-cream']];

export default function TryOn() {
  const { config } = useSession();
  const [garment, setGarment] = useState('tee');
  const [color, setColor] = useState(COLORS[1][0]);
  const [state, setState] = useState({ busy: false, error: null, out: null });
  if (!config.tryon) {
    return <div className="page narrow"><PageHead eyebrow="Beta" title="Try-on preview is off" /><p className="note">Start the server with TRYON_PREVIEW=1 to see this optional page.</p></div>;
  }
  const run = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: null, out: null });
    try { setState({ busy: false, error: null, out: await api('/tryon/preview', { method: 'POST', body: { garment, color } }) }); } catch (error) { setState({ busy: false, error, out: null }); }
  };
  return (
    <div className="page narrow">
      <PageHead eyebrow="Beta · mock" title="Try-on preview">An optional extra, separate from sizing.</PageHead>
      <div className="note info" role="note">
        <b>This is a mock.</b> A real try-on picture needs a paid image model, which this template does not call. The built-in mock draws a flat placeholder so the page can be built and tested for free. To connect your own model, see the seam in <span className="mono">backend/tryon.py</span>.
      </div>
      <form className="card stack" onSubmit={run}>
        <SelectField label="Garment" value={garment} onChange={(e) => setGarment(e.target.value)} options={config.garments.map((g) => [g.id, g.label])} />
        <fieldset className="field"><legend>Colour</legend>
          <div className="swatches">
            {COLORS.map(([value, name, cls]) => (
              <label key={value} className="swatch" title={name}>
                <input type="radio" name="color" checked={color === value} onChange={() => setColor(value)} aria-label={name} /><span className={cls} />
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorNote error={state.error} />
        <div><button className="btn primary" disabled={state.busy}>{state.busy ? 'Drawing…' : 'Make mock preview'}</button></div>
      </form>
      {state.out && (
        <figure className="card stack">
          <img className="tryon-img" alt={`Mock preview of a ${garment}, not a real try-on`} src={`data:image/svg+xml;utf8,${encodeURIComponent(state.out.svg)}`} />
          <figcaption className="small muted">Mock output from the <span className="mono">{state.out.provider}</span> provider. Not a real try-on.</figcaption>
        </figure>
      )}
    </div>
  );
}
