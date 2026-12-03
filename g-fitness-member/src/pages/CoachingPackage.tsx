import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Page, PageTitle } from '../components/ui/page';
import { Panel } from '../components/ui/noc';
import Avatar from '../components/ui/Avatar';
import { SkeletonList } from '../components/ui/Skeleton';
import TrainWith from '../components/coaching/TrainWith';
import { listPublicTrainers, trainerName, type PublicTrainer } from '../lib/api/directory';

/** Package enrolment has its own route; it never asks the member to book a single slot. */
export default function CoachingPackage() {
  const { trainerId = '' } = useParams();
  const [result, setResult] = useState<{ id: string; trainer: PublicTrainer | null; error: boolean }>();
  const trainer = result?.id === trainerId ? result.trainer : undefined;
  const error = result?.id === trainerId && result.error;
  useEffect(() => { let alive = true;
    void listPublicTrainers().then(rows => { if (alive) setResult({ id: trainerId, trainer: rows.find(t => t.id === trainerId) ?? null, error: false }); }, () => { if (alive) setResult({ id: trainerId, trainer: null, error: true }); });
    return () => { alive = false; };
  }, [trainerId]);
  return <Page><PageTitle back fallback="/member/coaching-packages" title="Coaching package" subtitle="One coach, ongoing support, a term you choose" />
    {trainer === undefined ? <SkeletonList count={2} /> : !trainer ? <p role="alert">{error ? 'The coach could not be loaded. Please try again.' : 'This coach is not available. Choose another coach.'}</p> : <>
      <Panel><div className="flex items-center" style={{ gap: 12 }}><Avatar name={trainerName(trainer)} photoUrl={trainer.photo_url} size={48} /><div><h2>{trainerName(trainer)}</h2><p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{trainer.specialization ?? 'Personal training'}</p></div></div></Panel>
      <TrainWith key={trainer.id} trainerId={trainer.id} firstName={trainer.first_name} presence={trainer.presence} inline />
    </>}
  </Page>;
}
