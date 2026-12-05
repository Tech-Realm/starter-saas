// A small stand-in for Stripe's hosted checkout page. Only served when Stripe runs on the local mock.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mockCheckoutPage(sess) {
  const amount = `$${(sess.amount_total / 100).toFixed(2)}`;
  const plan = sess.metadata.plan === 'team' ? 'Team' : 'Pro';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mock checkout</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121212;color:#ececea;font:16px/1.5 system-ui,sans-serif;padding:20px}
.c{width:min(420px,100%);background:#1b1b1b;border:1px solid #2c2c2c;border-radius:14px;padding:28px}
.b{display:inline-block;font:500 11px/1.4 ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:#efb548;border:1px solid #5a4520;border-radius:999px;padding:4px 10px}
h1{font:500 28px/1.1 Georgia,serif;margin:16px 0 4px}.m{color:#a3a3a1;font-size:14px}.row{display:flex;justify-content:space-between;border-top:1px solid #2c2c2c;padding:14px 0;margin-top:18px}
.card{border:1px solid #2c2c2c;border-radius:10px;padding:12px 14px;color:#a3a3a1;font:14px ui-monospace,monospace;margin:6px 0 18px}
button,a.x{display:block;width:100%;min-height:46px;border-radius:999px;border:0;background:#efb548;color:#121212;font:600 15px system-ui;cursor:pointer;text-align:center;text-decoration:none;line-height:46px}
a.x{background:none;color:#a3a3a1;margin-top:8px}</style></head><body><main class="c">
<span class="b">Mock checkout, no real money</span>
<h1>Starter SaaS ${plan}</h1><p class="m">${esc(sess.customer_email)} &middot; billed monthly</p>
<div class="row"><span>Due today</span><strong>${amount}</strong></div>
<div class="card">4242 4242 4242 4242 &middot; 12/34 &middot; 123</div>
<form method="post" action="/mock-checkout/${esc(sess.id)}/pay"><button type="submit">Pay ${amount}</button></form>
<a class="x" href="${esc(sess.cancel_url)}">Cancel</a></main></body></html>`;
}
