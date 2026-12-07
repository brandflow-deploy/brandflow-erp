import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Trash2, Edit2, AlertCircle, TrendingUp } from 'lucide-react';
import { Brand } from '../types';
import { supabase } from '../lib/supabase';

interface ProfitViewProps {
  brands: Brand[];
  isAdmin: boolean;
}

interface ReportRow {
  brand_id: string;
  brand_name: string;
  orders_count: number;
  revenue: number;
  raw_cost: number;
  manufacturing_cost: number;
  gross_profit: number;
  order_shipping_cost: number;
  order_extra_expenses: number;
  direct_expenses: number;
  shared_expenses: number;
  operating_expenses: number;
  net_profit: number;
}
interface Category { id: string; name: string; is_default: boolean }
interface Expense {
  id: string;
  brand_id: string | null;
  category_id: string;
  amount: number;
  spent_on: string;
  note: string | null;
  is_recurring: boolean;
  recurring_until: string | null;
}
interface Breakdown { category_id: string; category_name: string; total: number }

const fmt = (n: number) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

type Preset = 'month30' | 'month' | 'last' | 'week' | 'year' | 'custom';
function presetRange(p: Preset): [string, string] {
  const now = new Date();
  if (p === 'month30') { const s = new Date(now); s.setDate(now.getDate() - 29); return [iso(s), iso(now)]; }
  if (p === 'month') return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
  if (p === 'last') return [iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))];
  if (p === 'week') { const s = new Date(now); s.setDate(now.getDate() - 6); return [iso(s), iso(now)]; }
  if (p === 'year') return [iso(new Date(now.getFullYear(), 0, 1)), iso(new Date(now.getFullYear(), 11, 31))];
  return [iso(now), iso(now)];
}

