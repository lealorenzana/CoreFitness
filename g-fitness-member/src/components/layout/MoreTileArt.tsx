const SCENES: Readonly<Record<string, string>> = {
  '/member/notifications': 'inbox',
  '/member/slots': 'calendar',
  '/member/shop': 'shop',
  '/member/equipment': 'equipment',
  '/choose-gym': 'map',
  '/member/rewards': 'rewards',
  '/member/reels': 'reels',
  '/member/gym-chat': 'chat',
  '/member/refer': 'invite',
  '/member/profile': 'profile',
  '/member/settings': 'settings',
  '/member/help': 'help',
  '/member/chatbot': 'assistant',
};

export function moreTileScene(path: string) {
  return SCENES[path] ?? 'default';
}

export default function MoreTileArt({ scene }: { scene: string }) {
  return <img className="mb-art" src={`/images/more-widgets/${scene}.webp`} alt="" draggable={false}
    loading={scene === 'inbox' ? 'eager' : 'lazy'} decoding="async" width={384} height={256} />;
}
