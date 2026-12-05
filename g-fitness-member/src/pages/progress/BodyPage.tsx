import { Page, PageTitle } from '../../components/ui/page';
import BodyProgressTab from './tabs/BodyProgressTab';
import { useSearchParams } from 'react-router-dom';
import '../membership-page-theme.css';

/** Body — weight and measurements, opened from You → Progress (simplify, 2026-10-28; it was a tab of the Progress section). */
export default function BodyPage() {
  const [params] = useSearchParams();
  return (
    <Page className="member-compact-page membership-themed-page membership-themed-body">
      <PageTitle back fallback="/member/membership?tab=progress" title="Body" subtitle="Weight and measurements" />
      <BodyProgressTab openLogOnMount={params.get('log') === '1'} />
    </Page>
  );
}
