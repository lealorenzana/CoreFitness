import { useMemo, useState } from 'react';
import {
  ART_WIDTH, ART_HEIGHT, BODY_ART, SHARED_REGIONS,
} from './bodyRegions';
import './body-map-compact.css';
import GlassSheet from './GlassSheet';
import { FRONT_TORSO, BACK_TORSO, HIP_CONTOURS } from './bodyMeasurementContours';
import { interpretChange, SITE_KIND, type TrainingFocus } from '../../utils/trainingFocus';

/** Compact measurement inspector. The neutral raster anatomy keeps its shading;
 * a single themed contour identifies the selected tape-measure site.
 * Front and back share circumference readings rather than inventing new data. */

export type BodyRegionKey =
  | 'neck' | 'shoulders' | 'chest' | 'arms' | 'forearms'
  | 'core' | 'hips' | 'thighs' | 'calves';

export type BodyView = 'front' | 'back';

export interface BodyRegionInput {
  /** Most recent reading in cm, or null when this was never measured. */
  latest: number | null;
  /** The reading before it, or null when there is only one. */
  previous: number | null;
}

export type BodyMapData = Record<BodyRegionKey, BodyRegionInput>;

/** What the tape actually went around — shown in the detail panel. */
const SITE_NOTE: Record<BodyRegionKey, string> = {
  neck: 'Measured around the neck.',
  shoulders: 'Measured around the widest point of the shoulders.',
  chest: 'One reading around your torso, it covers your chest and your back.',
  arms: 'One reading around your upper arm, it covers biceps and triceps.',
  forearms: 'Measured at the widest point of the forearm.',
  core: 'One reading around your waist, it covers your abs and your lower back.',
  hips: 'Measured around the widest point of the hips.',
  thighs: 'One reading around your thigh, it covers quads and hamstrings.',
  calves: 'Measured at the widest point of the calf.',
};

/** The label changes with the view; the measurement behind it does not. */
const LABEL: Record<BodyView, Record<BodyRegionKey, string>> = {
  front: {
    neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', arms: 'Biceps',
    forearms: 'Forearms', core: 'Abs & obliques', hips: 'Hips',
    thighs: 'Quads', calves: 'Calves',
  },
  back: {
    neck: 'Traps', shoulders: 'Rear delts', chest: 'Back & lats', arms: 'Triceps',
    forearms: 'Forearms', core: 'Lower back', hips: 'Glutes',
    thighs: 'Hamstrings', calves: 'Calves',
  },
};

/** Draw order, so a smaller region is never buried under a larger neighbour. */
const ORDER: BodyRegionKey[] = [
  'chest', 'core', 'hips', 'thighs', 'calves', 'shoulders', 'arms', 'forearms', 'neck',
];

function pathsFor(view: BodyView, key: BodyRegionKey): readonly string[] {
  if (key === 'chest' || key === 'core') return (view === 'front' ? FRONT_TORSO : BACK_TORSO)[key];
  if (key === 'hips') return HIP_CONTOURS[view];
  return SHARED_REGIONS[key];
}

/* ── Colour ────────────────────────────────────────────────────────────────
   The gym's two colours, mixed by the browser: the value is set as the path's
   `fill` *style* (a style accepts var() and color-mix(); an SVG attribute does
   not), and the summary swatches use the same string as a background. It was
   Core Fitness's violet and amber as numbers, so a gym in emerald and lime got
   a violet-to-amber body map. */
function mix(t: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, t)) * 100);
  return `color-mix(in srgb, var(--color-secondary) ${pct}%, var(--color-primary))`;
}

interface RegionState {
  key: BodyRegionKey;
  latest: number | null;
  delta: number | null;
  fill: string;
  opacity: number;
  empty: boolean;
}

