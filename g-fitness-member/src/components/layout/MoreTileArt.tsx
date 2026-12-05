import {
  Barbell, Buildings, CalendarDots, ChatCircleDots, Clock, Coins, EnvelopeSimple, FilmSlate,
  GearSix, IdentificationCard, Lifebuoy, LinkSimple, MapPin, Play, Question, Receipt,
  ShoppingBag, SlidersHorizontal, Sparkle, UserCircle, UserPlus, Wrench, type Icon,
} from '@phosphor-icons/react';

interface TileDesign {
  scene: string;
  tone: string;
  icon: Icon;
  detail: Icon;
}

const DESIGNS: Record<string, TileDesign> = {
  '/member/notifications': { scene: 'inbox', tone: 'g1', icon: EnvelopeSimple, detail: EnvelopeSimple },
  '/member/slots': { scene: 'calendar', tone: 'g2', icon: CalendarDots, detail: Clock },
  '/member/shop': { scene: 'shop', tone: 'g3', icon: ShoppingBag, detail: Receipt },
  '/member/equipment': { scene: 'equipment', tone: 'g4', icon: Barbell, detail: Wrench },
  '/choose-gym': { scene: 'map', tone: 'g5', icon: MapPin, detail: Buildings },
  '/member/rewards': { scene: 'rewards', tone: 'g6', icon: Coins, detail: Sparkle },
  '/member/reels': { scene: 'reels', tone: 'g1', icon: Play, detail: FilmSlate },
  '/member/gym-chat': { scene: 'chat', tone: 'g2', icon: ChatCircleDots, detail: ChatCircleDots },
  '/member/refer': { scene: 'invite', tone: 'g3', icon: UserPlus, detail: LinkSimple },
  '/member/profile': { scene: 'profile', tone: 'g4', icon: IdentificationCard, detail: UserCircle },
  '/member/settings': { scene: 'settings', tone: 'g5', icon: SlidersHorizontal, detail: GearSix },
  '/member/help': { scene: 'help', tone: 'g1', icon: Lifebuoy, detail: Question },
  '/member/chatbot': { scene: 'assistant', tone: 'g2', icon: Sparkle, detail: ChatCircleDots },
};

export function moreTileDesign(path: string, fallback: Icon = Sparkle): TileDesign {
  return DESIGNS[path] ?? { scene: 'default', tone: 'g1', icon: fallback, detail: Sparkle };
}

export default function MoreTileArt({ design }: { design: TileDesign }) {
  const { icon: Main, detail: Detail } = design;
  return (
    <span className="mb-art" aria-hidden="true">
      <span className="mb-art-frame" />
      <span className="mb-art-main"><Main size={30} weight="duotone" /></span>
      <span className="mb-art-detail"><Detail size={15} weight="bold" /></span>
    </span>
  );
}
