import { useCallback, useEffect, useState } from 'react';
import { Storefront } from '@phosphor-icons/react';
import GlassSheet from '../ui/GlassSheet';
import { LineRow, NocButton, SectionHead } from '../ui/noc';
import { Field, TextInput } from '../ui/Field';
import { toast } from '../ui/Toast';
import { supabase } from '../../lib/supabaseClient';
import { errorMessage } from '../../utils/errorMessage';
import { recommendProduct, traineeShopPicks, unrecommendProduct, type TraineePick } from '../../lib/api/shop';

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;
interface Product { id: string; name: string; price: number }

/**
 * "Your coach recommends" (0299), on a trainee's About: only their package coach, only when the owner allows it.
 * The member sees the pick in their Shop. Nothing is paid to the coach. Renders nothing otherwise.
 */
export default function TraineeShopPicks({ memberId, name }: { memberId: string; name: string }) {
  const [picks, setPicks] = useState<TraineePick[] | null>(null);
  const [menu, setMenu] = useState<Product[] | null>(null);
  const [chosen, setChosen] = useState<Product | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => setPicks(await traineeShopPicks(memberId)), [memberId]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!picks) return null;

  const open = async () => {
    const { data } = await supabase.rpc('shop_catalog');
    setMenu(((data ?? []) as { id: string; name: string; price: number | string }[]).map((p) => ({ id: p.id, name: p.name, price: Number(p.price) })));
  };
  const run = async (fn: () => Promise<void>, said: string) => {
    setBusy(true);
    try { await fn(); toast.success(said); await load(); return true; }
    catch (e) { toast.error(errorMessage(e, 'That did not go through. Try again.')); return false; }
    finally { setBusy(false); }
  };
  const first = name.split(' ')[0];

  return (
    <section data-trainee-shop-picks style={{ marginTop: 14 }}>
      <SectionHead title="Recommend from the shop" />
      {picks.length === 0 && <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
        Pick products for {first}. They show in their Shop as your recommendation.</p>}
      {picks.map((p, k) => (
        <LineRow key={p.product_id} icon={Storefront} tone="mine" title={p.name} last={k === picks.length - 1}
          meta={`${peso(Number(p.price))}${p.note ? ` · ${p.note}` : ''}`}
          action={<NocButton variant="ghost" disabled={busy}
            onClick={() => void run(() => unrecommendProduct(memberId, p.product_id), `${p.name} removed`)}>Remove</NocButton>} />
      ))}
      <NocButton variant="ghost" className="w-full" style={{ marginTop: 10 }} onClick={() => void open()}>
        <span data-recommend-open>Recommend a product</span>
      </NocButton>

      <GlassSheet open={!!menu} onClose={() => { setMenu(null); setChosen(null); setNote(''); }}
        title="Recommend a product" subtitle={`${first} sees it in their Shop`}
        footer={chosen ? (
          <NocButton variant="fill" className="w-full" disabled={busy}
            onClick={() => void run(() => recommendProduct(memberId, chosen.id, note.trim() || null), `${chosen.name} recommended`)
              .then((ok) => { if (ok) { setMenu(null); setChosen(null); setNote(''); } })}>
            Recommend {chosen.name}
          </NocButton>
        ) : undefined}>
        {menu && menu.length === 0 && <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>The gym has nothing on its menu yet.</p>}
        {menu?.map((m, k) => (
          <LineRow key={m.id} title={m.name} meta={peso(m.price)} last={k === menu.length - 1} onClick={() => setChosen(m)}
            tone={chosen?.id === m.id ? 'mine' : 'info'} icon={Storefront}
            action={chosen?.id === m.id ? <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-primary-300)' }}>Chosen</span> : undefined} />
        ))}
        {chosen && (
          <div style={{ marginTop: 12 }}>
            <Field label="A note for them (optional)">
              <TextInput value={note} maxLength={200} placeholder="e.g. After leg day" onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        )}
      </GlassSheet>
    </section>
  );
}
