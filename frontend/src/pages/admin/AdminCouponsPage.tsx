import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { Button, Input, Modal, Badge, Select } from '@/components/ui';
import { Plus, Trash2 } from 'lucide-react';
import { formatPrice } from '@/lib/format';
import type { Coupon } from '@/types';
import toast from 'react-hot-toast';

export function AdminCouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    code: '',
    type: 'percentage' as Coupon['type'],
    value: '',
    min_spend: '',
    max_discount: '',
    usage_limit: '',
    per_user_limit: '1',
    is_active: true,
  });
  const freeShipping = form.type === 'free_shipping';

  const blockNegativeKeys = (e: React.KeyboardEvent<HTMLInputElement>, integerOnly = false) => {
    if (['-', '+', 'e', 'E', ...(integerOnly ? ['.'] : [])].includes(e.key)) {
      e.preventDefault();
    }
  };

  const cleanNonNegative = (raw: string, integerOnly = false) => {
    const stripped = raw.replace(/[-+eE]/g, '');
    if (stripped === '') return '';
    const num = integerOnly ? parseInt(stripped, 10) : parseFloat(stripped);
    if (Number.isNaN(num) || num < 0) return '';
    return integerOnly ? String(num) : stripped;
  };

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/coupons');
      setCoupons(data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/admin/coupons', {
        ...form,
        value: freeShipping ? 0 : form.value,
        min_spend: form.min_spend ? Number(form.min_spend) : null,
        max_discount: !freeShipping && form.max_discount ? Number(form.max_discount) : null,
        usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
        per_user_limit: form.per_user_limit ? Number(form.per_user_limit) : 1,
      });
      toast.success('Coupon created!');
      setModalOpen(false);
      setForm({
        code: '',
        type: 'percentage',
        value: '',
        min_spend: '',
        max_discount: '',
        usage_limit: '',
        per_user_limit: '1',
        is_active: true,
      });
      loadCoupons();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not create coupon.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this coupon code?')) return;
    try {
      await api.delete(`/admin/coupons/${id}`);
      toast.success('Coupon deleted.');
      loadCoupons();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not delete coupon.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-950">Promotions & Coupons</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Manage discounts, checkout vouchers, and promo campaigns.</p>
        </div>
        <Button onClick={() => setModalOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" /> Create Coupon Code
        </Button>
      </div>

      <div className="rounded-3xl border border-zinc-200/80 bg-white overflow-hidden shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50/70 border-b border-zinc-200 text-xs font-semibold uppercase text-zinc-400">
              <tr>
                <th className="py-3 px-6">Code</th>
                <th className="py-3 px-6">Discount Value</th>
                <th className="py-3 px-6">Min Spend</th>
                <th className="py-3 px-6">Usage Limit</th>
                <th className="py-3 px-6">Status</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {coupons.map((c) => (
                <tr key={c.id} className="hover:bg-zinc-50/50">
                  <td className="py-3.5 px-6 font-bold text-zinc-900 tracking-wider">{c.code}</td>
                  <td className="py-3.5 px-6 font-semibold text-emerald-600">
                    {c.type === 'free_shipping' && 'Free shipping'}
                    {c.type === 'percentage' && `${c.value}% OFF`}
                    {c.type === 'fixed' && `${formatPrice(c.value)} OFF`}
                  </td>
                  <td className="py-3.5 px-6 text-zinc-600">
                    {c.min_spend ? formatPrice(c.min_spend) : 'No minimum'}
                  </td>
                  <td className="py-3.5 px-6 text-zinc-600 font-medium">
                    {c.used_count ?? 0} / {c.usage_limit ?? '∞'}
                    {c.per_user_limit ? (
                      <span className="block text-[11px] text-zinc-400">
                        {c.per_user_limit} per user
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3.5 px-6">
                    {c.usage_limit && (c.used_count ?? 0) >= c.usage_limit ? (
                      <Badge tone="warning">Limit Reached</Badge>
                    ) : (
                      <Badge tone={c.is_active ? 'success' : 'neutral'}>
                        {c.is_active ? 'Active' : 'Disabled'}
                      </Badge>
                    )}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Promotion Voucher">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Promo Code *"
            required
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            placeholder="e.g. FLASH2026"
          />

          <div className="grid grid-cols-2 gap-4">
            <Select
              name="coupon_type"
              label="Discount Type *"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as Coupon['type'] })}
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed Dollar ($)</option>
              <option value="free_shipping">Free Shipping</option>
            </Select>
            {!freeShipping && (
              <Input
                label="Value *"
                required
                type="number"
                min={0.01}
                step="any"
                value={form.value}
                onKeyDown={(e) => blockNegativeKeys(e)}
                onChange={(e) => setForm({ ...form, value: cleanNonNegative(e.target.value) })}
                placeholder={form.type === 'percentage' ? '15' : '50'}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Min. Spend ($)"
              type="number"
              min={0}
              step="any"
              value={form.min_spend}
              onKeyDown={(e) => blockNegativeKeys(e)}
              onChange={(e) => setForm({ ...form, min_spend: cleanNonNegative(e.target.value) })}
              placeholder="300"
            />
            {!freeShipping && (
              <Input
                label="Max Discount ($)"
                type="number"
                min={0}
                step="any"
                value={form.max_discount}
                onKeyDown={(e) => blockNegativeKeys(e)}
                onChange={(e) => setForm({ ...form, max_discount: cleanNonNegative(e.target.value) })}
                placeholder="100"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Total Usage Limit"
              type="number"
              min={1}
              step={1}
              value={form.usage_limit}
              onKeyDown={(e) => blockNegativeKeys(e, true)}
              onChange={(e) => setForm({ ...form, usage_limit: cleanNonNegative(e.target.value, true) })}
              placeholder="Unlimited (e.g. 50)"
            />
            <Input
              label="Per-User Limit"
              type="number"
              min={1}
              step={1}
              value={form.per_user_limit}
              onKeyDown={(e) => blockNegativeKeys(e, true)}
              onChange={(e) => setForm({ ...form, per_user_limit: cleanNonNegative(e.target.value, true) })}
              placeholder="1"
            />
          </div>

          <div className="pt-4 flex justify-end gap-2 border-t border-zinc-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Voucher
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

