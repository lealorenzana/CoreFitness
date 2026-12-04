import { useEffect, useState } from 'react';
import { Clock, TrendUp, UsersThree } from '@phosphor-icons/react';
import { BANDS, BAND_LABEL, getGymTraffic, type Band, type TrafficCell } from '../../lib/api/gymTraffic';
import { Eyebrow, Panel, SectionHead } from './noc';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const averageLabel = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** The band a clock hour falls in — the same edges `gym_traffic()` uses. */
function bandOf(h: number): Band {
  return h < 8 ? '6am' : h < 11 ? '9am' : h < 14 ? '12pm' : h < 17 ? '3pm' : h < 20 ? '6pm' : '9pm';
}

/**
 * "When is it quiet?" (2026-09-19) — the last 30 days of check-ins by weekday
 * and time band, from `gym_traffic()` (0091): counts only, nobody named. The
 * admin Dashboard's heatmap reads the same function, so a member and the desk
 * see one picture of the gym.
 *
 * Bars are **average check-ins in that band on that weekday**, and the busiest
 * band is the scale — a relative picture, labelled as one.
 */
export default function GymTrafficCard() {
  const [cells, setCells] = useState<TrafficCell[] | null | undefined>(undefined);
  const [now] = useState(() => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila', weekday: 'short', hour: 'numeric', hourCycle: 'h23',
    }).formatToParts(new Date());
    return {
      dow: DAY.indexOf(parts.find(part => part.type === 'weekday')?.value ?? ''),
      hour: Number(parts.find(part => part.type === 'hour')?.value),
    };
  });
  const [dow, setDow] = useState(now.dow);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const c = await getGymTraffic(30);
      if (alive) setCells(c);
    })();
    return () => { alive = false; };
  }, []);

  if (cells == null) return (
    <Panel className="attendance-traffic" filled>
      <p role="status">{cells === undefined ? 'Loading gym traffic…' : 'Gym traffic is unavailable.'}</p>
    </Panel>
  );

  const avg = (band: Band) => {
    const c = cells.find((x) => x.dow === dow && x.band === band);
    return c && c.weeks > 0 ? c.visits / c.weeks : 0;
  };
  const values = BANDS.map(avg);
  const max = Math.max(...values);
  const total = cells.filter((c) => c.dow === dow).reduce((s, c) => s + c.visits, 0);
  const isToday = dow === now.dow;
  const nowBand = bandOf(now.hour);

  // Quietest band that anyone uses at all; busiest band outright.
  const used = BANDS.filter((b) => avg(b) > 0);
  const quietest = used.length ? used.reduce((a, b) => (avg(b) < avg(a) ? b : a)) : null;
  const busiest = used.length ? used.reduce((a, b) => (avg(b) > avg(a) ? b : a)) : null;
  const weeklyTraffic = DAY_ORDER.map(day => {
    const dayCells = cells.filter(cell => cell.dow === day);
    const visits = dayCells.reduce((sum, cell) => sum + cell.visits, 0);
    const weeks = dayCells[0]?.weeks ?? 0;
    return { day, average: visits >= 3 && weeks > 0 ? visits / weeks : null };
  });
  const maxDaily = Math.max(1, ...weeklyTraffic.map(item => item.average ?? 0));
  const windows = quietest && busiest
    ? [
      { label: 'Lighter traffic', icon: Clock, bands: used.filter(band => avg(band) === avg(quietest)) },
      { label: 'Higher traffic', icon: TrendUp, bands: used.filter(band => avg(band) === avg(busiest)) },
    ]
    : [];
  const variesByTime = quietest && busiest && avg(quietest) < avg(busiest);

  return (
    <>
      <Panel className="attendance-traffic" filled>
        <div className="flex items-center justify-between" style={{ gap: 10 }}>
          <Eyebrow>
            <span className="inline-flex items-center" style={{ gap: 6 }}><UsersThree size={13} weight="bold" /> When the gym is busy</span>
          </Eyebrow>
          <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>last 30 days</span>
        </div>

        <div className="attendance-traffic-days" role="group" aria-label="Day of the week">
          {DAY_ORDER.map(d => (
            <button key={d} type="button" aria-current={d === now.dow ? 'date' : undefined}
              aria-pressed={dow === d} onClick={() => setDow(d)}>{DAY[d]}</button>
          ))}
        </div>

        {total < 3 ? (
          <p style={{ fontSize: 12.5, marginTop: 14, color: 'var(--color-text-muted)' }}>
            Too few check-ins on {DAY[dow]}s lately to say.
          </p>
        ) : (
          <>
            <div className="grid" role="img"
              aria-label={`Average check-ins by time on ${DAY[dow]}: ${BANDS.map((band, index) => `${BAND_LABEL[band]} ${averageLabel.format(values[index])}`).join(', ')}`}
              style={{ gridTemplateColumns: `repeat(${BANDS.length}, minmax(0, 1fr))`, gap: 8, marginTop: 16, alignItems: 'end', height: 92 }}>
              {BANDS.map((b, i) => {
                const v = values[i];
                const here = isToday && b === nowBand;
                return (
                  <div key={b} className="flex flex-col items-center justify-end" style={{ height: '100%', gap: 6 }}>
                    <div className="noc-grow-y w-full" style={{
                      height: `${v > 0 ? Math.max(4, (v / max) * 70) : 0}px`, borderRadius: 6, transformOrigin: 'bottom',
                      background: here ? 'var(--color-secondary)' : b === quietest ? 'var(--color-primary-300)' : 'color-mix(in srgb, var(--color-primary) 45%, transparent)',
                      boxShadow: here ? '0 0 14px -2px var(--color-secondary)' : undefined,
                    }} />
                    <span style={{ fontSize: 11, lineHeight: 1, color: here ? 'var(--color-secondary)' : 'var(--color-text-muted)' }}>
                      {here ? 'Now' : b}
                    </span>
                  </div>
                );
              })}
            </div>
            {variesByTime && <dl className="attendance-traffic-windows">
              {windows.map(({ label, icon: Icon, bands }) => (
                <div key={label}>
                  <dt><Icon size={14} aria-hidden />{label}</dt>
                  <dd><strong>{bands.map(band => BAND_LABEL[band]).join(' · ')}</strong>
                    <span>{averageLabel.format(avg(bands[0]))} avg. check-ins per window</span>
                  </dd>
                </div>
              ))}
            </dl>}
            <p className="attendance-traffic-note">Based on past check-ins. Crowds can vary.</p>
          </>
        )}
      </Panel>
      <section className="attendance-traffic-week">
        <SectionHead title="Weekly traffic" meta="30-day average" />
        <p className="attendance-muted">Average daily check-ins by weekday.</p>
        {weeklyTraffic.some(item => item.average !== null) ? (
          <ul className="attendance-trend-chart">
            {weeklyTraffic.map(({ day, average }) => (
              <li key={day} data-current={day === dow || undefined}>
                <span>{DAY[day]}</span>
                <span className="attendance-chart-track" aria-hidden>
                  <i style={{ width: `${(average ?? 0) / maxDaily * 100}%` }} />
                </span>
                <span>{average === null ? 'Low data' : averageLabel.format(average)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="attendance-muted">Too few check-ins to compare weekdays yet.</p>}
      </section>
    </>
  );
}