function buildStates(data: BodyMapData): Record<BodyRegionKey, RegionState> {
  const keys = Object.keys(SITE_NOTE) as BodyRegionKey[];

  const deltas = keys.map((k) => {
    const { latest, previous } = data[k];
    return latest != null && previous != null ? Number((latest - previous).toFixed(1)) : null;
  });

  // Scaled against this member's own largest movement, not a fixed centimetre
  // range. Someone whose readings all moved under a centimetre should still see
  // which moved most; a fixed scale would render them identical.
  const max = Math.max(0, ...deltas.map((d) => (d == null ? 0 : Math.abs(d))));

  const out = {} as Record<BodyRegionKey, RegionState>;
  keys.forEach((key, i) => {
    const delta = deltas[i];
    const latest = data[key].latest;

    if (latest == null) {
      out[key] = { key, latest: null, delta: null, fill: 'transparent', opacity: 0, empty: true };
      return;
    }
    if (delta == null || max === 0) {
      out[key] = { key, latest, delta, fill: mix(0), opacity: 0.3, empty: false };
      return;
    }
    const intensity = Math.abs(delta) / max;
    out[key] = {
      key, latest, delta,
      fill: mix(intensity),
      // Floor of 0.3 so the least-changed group still reads as lit —
      // "barely moved" must not look like "not measured".
      opacity: 0.3 + intensity * 0.45,
      empty: false,
    };
  });
  return out;
}

interface BodyMapProps {
  data: BodyMapData;
  /** Rendered under the figure. Omit to show only the diagram. */
  showLegend?: boolean;
  /**
   * Opens the logging flow for one group. Omit and the map stays read-only.
   *
   * Without this the map was a readout that only *looked* interactive: tapping
   * highlighted a region, and on a member with nothing logged the highlight
   * revealed "Not measured" and there was nowhere to go.
   */
  onLogRegion?: (key: BodyRegionKey) => void;
  /**
   * The exercises that train one region, looked up by the caller.
   *
   * Passed in rather than fetched here: this component draws a body and knows
   * nothing about the database, and the exercise catalogue is one request the
   * tab already has a reason to make. Return an empty array and the panel says
   * the gym has nothing catalogued for that part, which is true of the neck.
   */
  exercisesFor?: (key: BodyRegionKey) => { id: string; name: string; equipment: string }[];
  /** A note under the exercise list explaining what actually moves this number. */
  trainingNoteFor?: (key: BodyRegionKey) => string;
  /** Opens the set-by-set tracker. Omit and no training action is offered. */
  onTrainRegion?: (key: BodyRegionKey) => void;
  /**
   * What the member is training for (0044), or null when they have not said.
   *
   * This is the fact that lets the panel say whether a change is the one being
   * trained for. It deliberately does **not** touch the colour ramp — see
   * `utils/trainingFocus.ts` for why direction stays in words.
   */
  focus?: TrainingFocus | null;
}

