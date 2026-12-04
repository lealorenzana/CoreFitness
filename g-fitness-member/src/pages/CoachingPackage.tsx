import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Page, PageTitle } from '../components/ui/page';
import Avatar from '../components/ui/Avatar';
import { SkeletonList } from '../components/ui/Skeleton';
import TrainWith from '../components/coaching/TrainWith';
import { TarotFrame } from '../components/booking/CoachTarot';
import './package-coaches.css';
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
  return <Page className="member-compact-page package-enrolment-page"><PageTitle back hub={false} fallback="/member/coaching-packages" title="Build your package" />
    {trainer === undefined ? <SkeletonList count={2} /> : !trainer ? <p role="alert">{error ? 'The coach could not be loaded. Please try again.' : 'This coach is not available. Choose another coach.'}</p> : <>
      <section className="package-enrolment-coach pt-tarot-card"><TarotFrame /><span className="pt-tarot-kicker">Your chosen coach</span><Avatar name={trainerName(trainer)} photoUrl={trainer.photo_url} size={64} zoom={false} /><h2>{trainerName(trainer)}</h2><p>{trainer.specialization ?? 'Personal training'}</p><span className="package-enrolment-step">01 Coach <i /> 02 Your term <i /> 03 Request</span></section>
      <TrainWith key={trainer.id} trainerId={trainer.id} firstName={trainer.first_name} presence={trainer.presence} inline />
    </>}
  </Page>;
}
