import { useEffect, useState } from 'react';
import { Clock } from '@phosphor-icons/react';
import { supabase } from '../../lib/supabaseClient';
import { useT } from '../../lib/i18n';

interface Window { id: string; label: string; days: number[]; starts: string; ends: string; open_to_you: boolean }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/**
 * The gym's members-only hours (0295) that matter to this person: by default only the windows that keep them
 * out; every window, marked, when the owner shows all. `today` keeps only today's. Nothing to say: nothing shown.
 */
export default function MemberHoursCard({ today = false }: { today?: boolean }) {
  const t = useT();
  const [list, setList] = useState<Window[] | null>(null);
  useEffect(() => {
    let alive = true;
    void supabase.rpc('my_member_hours').then(({ data, error }) => { if (alive) setList(error ? [] : (data as Window[] | null) ?? []); }, () => undefined);
    return () => { alive = false; };
  }, []);
  const dow = new Date().getDay();
  const shown = (list ?? []).filter((w) => !today || w.days.includes(dow));
  if (shown.length === 0) return null;
  return (
    <section aria-label={t('Members-only hours')} data-member-hours
      style={{ border: '1px solid var(--color-hairline)', borderRadius: 14, background: 'var(--color-surface)', padding: 12, marginBottom: 12 }}>
      <p className="flex items-center" style={{ gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)' }}>
        <Clock size={14} aria-hidden /> {today ? t('Members-only hours today') : t('Members-only hours')}
      </p>
      {shown.map((w) => (
        <div key={w.id} style={{ marginTop: 8 }} data-member-hour={w.label}>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>{w.label}</p>
          <p style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
            {w.days.length === 7 ? t('Every day') : WEEK.filter((d) => w.days.includes(d)).map((d) => DAYS[d]).join(', ')}, {clock(w.starts)} {t('to')} {clock(w.ends)}
            {' · '}
            <span style={{ color: w.open_to_you ? 'var(--color-primary-300)' : 'var(--amber-text, var(--color-secondary))', fontWeight: 600 }}>
              {w.open_to_you ? t('Open to you') : t('Not open to you')}
            </span>
          </p>
        </div>
      ))}
    </section>
  );
}
