// Admin: totals, 14-day activity, plan split, users. Read-only with masked emails in demo mode.
import { useState } from 'react';
import { api } from '../api.js';
import { ErrorNote, Loading, PageHead, useLoad } from '../ui.jsx';
import { fmtDate } from '../units.js';

function Bars({ days, field, label }) {
  const max = Math.max(1, ...days.map((d) => d[field]));
  const total = days.reduce((sum, d) => sum + d[field], 0);
  return (
    <section className="card">
      <div className="card-head"><h2>{label}</h2><span className="small muted"><span className="mono">{total}</span> in 14 days</span></div>
      <div className="bars" role="img" aria-label={`${label}, last 14 days: ${days.map((d) => `${d.day.slice(5)} ${d[field]}`).join(', ')}`}>
        {days.map((d, i) => (
          <div key={d.day} className={i === days.length - 1 ? 'today' : ''} title={`${d.day}: ${d[field]}`}><i style={{ height: `${(d[field] / max) * 100}%` }} /></div>
        ))}
      </div>
      <div className="bars-axis"><span>{days[0].day.slice(5)}</span><span>peak {max}</span><span>today</span></div>
    </section>
  );
}

export default function Admin() {
  const { data, error, loading, reload } = useLoad(() => api('/admin/overview'));
  const [failure, setFailure] = useState(null);
  const [pending, setPending] = useState(null);
  const act = async (fn) => { setFailure(null); try { await fn(); setPending(null); reload(); } catch (err) { setFailure(err); } };
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (error) return <div className="page narrow"><PageHead eyebrow="Admin" title="Admin" /><ErrorNote error={error} onRetry={error.status === 403 ? undefined : reload} /></div>;
  const { totals, days, users } = data;
  const proShare = totals.users ? (totals.pro / totals.users) * 100 : 0;
  return (
    <div className="page">
      <PageHead eyebrow="Admin" title={data.read_only ? 'Admin (demo view)' : 'Admin'}>
        {data.read_only ? 'Read-only: emails are masked and nothing can be changed here. Outside demo mode the admin can suspend and delete users.' : 'You are the admin of this install.'}
      </PageHead>
      <ErrorNote error={failure} />
      <div className="cols-4">
        <div className="card stat"><span className="eyebrow">Users</span><span className="num">{totals.users}</span><span className="small muted">{totals.signups_today} today</span></div>
        <div className="card stat"><span className="eyebrow">Size checks</span><span className="num">{totals.checks}</span><span className="small muted">{totals.checks_today} today</span></div>
        <div className="card stat"><span className="eyebrow">Profiles</span><span className="num">{totals.profiles}</span><span className="small muted">saved</span></div>
        <div className="card stat"><span className="eyebrow">Plan split</span><span className="num">{totals.pro}<small>Pro</small></span>
          <div className="split" role="img" aria-label={`${totals.free} Free, ${totals.pro} Pro`}><i style={{ width: `${100 - proShare}%` }} /><i style={{ width: `${proShare}%` }} /></div>
          <span className="small muted">{totals.free} Free · {totals.pro} Pro</span></div>
      </div>
      <div className="cols-2">
        <Bars days={days} field="signups" label="Sign-ups per day" />
        <Bars days={days} field="checks" label="Size checks per day" />
      </div>
      <section className="card flush" aria-labelledby="users">
        <div className="card-head pad"><h2 id="users">Users</h2><span className="small muted">Latest {users.length}</span></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Email</th><th>Plan</th><th>Joined</th><th>Checks</th><th>Status</th>{!data.read_only && <th>Actions</th>}</tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="num">{u.email} {u.you && <span className="tag">you</span>}</td>
                  <td>{u.plan === 'pro' ? <span className="tag pro">Pro</span> : 'Free'}</td>
                  <td>{fmtDate(u.created_at)}</td>
                  <td className="num">{u.checks}</td>
                  <td>{u.suspended ? <span className="tag tight">suspended</span> : <span className="tag good">active</span>}</td>
                  {!data.read_only && (
                    <td>{u.you ? <span className="small muted">Use Settings</span> : pending === u.id
                      ? <span className="row"><button type="button" className="btn small danger" onClick={() => act(() => api(`/admin/users/${u.id}`, { method: 'DELETE' }))}>Delete for good</button><button type="button" className="btn small quiet" onClick={() => setPending(null)}>Keep</button></span>
                      : <span className="row"><button type="button" className="btn small quiet" onClick={() => act(() => api(`/admin/users/${u.id}/suspend`, { method: 'POST', body: { suspended: !u.suspended } }))}>{u.suspended ? 'Unsuspend' : 'Suspend'}</button><button type="button" className="btn small quiet" onClick={() => setPending(u.id)}>Delete</button></span>}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
