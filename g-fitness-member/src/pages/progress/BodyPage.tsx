import { useState } from 'react';
import { Question } from '@phosphor-icons/react';
import { Page, PageTitle } from '../../components/ui/page';
import GlassSheet from '../../components/ui/GlassSheet';
import { RecordRow } from '../../components/account/record';
import BodyProgressTab from './tabs/BodyProgressTab';
import { useSearchParams } from 'react-router-dom';
import '../membership-page-theme.css';

/** Body: weight and measurements, opened from You → Progress (simplify, 2026-10-28; it was a tab of the Progress section). */
export default function BodyPage() {
  const [params] = useSearchParams();
  // How to measure (owner, 2026-12-06): a ? in the header opens it as a floating sheet, not a section.
  const [help, setHelp] = useState(false);
  return (
    <Page className="member-compact-page membership-themed-page membership-themed-body">
      <PageTitle back fallback="/member/membership?tab=progress" title="Body" subtitle="Weight and measurements"
        action={<button type="button" className="body-help-btn" aria-label="How to measure" onClick={() => setHelp(true)}><Question size={20} weight="bold" /></button>} />
      <BodyProgressTab openLogOnMount={params.get('log') === '1'} editId={params.get('edit')} />
      <GlassSheet open={help} onClose={() => setHelp(false)} className="body-help-sheet" title="How to measure" subtitle="So your next reading compares with this one">
        <dl className="pr-fields body-help">
          <RecordRow label="When" value="Same time, same way" note="Morning, before eating, is easiest to repeat." />
          <RecordRow label="The tape" value="Snug, not tight" note="Level all the way round." />
          <RecordRow label="Where" value="Chest, waist, hips" note="Chest at the nipple line, waist at the navel, hips at their widest." />
          <RecordRow label="Limbs" value="Arms, thighs, calves" note="At their widest, relaxed." />
          <RecordRow label="Blanks" value="Skip what you did not measure" note="A blank is saved as not measured, never as zero." />
        </dl>
        <p className="body-private">Your measurements stay private. A trainer sees them only if you allow it in Settings.</p>
      </GlassSheet>
    </Page>
  );
}
