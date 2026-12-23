import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

const labels: Record<string, string> = {
  topgg_ai: 'Top.gg ad · AI Assistant', topgg_paid: 'Top.gg ads · other paid tags',
  topgg: 'Top.gg listing invite', topgg_ref: 'Top.gg referral · unclassified',
  youtube: 'YouTube', direct: 'Direct / no referrer', referral: 'Other referrals',
  website: 'Website · source unavailable', unknown: 'Unattributed',
};
export const sourceLabel = (source: string) => labels[source] ?? 'Unattributed';
type Channel = {
  source: string; arrivals: number | null; starts: number; authorized: number;
  installs: number; eligible: number; retained: number; paid: number;
};
type Daily = { source: string; day: string; impressions: number; clicks: number; spend_cents: number };
type Report = { today: string; entries: Daily[]; sources: Channel[] };
const number = (n: number | null) => n == null ? '—' : n.toLocaleString();
const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
const cost = (cents: number, total: number) => total ? euro.format(cents / 100 / total) : '—';
const endpoint = (days: number) => '/api/admin/growth/acquisition?days=' + days;

function DailyForm({ source, day, entry, days }: {
  source: string; day: string; entry?: Daily; days: number;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (row: Daily) => api.fetch<Report>(endpoint(days), { method: 'PUT', body: JSON.stringify(row) }),
    onSuccess: report => {
      client.setQueryData(['acquisition', days], report);
      void client.invalidateQueries({ queryKey: ['acquisition'] });
    },
  });
  return <form className="growth-controls" onChange={() => save.reset()} onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save.mutate({ source, day, impressions: Number(fields.get('impressions')), clicks: Number(fields.get('clicks')),
      spend_cents: Math.round(Number(fields.get('spend')) * 100) });
  }}>
    <label>Impressions<input name="impressions" type="number" required min="0" max="1000000000" defaultValue={entry?.impressions} /></label>
    <label>Clicks<input name="clicks" type="number" required min="0" max="1000000000" defaultValue={entry?.clicks} /></label>
    <label>Spend (€)<input name="spend" type="number" required min="0" max="10000000" step="0.01"
      defaultValue={entry && (entry.spend_cents / 100).toFixed(2)} /></label>
    <button disabled={save.isPending}>{entry ? 'Update daily totals' : 'Save daily totals'}</button>
    {save.isError && <span role="alert">{save.error.message}</span>}
    {save.isSuccess && <span role="status">Daily totals saved.</span>}
  </form>;
}

function Campaign({ report, days }: { report: Report; days: number }) {
  const [source, setSource] = useState('topgg_ai');
  const [day, setDay] = useState(report.today);
  const first = new Date(Date.parse(report.today) - (days - 1) * 86400000).toISOString().slice(0, 10);
  const selected = report.sources.find(row => row.source === source)!;
  const entries = report.entries.filter(row => row.source === source);
  const entry = entries.find(row => row.day === day);
  const impressions = entries.reduce((sum, r) => sum + r.impressions, 0);
  const clicks = entries.reduce((sum, r) => sum + r.clicks, 0);
  const cents = entries.reduce((sum, r) => sum + r.spend_cents, 0);
  const measures = [
    ['Impressions', number(impressions)], ['Clicks', number(clicks)],
    ['Click rate', impressions ? (100 * clicks / impressions).toFixed(2) + '%' : '—'],
    ['Spend', euro.format(cents / 100)], ['Cost per install', cost(cents, selected.installs)],
    ['Cost per retained install', cost(cents, selected.retained)],
  ];
  return <>
    <div className="growth-controls"><label>Campaign<select value={source} onChange={e => setSource(e.target.value)}>
      {['topgg_ai', 'topgg_paid'].map(s => <option key={s} value={s}>{sourceLabel(s)}</option>)}
    </select></label></div>
    {source === 'topgg_ai' && <p className="growth-note">Ad destination <code>https://acosmibot.com/?ac_campaign=topgg-ai</code></p>}
    <dl className="acquisition-costs">{measures.map(([title, value]) =>
      <div key={title}><dt>{title}</dt><dd>{entries.length ? value : '—'}</dd></div>)}</dl>
    <p className="growth-note">{entries.length} of {days} UTC days entered. Costs use entered spend and all installs in this period.
      Missing days can understate cost. Day-seven costs change as installs mature.</p>
    <details className="growth-coverage">
      <summary>Enter or correct Top.gg daily totals</summary>
      <p>Use one UTC day of actual results from Top.gg. Saving replaces that day’s numbers for this campaign. It never changes the ad budget.</p>
      <div className="growth-controls"><label>UTC day<input type="date" min={first} max={report.today} value={day}
        onChange={e => setDay(e.target.value)} /></label></div>
      {day >= first && day <= report.today
        ? <DailyForm key={source + day} source={source} day={day} entry={entry} days={days} />
        : <p role="alert">Choose a date within the selected period.</p>}
      {entries.length > 0 && <p>Recorded days {entries.map(row => <button key={row.day} type="button"
        onClick={() => setDay(row.day)}>{row.day}</button>)}</p>}
    </details>
  </>;
}

export function AcquisitionReport({ days }: { days: number }) {
  const { data, error, isPending } = useQuery({
    queryKey: ['acquisition', days], queryFn: () => api.fetch<Report>(endpoint(days)),
  });
  return <section className="acquisition" aria-label="Advertising performance">
    <h3>Advertising performance</h3>
    {isPending ? <p role="status">Loading campaign results…</p> : error ? <p role="alert">Campaign results unavailable. Try Refresh.</p> : <>
      <p className="growth-note">Last {days} days through {data.today} (UTC). Arrivals count visits with analytics consent. Invite starts and authorizations
        count attempts. Installs require a matching Discord join. Reinstalls start a new cycle.</p>
      <div className="growth-table-wrap"><table>
        <caption>Acquisition by source · installs grouped by join date</caption>
        <thead><tr>{['Source', 'Arrivals', 'Invite starts', 'Authorized', 'Installs', 'Kept at day 7', 'Paid'].map(title => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>{data.sources.map(row => <tr key={row.source}>
          <th scope="row" data-label="Source">{sourceLabel(row.source)}</th>
          <td data-label="Arrivals">{number(row.arrivals)}</td>
          <td data-label="Invite starts">{row.source === 'unknown' ? '—' : number(row.starts)}</td>
          <td data-label="Authorized">{row.source === 'unknown' ? '—' : number(row.authorized)}</td>
          <td data-label="Installs">{number(row.installs)}</td>
          <td data-label="Kept at day 7">{row.eligible ? number(row.retained) + ' / ' + number(row.eligible) : '—'}
            {row.installs > row.eligible && <small>{number(row.installs - row.eligible)} too recent</small>}</td>
          <td data-label="Paid">{number(row.paid)}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="growth-note">Day 7 counts installs that lasted seven days among those old enough to measure. Paid counts install cycles with a positive live subscription checkout since tracking began. Grants and renewals are excluded. Source labels describe links, not verified referrers.</p>
      <Campaign key={days} report={data} days={days} />
    </>}
  </section>;
}
