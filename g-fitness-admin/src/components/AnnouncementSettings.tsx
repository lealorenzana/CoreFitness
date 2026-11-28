import { useEffect, useState, type ReactNode } from 'react';
import { announcementSettings, saveAnnouncementSettings, type AnnouncementSettings as Rules } from '../lib/api/announcements';
import { showToast } from '../utils/toast';

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="a-setting"><div className="t"><b>{title}</b><small>{hint}</small></div>
      <div role="group" aria-label={title} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{children}</div></div>
  );
}

/**
 * Announcements (0294): the four auto switches (off at every gym), send at once or ask me first,
 * who they reach, whether a member may hide the pin, whether the desk may set repeats.
 * Renders nothing before 0294. The desk reads these; the server refuses its saves.
 */
export default function AnnouncementSettings() {
  const [rules, setRules] = useState<Rules | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { void (async () => setRules(await announcementSettings()))(); }, []);
  if (!rules) return null;

  const save = async (patch: Partial<Rules>, said: string) => {
    const before = rules;
    setRules({ ...rules, ...patch });
    setSaving(true);
    try { await saveAnnouncementSettings(patch); showToast(said, 'success'); }
    catch (e) { setRules(before); showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); }
    finally { setSaving(false); }
  };
  const chip = <K extends keyof Rules>(key: K, value: Rules[K], label: string, said: string) => (
    <button type="button" className={`a-chip${rules[key] === value ? ' v' : ''}`} aria-pressed={rules[key] === value} disabled={saving}
      data-announce-rule={`${String(key)}:${String(value)}`} onClick={() => void save({ [key]: value } as Partial<Rules>, said)}>{label}</button>
  );
  const sw = (key: 'auto_hours' | 'auto_classes' | 'auto_coach_hours' | 'auto_slots', title: string, hint: string) => (
    <Row title={title} hint={hint}>
      {chip(key, false, 'Off', `${title}: off`)}
      {chip(key, true, 'On', `${title}: on`)}
    </Row>
  );
  const anyAuto = rules.auto_hours || rules.auto_classes || rules.auto_coach_hours || rules.auto_slots;

  return (
    <div data-announce-settings>
      {sw('auto_hours', 'Hours and closed days', 'tell members when your opening hours or closed days change')}
      {sw('auto_classes', 'A class cancelled or moved', 'tell members when an upcoming class is removed or its time changes')}
      {sw('auto_coach_hours', "A coach's hours", "tell members when a coach's weekly hours change")}
      {sw('auto_slots', 'Time slots', 'tell members when your time slots change')}
      {anyAuto && (<>
        <Row title="When something changes" hint="several changes close together become one message">
          {chip('auto_mode', 'ask', 'Ask me first', 'Changes wait in Drafts for you')}
          {chip('auto_mode', 'send', 'Send at once', 'Changes are sent 10 minutes after the last edit')}
        </Row>
        <Row title="Who hears about it" hint="the automatic messages only">
          {chip('auto_audience', 'all_members', 'Members', 'Automatic messages go to members')}
          {chip('auto_audience', 'everyone', 'Members and coaches', 'Automatic messages go to members and coaches')}
        </Row>
      </>)}
      <Row title="Pinned announcement" hint="whether a member can hide the pin on their own Today screen">
        {chip('pin_hideable', true, 'They can hide it', 'Members can hide the pin')}
        {chip('pin_hideable', false, 'Always shown', 'The pin stays on Today')}
      </Row>
      <Row title="Repeating announcements" hint="weekly or monthly, until stopped">
        {chip('desk_repeat', true, 'Owner and desk', 'The desk can set repeats')}
        {chip('desk_repeat', false, 'Owner only', 'Only you set repeats')}
      </Row>
    </div>
  );
}
