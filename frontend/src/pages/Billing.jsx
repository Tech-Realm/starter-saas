// Plan, usage, invoices, and the test checkout. No real card data is ever asked for.
import { useState } from 'react';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { ErrorNote, Loading, PageHead, useLoad, useSession } from '../ui.jsx';
import { fmtDate, money } from '../units.js';
import { PlanCards } from './Home.jsx';

export function Billing() {
  const { user, setUser } = useSession();
  const { data, error, loading, reload } = useLoad(() => api('/billing'));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const upgrade = async () => {
    setBusy(true); setFailure(null);
    try {
      const out = await api('/billing/checkout', { method: 'POST', body: { plan: 'pro' } });
      if (out.checkout.redirect_url) window.location.assign(out.checkout.redirect_url);
      else navigate(`/app/checkout/${out.checkout.id}`);
    } catch (err) { setFailure(err); setBusy(false); }
  };
  const cancel = async () => {
    setBusy(true); setFailure(null);
    try { setUser((await api('/billing/cancel', { method: 'POST' })).user); setConfirming(false); reload(); } catch (err) { setFailure(err); }
    setBusy(false);
  };
  return (
    <div className="page">
      <PageHead eyebrow="Plan and billing" title={`You are on ${user.limits.name}`}>
        {user.plan === 'pro' ? `Pro since ${fmtDate(user.plan_since)}. Unlimited size checks, up to 10 profiles, your own charts and brand compare.` : `${user.usage.checks} of ${user.usage.checks_limit} size checks used this month.`}
      </PageHead>
      <ErrorNote error={error || failure} onRetry={error ? reload : undefined} />
      {loading && <Loading />}
      {data && (
        <>
          <PlanCards plans={data.plans} currency={data.currency} current={user.plan} action={(plan) => {
            if (plan.id === 'pro' && user.plan !== 'pro') return <button type="button" className="btn primary" disabled={busy} onClick={upgrade}>Upgrade to Pro</button>;
            if (plan.id === 'pro') {
              return confirming
                ? <div className="stack"><p className="small">Go back to Free now? Extra profiles and your charts are kept but locked.</p><div className="row"><button type="button" className="btn small danger" disabled={busy} onClick={cancel}>Yes, cancel Pro</button><button type="button" className="btn small quiet" onClick={() => setConfirming(false)}>Keep Pro</button></div></div>
                : <button type="button" className="btn quiet" onClick={() => setConfirming(true)}>Cancel plan</button>;
            }
            return null;
          }} />
          {data.provider === 'mock' && <p className="note">Billing runs on the built-in test provider: no real payment is taken and no card data is stored.</p>}
          <section className="card flush" aria-labelledby="invoices">
            <div className="card-head pad"><h2 id="invoices">Invoices</h2></div>
            {data.invoices.length === 0
              ? <p className="muted pad-x pad-b">No invoices yet. They appear here after an upgrade.</p>
              : (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Number</th><th>Date</th><th>For</th><th>Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {data.invoices.map((inv) => (
                        <tr key={inv.id}><td className="num">{inv.number}</td><td>{fmtDate(inv.created_at)}</td><td>{inv.description}</td>
                          <td className="num">{money(inv.amount_cents, inv.currency)}</td>
                          <td><span className="tag good">{inv.status}</span> {inv.test_mode && <span className="tag">test</span>}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </section>
        </>
      )}
    </div>
  );
}

export function Checkout({ params }) {
  const { user, setUser } = useSession();
  const { data, error, loading } = useLoad(() => api(`/billing/checkout/${params.id}`), [params.id]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [receipt, setReceipt] = useState(null);
  if (loading) return <div className="page narrow"><Loading label="Opening checkout" /></div>;
  if (error) return <div className="page narrow"><ErrorNote error={error} /><a className="btn" href="#/app/billing">Back to billing</a></div>;
  const { checkout } = data;
  const price = money(checkout.amount_cents, checkout.currency);
  const pay = async (event) => {
    event.preventDefault();
    setBusy(true); setFailure(null);
    try {
      const out = await api(`/billing/checkout/${checkout.id}/confirm`, { method: 'POST' });
      setUser(out.user); setReceipt(out.invoice);
    } catch (err) { setFailure(err); }
    setBusy(false);
  };
  if (receipt || checkout.status === 'paid') {
    return (
      <div className="page narrow">
        <div className="card receipt rise">
          <span className="check-mark" aria-hidden="true" />
          <h1>You are on Pro</h1>
          {receipt
            ? <p className="muted">Receipt <span className="mono">{receipt.number}</span> · {receipt.description} · {money(receipt.amount_cents, receipt.currency)} · test payment, nothing was charged.</p>
            : <p className="muted">This checkout is already paid.</p>}
          <div className="row"><a className="btn primary" href="#/app/new">Run a size check</a><a className="btn quiet" href="#/app/billing">See invoices</a></div>
        </div>
      </div>
    );
  }
  return (
    <div className="page">
      <PageHead eyebrow="Checkout" title={`Upgrade to ${checkout.plan_name}`} action={<a className="btn quiet" href="#/app/billing">Cancel</a>} />
      <div className="note info" role="note"><b>Test checkout: no real payment.</b> This template takes no card data. The details below are fixed test values and nothing is charged.</div>
      <div className="checkout">
        <form className="card stack" onSubmit={pay}>
          <h2>Payment details</h2>
          <div className="form-grid">
            <div className="field wide"><label htmlFor="co-email">Receipt to</label><input id="co-email" className="input" readOnly value={user.email} /></div>
            <div className="field wide"><label htmlFor="co-card">Card (test value, cannot be changed)</label><input id="co-card" className="input mono" readOnly value="TEST CARD •••• 0000" /></div>
            <div className="field"><label htmlFor="co-exp">Expiry</label><input id="co-exp" className="input mono" readOnly value="TEST" /></div>
            <div className="field"><label htmlFor="co-cvc">Security code</label><input id="co-cvc" className="input mono" readOnly value="TEST" /></div>
          </div>
          <ErrorNote error={failure} />
          <button className="btn primary block" disabled={busy}>{busy ? 'Paying…' : `Pay ${price} (test)`}</button>
          <p className="small muted">Renews monthly until cancelled. Cancel any time from Plan and billing.</p>
        </form>
        <aside className="card stack" aria-label="Order summary">
          <h2>Order</h2>
          <div>
            <div className="summary-row"><span>{checkout.plan_name} plan, monthly</span><span className="mono">{price}</span></div>
            <div className="summary-row"><span>Tax</span><span className="mono">{money(0, checkout.currency)}</span></div>
            <div className="summary-row total"><span>Due today</span><span className="mono">{price}</span></div>
          </div>
          <ul className="ticks small"><li>Unlimited size checks</li><li>Up to 10 profiles</li><li>Your own private charts</li><li>Compare two brands</li></ul>
        </aside>
      </div>
    </div>
  );
}