export default function BodyMap({
  data, showLegend = true, onLogRegion, focus = null,
  exercisesFor, trainingNoteFor, onTrainRegion,
}: BodyMapProps) {
  const states = useMemo(() => buildStates(data), [data]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [view, setView] = useState<BodyView>('front');
  const measured = (Object.keys(states) as BodyRegionKey[]).filter((k) => !states[k].empty);
  // Open on the first measured group rather than on nothing: the lower half of
  // the tab is the part that says what a number means, and an empty panel
  // under a lit figure reads as a screen still loading.
  const [selected, setSelected] = useState<BodyRegionKey | null>(() => measured[0] ?? 'chest');


  const changeText = (st: RegionState) => st.delta == null ? 'First reading' : st.delta === 0 ? 'No change' : `${st.delta > 0 ? '+' : ''}${st.delta} cm since last`;

  // Settings rows (owner, 2026-12-06): Front/Back as the Settings segment, the figure on top, then one row per site.
  // The selected row opens in place with what the number means and its own New reading.
  return (
    <div className="bm">
      <span role="tablist" aria-label="Body view" className="bm-flip" data-view={view}>
        <i aria-hidden="true" />
        {(['front', 'back'] as BodyView[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
            {v === 'front' ? 'Front' : 'Back'}
          </button>
        ))}
      </span>

      <div className="bm-figure">
        <svg
          viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}
          className="w-full"
          // `isolation: isolate` is load-bearing, not tidiness. The region tints
          // use `mix-blend-mode: screen`, and without an isolated stacking
          // context they blend against whatever sits behind the SVG — the panel,
          // and on some stacking arrangements the page itself. Isolating keeps
          // the blend between the tint and the artwork, which is the only pair
          // it is supposed to involve.
          style={{ maxWidth: 250, isolation: 'isolate' }}
          role="img"
          aria-label={`Body measurement map, ${view} view`}
        >
          {/* Both views are rendered and toggled by opacity rather than swapping
              one `href`, so switching does not wait on a network round trip the
              first time. 76 KB for the pair makes that affordable.

              `opacity` is set as an attribute, never transitioned: on a page
              that is not compositing a CSS transition never advances past its
              start value, which would leave both figures stacked at once. */}
          {(['front', 'back'] as BodyView[]).map((v) => (
            <image
              key={v}
              href={BODY_ART[v]}
              x="0" y="0" width={ART_WIDTH} height={ART_HEIGHT}
              opacity={view === v ? 1 : 0}
              style={{ pointerEvents: 'none', filter: 'grayscale(1) brightness(1.65)' }}
            />
          ))}

          {ORDER.map((key) => {
            const s = states[key];
            const isSel = selected === key;
            const dimmed = selected !== null && !isSel;
            return (
              <g
                key={key}
                onClick={() => setSelected(key)}
                tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(key); } }}
                style={{ cursor: 'pointer' }}
                role="button"
                aria-label={LABEL[view][key]}
              >
                {pathsFor(view, key).map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    // `screen` adds light instead of covering, so the muscle's
                    // own shading survives the tint. A flat alpha fill over art
                    // this dark turns amber into mud.
                    style={{ mixBlendMode: 'screen', fill: 'var(--color-primary)' }}
                    fillOpacity={isSel ? 0.48 : 0}
                    stroke={isSel ? 'var(--color-primary-300)' : 'none'}
                    strokeWidth={isSel ? 3 : 1.5}
                    strokeOpacity={dimmed ? 0.3 : 1}
                    strokeDasharray={s.empty && !isSel ? '5 7' : undefined}
                    strokeLinejoin="round"
                  />
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {showLegend && selected && (() => {
        const st = states[selected];
        const verdict = interpretChange(focus, SITE_KIND[selected], st.delta);
        const list = exercisesFor?.(selected) ?? [];
        const note = trainingNoteFor?.(selected);
        return (
          <div className="bm-inspector">
            <span className="bm-picker-label">Measurement site</span>
            <button id="bm-site" className="bm-site-trigger" type="button" aria-haspopup="dialog" onClick={() => setPickerOpen(true)}>{LABEL[view][selected]} <span aria-hidden>⌄</span></button>
            <GlassSheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Measurement site" subtitle="Choose a site to view or log" className="bm-site-sheet">
              <div className="bm-site-grid" role="group" aria-label="Measurement sites">
                {ORDER.map(key => <button key={key} type="button" aria-pressed={selected === key} onClick={() => { setSelected(key); setPickerOpen(false); }}>
                  <span>{LABEL[view][key]}</span><small>{states[key].latest == null ? 'Not measured' : `${states[key].latest} cm`}</small>
                </button>)}
              </div>
            </GlassSheet>
            <p className="bm-reading">{st.latest == null ? 'Not measured' : <>{st.latest}<small>cm</small></>}</p>
            {st.latest != null && <p className="bm-change">{changeText(st)}</p>}
            <p className="bm-site-note">{SITE_NOTE[selected]}</p>
            {onLogRegion && <button className="bm-log" type="button" onClick={() => onLogRegion(selected)}>{st.latest == null ? 'Log a reading' : 'New reading'}</button>}
            {(verdict || exercisesFor) && <details className="bm-guidance"><summary>Measurement guidance</summary>
              {verdict && <p>{verdict}</p>}
              {list.map(e => <p key={e.id}>{e.name}</p>)}
              {note && <p>{note}</p>}
              {onTrainRegion && list.length > 0 && <button type="button" onClick={() => onTrainRegion(selected)}>Track a set</button>}
            </details>}
          </div>
        );
      })()}
      {showLegend && <p className="bm-compact-foot">{measured.length} of 9 sites measured · Tap the body or choose a site.</p>}
    </div>
  );
}
