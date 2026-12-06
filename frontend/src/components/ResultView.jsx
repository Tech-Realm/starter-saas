// A full size result: the verdict, the fit picture, notes per area and the size ladder.
import { useState } from 'react';
import Silhouette from './Silhouette.jsx';
import Ladder from './Ladder.jsx';
import { areaNote, fmtLen } from '../units.js';
import { cap } from '../ui.jsx';

export function Confidence({ confidence }) {
  return (
    <div className="conf">
      <span className="eyebrow">Confidence</span>
      <div className="row">
        <div className={`conf-bar ${confidence.level}`} aria-hidden="true"><i /><i /><i /></div>
        <b>{cap(confidence.level)}</b>
        <span className="mono muted">{Math.round(confidence.value * 100)}%</span>
      </div>
    </div>
  );
}

export function FitNotes({ areas, units }) {
  return (
    <ul className="fit-notes">
      {areas.map((a) => (
        <li key={a.area}>
          <span className={`dot ${a.band} ${a.level === 1 ? 'mild' : ''}`} aria-hidden="true" />
          <span className="area">{a.label} {a.estimated && <span className="tag est">estimate</span>}</span>
          <span className={`tag ${a.band}`}>{a.word}</span>
          <span className="detail">
            {areaNote(a, units)}. You: <span className="mono">{fmtLen(a.body_cm, units)}</span>, this size is cut for{' '}
            <span className="mono">{fmtLen(a.range_cm[0], units)} to {fmtLen(a.range_cm[1], units)}</span>
            {a.kind === 'length' && a.area === 'length' ? ' of height' : ''}.
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function ResultView({ result, units, garmentLabel, compact = false }) {
  const [viewing, setViewing] = useState(result.size);
  const shown = result.sizes.find((s) => s.label === viewing) || result.sizes.find((s) => s.label === result.size);
  const isPick = shown.label === result.size;
  return (
    <div className="stack">
      <div className={`card flush ${compact ? '' : 'rise'}`}>
        <div className="result">
          <div className="verdict">
            <div className="size-tag">
              <span className="eyebrow">Your size</span>
              <span className="big" data-testid="size">{result.size}</span>
            </div>
            <Confidence confidence={result.confidence} />
            {result.runner_up && (
              <p className="small">
                <span className="eyebrow">Runner-up</span><br />
                <button type="button" className="linkish" onClick={() => setViewing(result.runner_up)}>
                  {result.runner_up}
                </button>{' '}
                <span className="muted">if you like it {rank(result) > 0 ? 'roomier' : 'closer'}</span>
              </p>
            )}
            {result.confidence.reasons.length > 0 && (
              <ul className="small muted stack-sm">
                {result.confidence.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            )}
          </div>
          <div className="figure">
            <span className="eyebrow">{isPick ? `Fit in ${shown.label}` : `What ${shown.label} would be like`}</span>
            <Silhouette garment={result.garment} areas={shown.areas}
              title={`${garmentLabel} in size ${shown.label}: ${shown.areas.map((a) => `${a.label} ${a.word}`).join(', ')}`} />
            <div className="legend" aria-hidden="true">
              <span><i className="sw-tight" />tight</span>
              <span><i className="sw-good" />good</span>
              <span><i className="sw-loose" />loose</span>
            </div>
          </div>
          <div className="fit-wrap stack">
            <div className="spread">
              <span className="eyebrow">Fit notes, size {shown.label} ({result.fit} fit)</span>
              {!isPick && <button type="button" className="linkish small" onClick={() => setViewing(result.size)}>Back to {result.size}</button>}
            </div>
            <FitNotes areas={shown.areas} units={units} />
            {result.skipped.length > 0 && (
              <p className="small muted">Not checked: {result.skipped.join(', ')} (no measurement on this profile).</p>
            )}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <h2>Where you land</h2>
          <span className="small muted">Tap a size to see how it would fit.</span>
        </div>
        <Ladder ladder={result.ladder} pick={result.size} runnerUp={result.runner_up} viewing={shown.label}
          onView={setViewing} units={units} />
      </div>
    </div>
  );
}

// +1 when the runner-up is a larger size than the pick, -1 when smaller.
function rank(result) {
  const labels = result.sizes.map((s) => s.label);
  return labels.indexOf(result.runner_up) - labels.indexOf(result.size);
}
