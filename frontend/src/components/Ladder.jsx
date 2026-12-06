// The size ladder: every size of the chart laid out on a tape for the garment's main
// measurement, with a marker where the body lands. Click a size to inspect its fit.
import { fmtLen, lenUnit, lenValue } from '../units.js';

export default function Ladder({ ladder, pick, runnerUp, viewing, onView, units }) {
  const { sizes, body_cm: body } = ladder;
  const low = Math.min(sizes[0].lo, body);
  const high = Math.max(sizes[sizes.length - 1].hi, body);
  const pad = (high - low) * 0.03;
  const min = low - pad;
  const span = high + pad - min;
  const pct = (value) => ((value - min) / span) * 100;
  const you = pct(body);
  const edge = you < 12 ? 'edge-l' : you > 88 ? 'edge-r' : '';
  return (
    <div className="ladder">
      <div className="ladder-track">
        <div className={`ladder-you ${edge}`} style={{ left: `${you}%` }}>
          <span>You: {fmtLen(body, units)}</span>
          <i />
        </div>
        {sizes.map((size, index) => {
          const classes = ['ladder-size'];
          if (index === 0) classes.push('first');
          if (index === sizes.length - 1) classes.push('last');
          if (size.label === pick) classes.push('pick');
          else if (size.label === runnerUp) classes.push('runner');
          if (size.label === viewing && viewing !== pick) classes.push('viewing');
          return (
            <button key={size.label} type="button" className={classes.join(' ')} aria-pressed={size.label === viewing}
              style={{ left: `${pct(size.lo)}%`, width: `${pct(size.hi) - pct(size.lo)}%` }}
              title={`${size.label}: ${lenValue(size.lo, units)} to ${fmtLen(size.hi, units)}, score ${Math.round(size.score)}`}
              onClick={() => onView?.(size.label)}>
              {size.label}
              <span className="sr-only">, {lenValue(size.lo, units)} to {fmtLen(size.hi, units)}, score {Math.round(size.score)} of 100</span>
            </button>
          );
        })}
        <div className="ladder-ticks" aria-hidden="true" />
      </div>
      <div className="ladder-scale" aria-hidden="true">
        <span>{lenValue(min, units, 0)}</span>
        <span>{ladder.label.toLowerCase()}, {lenUnit(units)}</span>
        <span>{lenValue(min + span, units, 0)}</span>
      </div>
    </div>
  );
}
