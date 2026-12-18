import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getEventHorizonPerf, type EventHorizonPerfHistogram } from '@/api/eventHorizonPerf';
import {
  FPS_BUCKETS,
  WINDOW_OPTIONS,
  deviceRows,
  fpsByGpuRows,
  fpsByTierRows,
  fpsBucketLabel,
  fpsRows,
  gpuRows,
  modeRows,
  refreshRows,
  scaleRows,
  summarize,
  tierRows,
  type BreakdownRow,
  type WindowDays,
} from './eventHorizonPerfData';

function BreakdownTable({ caption, groupLabel, rows, showMet = false }: {
  caption: string;
  groupLabel: string;
  rows: BreakdownRow[];
  showMet?: boolean;
}) {
  return (
    <div className="eh-perf-table-wrap">
      <table className="eh-perf-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{groupLabel}</th>
            <th scope="col">Samples</th>
            <th scope="col">Share</th>
            {showMet && <th scope="col">Met target</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{row.samples.toLocaleString()}</td>
              <td>{row.shareText}</td>
              {showMet && <td>{row.metText}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DistributionTable({ histogram }: { histogram: EventHorizonPerfHistogram }) {
  const rows = fpsRows(histogram);
  return (
    <div className="eh-perf-table-wrap">
      <table className="eh-perf-table">
        <caption>Frame-rate distribution</caption>
        <thead>
          <tr>
            <th scope="col">Frame rate</th>
            <th scope="col">Samples</th>
            <th scope="col">Share</th>
            <th scope="col">Bar</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{row.samples.toLocaleString()}</td>
              <td>{row.shareText}</td>
              <td className="eh-perf-bar-cell">
                <div className="eh-perf-bar" aria-hidden="true">
                  <span className="eh-perf-bar-fill" style={{ width: `${row.share}%` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CrossTable({ caption, groupLabel, rows }: {
  caption: string;
  groupLabel: string;
  rows: ReturnType<typeof fpsByGpuRows>;
}) {
  return (
    <div className="eh-perf-table-wrap">
      <table className="eh-perf-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{groupLabel}</th>
            <th scope="col">Samples</th>
            {FPS_BUCKETS.map((bucket) => (
              <th scope="col" key={bucket}>{fpsBucketLabel(bucket)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{row.samples.toLocaleString()}</td>
              {row.cells.map((cell) => (
                <td key={cell.bucket}>{row.samples > 0 ? `${cell.shareText} (${cell.count.toLocaleString()})` : '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EventHorizonPerf() {
  const [days, setDays] = useState<WindowDays>(14);
  const query = useQuery({
    queryKey: ['admin', 'event-horizon-perf', days],
    queryFn: () => getEventHorizonPerf(days),
  });
  const data = query.data?.data;
  const histogram = data?.summary;
  const totals = histogram ? summarize(histogram) : null;

  return (
    <section className="eh-perf" aria-labelledby="eh-perf-heading">
      <div className="eh-perf-header">
        <h4 id="eh-perf-heading">Event Horizon performance</h4>
        <div className="eh-perf-window">
          <label htmlFor="eh-perf-window-select">Window</label>
          <select
            id="eh-perf-window-select"
            value={days}
            disabled={query.isFetching}
            onChange={(event) => setDays(Number(event.target.value) as WindowDays)}
          >
            {WINDOW_OPTIONS.map((option) => (
              <option key={option} value={option}>Last {option} days</option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-muted">
        Anonymous frame-rate samples from players' machines. A sample meets target when its frame rate reaches at least 95% of its goal.
      </p>

      {query.isError ? (
        <div role="alert" className="eh-perf-error">
          <p>Could not load performance samples.</p>
          <button type="button" className="btn btn-secondary" onClick={() => query.refetch()}>Retry</button>
        </div>
      ) : !histogram || !data || !totals ? (
        <p role="status">Loading performance samples…</p>
      ) : histogram.samples === 0 ? (
        <p role="status">No samples in this window yet</p>
      ) : (
        <>
          <p className="text-muted small">{data.from} to {data.to} ({data.days} days)</p>
          <dl className="eh-perf-summary">
            <div>
              <dt>Total samples</dt>
              <dd>{totals.samples.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Met frame-rate target</dt>
              <dd>
                {totals.metText}
                <span className="text-muted small"> ({totals.met.toLocaleString()} of {totals.samples.toLocaleString()})</span>
              </dd>
            </div>
          </dl>

          <DistributionTable histogram={histogram} />
          <BreakdownTable caption="By quality tier" groupLabel="Quality tier" rows={tierRows(histogram)} showMet />
          <BreakdownTable caption="By GPU class" groupLabel="GPU class" rows={gpuRows(histogram)} showMet />
          <BreakdownTable caption="By refresh rate" groupLabel="Refresh rate" rows={refreshRows(histogram)} />
          <BreakdownTable caption="By resolution scale" groupLabel="Resolution scale" rows={scaleRows(histogram)} />
          <BreakdownTable caption="Auto versus manual quality" groupLabel="Quality setting" rows={modeRows(histogram)} />
          <BreakdownTable caption="Desktop versus mobile" groupLabel="Device" rows={deviceRows(histogram)} />
          <CrossTable caption="Frame rate by GPU class (share of each GPU's samples)" groupLabel="GPU class" rows={fpsByGpuRows(histogram)} />
          <CrossTable caption="Frame rate by quality tier (share of each tier's samples)" groupLabel="Quality tier" rows={fpsByTierRows(histogram)} />
        </>
      )}
    </section>
  );
}
