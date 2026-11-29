import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

interface Bill { id: string; bill_no: string; plan_name: string | null; period: 'month' | 'year'; amount: number; full_amount?: number | null; discount?: number | null; due_on: string; issued_at: string; paid_at: string | null }
interface MyBill { state: string; paid_until: string | null; bill_only_on: string | null; paused_on: string | null; open: Bill | null; bills: Bill[] }

const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric' });
const peso = (n: number) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

/**
 * The gym's open Core Fitness bill (0297): its number, the plan and period, the amount, the due date, and what
 * happens after (the admin shows only the bill, then members are paused), each date from the database.
 * Renders nothing before 0297 or with no open bill.
 */
export default function BillCard() {
  const [b, setB] = useState<MyBill | null>(null);
  useEffect(() => {
    void supabase.rpc('my_gym_bill').then(({ data, error }) => { if (!error) setB(data as MyBill | null); }, () => undefined);
  }, []);
  if (!b?.open) return null;
  const o = b.open;
  return (
    <div className="a-card" data-bill-card style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 14 }}>
      <span className="sp-meter-icon"><FileText size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <span className="a-lbl">Your bill {o.bill_no}</span>
        <p style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text-primary)', marginTop: 2 }}>{peso(o.amount)}</p>
        {Number(o.discount ?? 0) > 0 && <p className="a-sub" data-bill-discount>{peso(Number(o.full_amount))} less your discount of {peso(Number(o.discount))}</p>}
        <p className="a-sub">{o.plan_name ?? 'Your plan'}, one {o.period}. Due {day(o.due_on)}.</p>
        {b.bill_only_on && b.paused_on && (
          <p className="a-sub" style={{ marginTop: 6 }}>
            Not paid by then: from {day(b.bill_only_on)} this app shows only the bill (your front desk can still check people in), and from {day(b.paused_on)} the app is paused for your members.
          </p>
        )}
      </div>
    </div>
  );
}
