import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import TimelineTab from '../components/rooms/TimelineTab';
import { myRooms, type Room } from '../lib/api/rooms';
import { listPublicTrainers, trainerName } from '../lib/api/directory';
import { currentMemberCoaching, myCoachings } from '../lib/api/coaching';
import Avatar from '../components/ui/Avatar';

/**
 * The shared chat with one coach. An active package has one place for you both —
 * the package's room, opened on its chat — so this goes there. Anyone else you
 * have trained with gets the chat on its own: single sessions keep their chat.
 */
export default function CoachChat() {
  const { trainerId = '' } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fromInbox = params.get('from') === 'messages';
  const [loaded, setState] = useState<{ trainerId: string; room: Room | null; name: string | null; photo: string | null } | undefined>(undefined);
  const state = loaded?.trainerId === trainerId ? loaded : undefined;

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [rooms, coaches, packages] = await Promise.all([myRooms().catch(() => null), listPublicTrainers().catch(() => []), myCoachings().catch(() => null)]);
      const current = currentMemberCoaching(packages ?? []);
      const room = current?.status === 'active' && current.trainerId === trainerId
        ? (rooms ?? []).find(r => r.id === current.roomId && !r.archived) ?? null : null;
      const coach = coaches.find((c) => c.id === trainerId);
      if (alive) setState({ trainerId, room, name: coach ? trainerName(coach) : null, photo: coach?.photo_url ?? null });
    })();
    return () => { alive = false; };
  }, [trainerId]);

  if (state === undefined) return <Page className="member-compact-page"><PageTitle back hub={false} fallback="/member/book-class?tab=coach" title="Chat" /><SkeletonList count={3} /></Page>;
  if (state.room && !fromInbox) return <Navigate to={`/member/rooms/${state.room.id}`} replace />;
  // A chat screen, Messenger style (2026-11-14): the header stays, the messages scroll, the box is docked below.
  return (
    <div className="noc-chat member-coach-chat" data-coach-chat={trainerId}>
      <div className="noc-chat-head member-compact-page">
        <PageTitle back hub={false} fallback={fromInbox ? '/member/messages' : '/member/book-class?tab=coach'} title={state.name ?? 'Your coach'} subtitle={state.room ? 'Your coaching package' : 'Shared 1-on-1 conversation'} action={<button type="button" className="coach-chat-profile" aria-label="View coach profile" onClick={() => navigate(`/member/trainers?coach=${trainerId}`)}><Avatar name={state.name ?? 'Your coach'} photoUrl={state.photo} size={36} /></button>} />
      </div>
      <TimelineTab room={state.room} mode="member" with={{ id: trainerId, name: state.name ?? 'Your coach' }} docked />
    </div>
  );
}
