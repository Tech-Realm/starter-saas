// The public home page. The preview card is the real result component on sample data.
import Silhouette from '../components/Silhouette.jsx';
import Ladder from '../components/Ladder.jsx';
import { Confidence } from '../components/ResultView.jsx';
import { SAMPLE_RESULT } from '../sample.js';
import { Brand, useSession } from '../ui.jsx';
import { money } from '../units.js';

export function PlanCards({ plans, currency, current, action }) {
  return (
    <div className="plans">
      {plans.map((plan) => (
        <div key={plan.id} className={`card plan ${plan.id === 'pro' ? 'featured' : ''}`}>
          <div className="spread">
            <h3 className="eyebrow">{plan.name}</h3>
            {current === plan.id && <span className="tag">Your plan</span>}
          </div>
          <p className="price">{money(plan.price_cents, currency).replace('.00', '')}<small>/ month</small></p>
          <ul className="ticks">
            <li>{plan.checks_per_month == null ? 'Unlimited size checks' : `${plan.checks_per_month} size checks a month`}</li>
            <li>{plan.profiles === 1 ? '1 measurement profile' : `Up to ${plan.profiles} measurement profiles`}</li>
            <li>All sample brand charts and saved history</li>
            <li className={plan.custom_charts ? '' : 'no'}>Your own private size charts</li>
            <li className={plan.compare ? '' : 'no'}>Compare two brands side by side</li>
          </ul>
          {action?.(plan)}
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const { user, config } = useSession();
  const start = user ? '#/app' : '#/signup';
  return (
    <>
      <div className="wrap">
        <header className="site-head">
          <Brand />
          <nav className="row" aria-label="Account">
            {user
              ? <a className="btn" href="#/app">Open the app</a>
              : <><a className="btn quiet" href="#/login">Log in</a><a className="btn primary" href="#/signup">Sign up</a></>}
          </nav>
        </header>
      </div>
      <div className="tape" aria-hidden="true" />
      <main>
        <div className="wrap">
          <section className="hero">
            <div className="rise">
              <p className="eyebrow">Virtual sizing</p>
              <h1>Know your size <em>before</em> you order.</h1>
              <p className="lede">
                Give Tapewise a few measurements. It reads a brand's size chart the way a tailor would and tells you
                which size to take, how sure it is, and how each part will fit.
              </p>
              <div className="row">
                <a className="btn primary" href={start}>Find my size</a>
                <a className="btn quiet" href="#how">How it works</a>
              </div>
              <ul className="hero-proof">
                <li>Free plan, no card</li>
                <li>Works in cm or inches</li>
                <li>No tape measure? It can estimate</li>
              </ul>
            </div>
            <div className="card hero-card" aria-label="Example result">
              <div className="spread">
                <span className="eyebrow">Example: shirt, regular fit</span>
                <span className="tag">sample data</span>
              </div>
              <div className="hero-result">
                <div className="stack">
                  <div className="size-tag"><span className="eyebrow">Your size</span><span className="big">{SAMPLE_RESULT.size}</span></div>
                  <Confidence confidence={SAMPLE_RESULT.confidence} />
                  <p className="small muted">Runner-up {SAMPLE_RESULT.runner_up}. {SAMPLE_RESULT.summary.split(': ')[1]}</p>
                </div>
                <div className="figure">
                  <Silhouette garment="shirt" areas={SAMPLE_RESULT.areas} title="Example fit picture: chest and shoulders good, waist snug, length slightly long" />
                </div>
              </div>
              <Ladder ladder={SAMPLE_RESULT.ladder} pick={SAMPLE_RESULT.size} runnerUp={SAMPLE_RESULT.runner_up} viewing={SAMPLE_RESULT.size} units="cm" />
            </div>
          </section>
        </div>

        <section className="section" id="how">
          <div className="wrap">
            <p className="eyebrow">How it works</p>
            <h2>Three steps, about a minute.</h2>
            <ol className="steps">
              <li><h3>Add your measurements</h3><p>Height, weight and what you know of chest, waist, hips and inseam. Missing a number? Tapewise estimates it and says so.</p></li>
              <li><h3>Pick a garment and a brand</h3><p>T-shirt, shirt, jacket, jeans or dress, against any chart in the library, with the fit you like: slim, regular or relaxed.</p></li>
              <li><h3>Get a size you can explain</h3><p>The size, a runner-up, a confidence level and a note for every area, drawn on a figure so you can see where it is snug.</p></li>
            </ol>
          </div>
        </section>

        <section className="section" id="plans">
          <div className="wrap">
            <p className="eyebrow">Plans</p>
            <h2>Start free. Upgrade when you size for more people.</h2>
            <PlanCards plans={config.plans} currency={config.currency} action={(plan) => (
              <a className={`btn ${plan.id === 'pro' ? 'primary' : ''}`} href={start}>{plan.id === 'pro' ? 'Start with Pro' : 'Start free'}</a>
            )} />
            <p className="small muted plans-note">Checkout in this template is a test checkout: no real payment is taken.</p>
          </div>
        </section>

        <section className="section">
          <div className="wrap cta">
            <h2>Stop guessing between M and L.</h2>
            <a className="btn primary" href={start}>Create a free account</a>
          </div>
        </section>
      </main>
      <footer className="site-foot">
        <div className="wrap spread">
          <span>Tapewise is a fictional product: a starter template. Brands and charts are made up.</span>
          <span className="mono">cm · in</span>
        </div>
      </footer>
    </>
  );
}
