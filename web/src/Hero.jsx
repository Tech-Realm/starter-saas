import { useEffect, useRef } from 'react';
import { mountDotField } from './dotfield.js';

// Landing hero: the dot field carries the page; the copy sits in its calm centre.
export default function Hero({ onStart }) {
  const canvas = useRef(null);
  useEffect(() => mountDotField(canvas.current), []);
  return (
    <section className="hero">
      <canvas ref={canvas} className="hero-field" aria-hidden="true" />
      <div className="wrap hero-copy">
        <p className="eyebrow rise">Starter SaaS · Stripe · Supabase · OpenAI</p>
        <h1 className="rise d1">Launch copy, <em>written</em> in seconds.</h1>
        <p className="lede muted rise d2">Describe your product in one sentence. Tagline Studio writes three launch lines you can ship today. Sign up, try it free, upgrade when it earns it.</p>
        <div className="cta rise d3">
          <button className="btn primary" onClick={onStart}>Start free</button>
          <a className="btn" href="#pricing">See pricing</a>
        </div>
        <figure className="preview card rise d4" aria-label="Example output">
          <p className="eyebrow">Prompt</p>
          <p className="preview-prompt">A habit tracker for remote teams</p>
          <ol className="lines">
            <li>Built for remote teams: the calm way to keep habits on track.</li>
            <li>Habits for remote teams, minus the busywork.</li>
            <li>Less setup. More momentum.</li>
          </ol>
        </figure>
      </div>
    </section>
  );
}