export const ProfitView: React.FC<ProfitViewProps> = ({ brands, isAdmin }) => {
  const [preset, setPreset] = useState<Preset>('month30');
  const [range, setRange] = useState<[string, string]>(presetRange('month30'));
  const [brandFilter, setBrandFilter] = useState<string>('');
  const [deliveredOnly, setDeliveredOnly] = useState(false);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [breakdown, setBreakdown] = useState<Breakdown[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Partial<Expense> | null>(null);
  const [newCat, setNewCat] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setError('الاتصال بقاعدة البيانات غير مفعّل'); setLoading(false); return; }
    setLoading(true);
    setError('');
    const [from, to] = range;
    const args = { p_from: from, p_to: to, p_brand: brandFilter || null };
    const [rep, brk, cats, exps] = await Promise.all([
      supabase.rpc('profit_report', { ...args, p_delivered_only: deliveredOnly }),
      supabase.rpc('expense_breakdown', args),
      supabase.from('expense_categories').select('*').order('created_at'),
      supabase.from('expenses').select('*').gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }),
    ]);
    const err = rep.error || brk.error || cats.error || exps.error;
    if (err) setError(err.message);
    setRows((rep.data as ReportRow[]) || []);
    setBreakdown(((brk.data as Breakdown[]) || []).filter((b) => Number(b.total) > 0));
    setCategories((cats.data as Category[]) || []);
    setExpenses(((exps.data as Expense[]) || []).filter((e) => !brandFilter || e.brand_id === brandFilter));
    setLoading(false);
  }, [range, brandFilter, deliveredOnly]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const t = { orders: 0, revenue: 0, gross: 0, shipping: 0, extra: 0, direct: 0, shared: 0, net: 0 };
    rows.forEach((r) => {
      t.orders += Number(r.orders_count); t.revenue += Number(r.revenue); t.gross += Number(r.gross_profit);
      t.shipping += Number(r.order_shipping_cost); t.extra += Number(r.order_extra_expenses);
      t.direct += Number(r.direct_expenses); t.shared += Number(r.shared_expenses); t.net += Number(r.net_profit);
    });
    return t;
  }, [rows]);

  const brandName = (id: string | null) => (id ? brands.find((b) => b.id === id)?.name || id : 'مشترك (يتوزع على البراندات)');
  const catName = (id: string) => categories.find((c) => c.id === id)?.name || id;

  const saveExpense = async () => {
    if (!supabase || !editing) return;
    const amount = Number(editing.amount);
    if (!editing.category_id || !(amount > 0) || !editing.spent_on) { setError('اختار البند وحط مبلغ أكبر من صفر وتاريخ'); return; }
    setSaving(true);
    const payload = {
      brand_id: editing.brand_id || null,
      category_id: editing.category_id,
      amount,
      spent_on: editing.spent_on,
      note: editing.note || null,
      is_recurring: !!editing.is_recurring,
      recurring_until: editing.is_recurring ? editing.recurring_until || null : null,
    };
    const res = editing.id
      ? await supabase.from('expenses').update(payload).eq('id', editing.id)
      : await supabase.from('expenses').insert(payload);
    setSaving(false);
    if (res.error) { setError(res.error.message); return; }
    setEditing(null);
    load();
  };

  const deleteExpense = async (id: string) => {
    if (!supabase || !window.confirm('تأكيد حذف المصروف؟')) return;
    const res = await supabase.from('expenses').delete().eq('id', id);
    if (res.error) setError(res.error.message); else load();
  };

  const addCategory = async () => {
    const name = newCat.trim();
    if (!supabase || !name) return;
    const res = await supabase.from('expense_categories').insert({ name });
    if (res.error) { setError(res.error.message); return; }
    setNewCat('');
    load();
  };

  const card = 'bg-white rounded-2xl border border-slate-200 p-4 shadow-xs';
  const input = 'border border-slate-300 rounded-lg px-2 py-1.5 text-sm bg-white';

  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <div className="flex items-center gap-2 font-bold text-slate-800"><TrendingUp className="w-5 h-5 text-indigo-600" /> الأرباح</div>
        <div className="flex gap-1 flex-wrap">
          {([['month30', 'آخر 30 يوم'], ['month', 'الشهر ده'], ['last', 'الشهر اللي فات'], ['week', 'آخر 7 أيام'], ['year', 'السنة'], ['custom', 'مخصص']] as [Preset, string][]).map(([p, l]) => (
            <button key={p} onClick={() => { setPreset(p); if (p !== 'custom') setRange(presetRange(p)); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${preset === p ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{l}</button>
          ))}
        </div>
        <label className="text-xs text-slate-600">من <input type="date" className={input} value={range[0]} onChange={(e) => { setPreset('custom'); setRange([e.target.value, range[1]]); }} /></label>
        <label className="text-xs text-slate-600">إلى <input type="date" className={input} value={range[1]} onChange={(e) => { setPreset('custom'); setRange([range[0], e.target.value]); }} /></label>
        <label className="text-xs text-slate-600">البراند{' '}
          <select className={input} value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
            <option value="">كل البراندات</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600 flex items-center gap-1">
          <input type="checkbox" checked={deliveredOnly} onChange={(e) => setDeliveredOnly(e.target.checked)} /> المسلّم فقط
        </label>
      </div>

      <p className="text-[11px] text-slate-500">
        الحساب على الأوردرات اللي اتعملت في الفترة (غير الملغي والمرتجع). الربح الإجمالي = الإيراد − الخامات − التصنيع. الصافي = الإجمالي − الشحن − مصاريف الأوردر − المصروفات. المصروفات المشتركة بتتقسم على البراندات بنسبة مبيعاتها في الفترة (حالياً على برانداتك الداخلية فقط).
      </p>

      {error && <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"><AlertCircle className="w-4 h-4" />{error}</div>}
      {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> جاري التحميل...</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['الإيراد', totals.revenue, ''], ['الربح الإجمالي', totals.gross, 'text-emerald-700'], ['المصروفات', totals.direct + totals.shared, 'text-amber-700'], ['صافي الربح', totals.net, totals.net >= 0 ? 'text-emerald-700' : 'text-red-600']].map(([l, v, c]) => (
          <div key={l as string} className={card}><div className="text-xs text-slate-500">{l}</div><div className={`text-xl font-bold ${c}`}>{fmt(v as number)}</div></div>
        ))}
      </div>

      {!loading && totals.orders === 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>مفيش أوردرات في الفترة من {range[0]} إلى {range[1]}، فالأرقام كلها صفر. جرّب فترة تانية:</span>
          <button onClick={() => { setPreset('month30'); setRange(presetRange('month30')); }} className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold">آخر 30 يوم</button>
          <button onClick={() => { setPreset('last'); setRange(presetRange('last')); }} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 font-bold">الشهر اللي فات</button>
        </div>
      )}

      <div className={`${card} hidden md:block overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead><tr className="text-slate-500 text-xs text-right">
            {['البراند', 'أوردرات', 'الإيراد', 'خامات', 'تصنيع', 'إجمالي الربح', 'شحن', 'مصاريف أوردر', 'مصروفات مباشرة', 'مصروفات مشتركة', 'صافي الربح'].map((h) => <th key={h} className="p-2">{h}</th>)}
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.brand_id} className="border-t border-slate-100">
                <td className="p-2 font-semibold">{r.brand_name}</td><td className="p-2">{r.orders_count}</td>
                <td className="p-2">{fmt(r.revenue)}</td><td className="p-2">{fmt(r.raw_cost)}</td><td className="p-2">{fmt(r.manufacturing_cost)}</td>
                <td className="p-2">{fmt(r.gross_profit)}</td><td className="p-2">{fmt(r.order_shipping_cost)}</td><td className="p-2">{fmt(r.order_extra_expenses)}</td>
                <td className="p-2">{fmt(r.direct_expenses)}</td><td className="p-2">{fmt(r.shared_expenses)}</td>
                <td className={`p-2 font-bold ${Number(r.net_profit) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{fmt(r.net_profit)}</td>
              </tr>
            ))}
            {rows.length > 1 && (
              <tr className="border-t-2 border-slate-300 font-bold bg-slate-50">
                <td className="p-2">الإجمالي</td><td className="p-2">{totals.orders}</td><td className="p-2">{fmt(totals.revenue)}</td><td className="p-2" /><td className="p-2" />
                <td className="p-2">{fmt(totals.gross)}</td><td className="p-2">{fmt(totals.shipping)}</td><td className="p-2">{fmt(totals.extra)}</td>
                <td className="p-2">{fmt(totals.direct)}</td><td className="p-2">{fmt(totals.shared)}</td><td className="p-2">{fmt(totals.net)}</td>
              </tr>
            )}
          </tbody>
        </table>
        {!loading && rows.length === 0 && <p className="text-sm text-slate-500 p-3">مفيش بيانات في الفترة دي.</p>}
      </div>

      {/* موبايل: كارت لكل براند — كل الأرقام بتبان من غير أي سحب أفقي */}
      <div className="md:hidden space-y-2">
        {rows.map((r) => (
          <div key={`m-${r.brand_id}`} className={card}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="font-bold text-slate-800 text-sm">{r.brand_name}</div>
              <div className={`text-sm font-bold ${Number(r.net_profit) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                صافي {fmt(r.net_profit)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px]">
              {[
                ['أوردرات', fmt(r.orders_count)],
                ['الإيراد', fmt(r.revenue)],
                ['خامات', fmt(r.raw_cost)],
                ['تصنيع', fmt(r.manufacturing_cost)],
                ['إجمالي الربح', fmt(r.gross_profit)],
                ['شحن', fmt(r.order_shipping_cost)],
                ['مصاريف أوردر', fmt(r.order_extra_expenses)],
                ['مصروفات مباشرة', fmt(r.direct_expenses)],
                ['مصروفات مشتركة', fmt(r.shared_expenses)],
              ].map(([l, v]) => (
                <div key={l} className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                  <span className="text-slate-500">{l}</span>
                  <span className="font-semibold text-slate-800">{v}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {rows.length > 1 && (
          <div className={`${card} bg-slate-50`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="font-bold text-slate-800 text-sm">الإجمالي</div>
              <div className={`text-sm font-bold ${totals.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>صافي {fmt(totals.net)}</div>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px]">
              {[
                ['أوردرات', fmt(totals.orders)],
                ['الإيراد', fmt(totals.revenue)],
                ['إجمالي الربح', fmt(totals.gross)],
                ['شحن', fmt(totals.shipping)],
                ['مصاريف أوردر', fmt(totals.extra)],
                ['مصروفات مباشرة', fmt(totals.direct)],
                ['مصروفات مشتركة', fmt(totals.shared)],
              ].map(([l, v]) => (
                <div key={l} className="flex items-center justify-between rounded-lg bg-white px-2 py-1">
                  <span className="text-slate-500">{l}</span>
                  <span className="font-semibold text-slate-800">{v}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {!loading && rows.length === 0 && <p className="text-sm text-slate-500 p-3">مفيش بيانات في الفترة دي.</p>}
      </div>

      {breakdown.length > 0 && (
        <div className={card}>
          <div className="text-sm font-bold mb-2">المصروفات حسب البند</div>
          <div className="flex flex-wrap gap-2">{breakdown.map((b) => <span key={b.category_id} className="px-3 py-1 rounded-full bg-slate-100 text-xs">{b.category_name}: <b>{fmt(b.total)}</b></span>)}</div>
        </div>
      )}

      <div className={card}>
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-bold">المصروفات</div>
          <button onClick={() => setEditing({ spent_on: iso(new Date()), category_id: categories[0]?.id, brand_id: brandFilter || (isAdmin ? null : (brands[0]?.id ?? null)), is_recurring: false })}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"><Plus className="w-4 h-4" /> مصروف جديد</button>
        </div>
        {editing && (
          <div className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-3 mb-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            <label>البند<select className={`${input} w-full`} value={editing.category_id || ''} onChange={(e) => setEditing({ ...editing, category_id: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>البراند<select className={`${input} w-full`} value={editing.brand_id || ''} onChange={(e) => setEditing({ ...editing, brand_id: e.target.value || null })}>
              {isAdmin && <option value="">مشترك (يتوزع)</option>}{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label>المبلغ<input type="number" min="0" className={`${input} w-full`} value={editing.amount ?? ''} onChange={(e) => setEditing({ ...editing, amount: e.target.value as unknown as number })} /></label>
            <label>التاريخ<input type="date" className={`${input} w-full`} value={editing.spent_on || ''} onChange={(e) => setEditing({ ...editing, spent_on: e.target.value })} /></label>
            <label className="col-span-2">ملاحظة<input className={`${input} w-full`} value={editing.note || ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></label>
            <label className="flex items-center gap-1 mt-5"><input type="checkbox" checked={!!editing.is_recurring} onChange={(e) => setEditing({ ...editing, is_recurring: e.target.checked })} /> شهري متكرر</label>
            {editing.is_recurring && <label>لحد تاريخ (اختياري)<input type="date" className={`${input} w-full`} value={editing.recurring_until || ''} onChange={(e) => setEditing({ ...editing, recurring_until: e.target.value })} /></label>}
            <div className="col-span-2 md:col-span-4 flex gap-2">
              <button disabled={saving} onClick={saveExpense} className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">{saving ? '...' : 'حفظ'}</button>
              <button onClick={() => setEditing(null)} className="px-4 py-1.5 rounded-lg bg-slate-200">إلغاء</button>
            </div>
          </div>
        )}
        <table className="w-full text-sm">
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className="border-t border-slate-100">
                <td className="p-2 text-xs text-slate-500">{e.spent_on}</td>
                <td className="p-2">{catName(e.category_id)}{e.is_recurring && <span className="text-[10px] text-indigo-600 mr-1">(شهري)</span>}</td>
                <td className="p-2 text-xs">{brandName(e.brand_id)}</td>
                <td className="p-2 font-semibold">{fmt(e.amount)}</td>
                <td className="p-2 text-xs text-slate-500">{e.note}</td>
                <td className="p-2 flex gap-2"><button onClick={() => setEditing(e)}><Edit2 className="w-4 h-4 text-slate-500" /></button><button onClick={() => deleteExpense(e.id)}><Trash2 className="w-4 h-4 text-red-500" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {expenses.length === 0 && <p className="text-sm text-slate-500">مفيش مصروفات مسجلة في الفترة دي (المتكررة الشهرية بتتحسب في التقرير حتى لو تاريخها أقدم).</p>}
      </div>

      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <div className="text-sm font-bold">بنود المصروفات:</div>
        {categories.map((c) => <span key={c.id} className="px-2 py-1 rounded-full bg-slate-100 text-xs">{c.name}</span>)}
        {isAdmin && (
          <>
            <input className={input} placeholder="بند جديد" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button onClick={addCategory} className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs">إضافة بند</button>
          </>
        )}
      </div>
    </div>
  );
};
