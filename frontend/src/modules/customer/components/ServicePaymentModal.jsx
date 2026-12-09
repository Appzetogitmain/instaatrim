import { useState } from 'react';
import { CheckCircle2, Banknote, Smartphone, X } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:6200/api';

/**
 * Shown in the customer's app when the salon taps "Complete" on a booking whose bill is not paid yet.
 * - Pay at Salon → the service is completed (customer pays cash / card at the salon).
 * - Pay Online   → Razorpay (same flow as checkout). The service is completed ONLY after the payment
 *                  succeeds; closing Razorpay / a failed payment leaves the booking as it was.
 */
export const ServicePaymentModal = ({ booking, onClose, onComplete, showToast }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // payment went through but the booking could not be completed (e.g. network) → retry with the same payment
  const [paidId, setPaidId] = useState(null);
  // Pay Online → choose "Pay Now" (Razorpay) or "Pay at Salon" (UPI / card / wallet at the salon, no cash)
  const [showOnlineModes, setShowOnlineModes] = useState(false);

  if (!booking) return null;
  const amount = Number(booking.finalPaid) || 0;

  const finish = async (extra) => {
    setBusy(true);
    setError(null);
    try {
      await onComplete(booking.id, extra);
      onClose();
    } catch (e) {
      setError(e?.message || 'Could not complete. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const completeAfterOnlinePayment = (paymentId) =>
    finish({ paymentMethod: 'Pay Online', paymentStatus: 'Paid', transactionId: paymentId });

  const payOnline = async () => {
    if (paidId) return completeAfterOnlinePayment(paidId);
    setBusy(true);
    setError(null);
    try {
      // 1. Create order on backend
      const res = await fetch(`${API_BASE}/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount })
      });
      const data = await res.json();
      if (!data.success) throw new Error('Failed to initialize payment');

      const rzp = new window.Razorpay({
        key: 'rzp_test_S3IcSS1NbymL6D', // same key as checkout
        amount: data.data.amount,
        currency: data.data.currency,
        name: 'DrimStyle',
        description: `Salon Booking Payment #${booking.id}`,
        order_id: data.data.id,
        handler: async (response) => {
          // 2. Verify payment on backend, then complete the service
          try {
            const verifyRes = await fetch(`${API_BASE}/payments/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              })
            });
            const verifyData = await verifyRes.json();
            if (!verifyData.success) throw new Error('Payment verification failed');
            setPaidId(response.razorpay_payment_id);
            await completeAfterOnlinePayment(response.razorpay_payment_id);
          } catch {
            setError('Payment verification failed. Please contact support.');
            setBusy(false);
          }
        },
        prefill: { name: booking.customerName || 'Customer', contact: booking.customerPhone || '' },
        theme: { color: '#881337' },
        modal: {
          // Razorpay opened but not paid → nothing is completed
          ondismiss: () => {
            setBusy(false);
            showToast('Payment cancelled');
          }
        }
      });
      rzp.on('payment.failed', (response) => {
        setError('Payment failed: ' + (response?.error?.description || 'Please try again.'));
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      setError(e?.message || 'Failed to start payment');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-stone-900/50" onClick={busy ? undefined : onClose} />
      <div className="relative w-full max-w-[380px] bg-white rounded-2xl shadow-elevated border border-stone-200/90 p-4 space-y-3">
        <button
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
          className="absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center text-stone-500 hover:bg-stone-100 disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center space-y-1 pt-1">
          <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6 stroke-[2]" />
          </div>
          <h3 className="text-sm font-bold text-stone-900">Service has been completed</h3>
          <p className="text-[11px] text-stone-500">
            {booking.salonName} • #{booking.id}
          </p>
          <p className="text-xs text-stone-700">
            Amount to pay: <span className="font-bold text-brand-maroon">₹{amount}</span>
          </p>
        </div>

        <p className="text-[10.5px] font-bold text-stone-400 uppercase tracking-wider">Payment Method</p>

        <div className="space-y-1.5">
          <button
            onClick={() => finish({})}
            disabled={busy || Boolean(paidId)}
            className="w-full flex items-center gap-2.5 p-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-left disabled:opacity-50"
          >
            <div className="p-1.5 bg-white rounded-lg border border-stone-200 shadow-xs">
              <Banknote className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-stone-900">Pay at Salon</p>
              <p className="text-[9.5px] text-stone-500">Pay cash or card at the salon</p>
            </div>
          </button>

          <button
            onClick={() => (paidId ? payOnline() : setShowOnlineModes((v) => !v))}
            disabled={busy}
            className="w-full flex items-center gap-2.5 p-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-left disabled:opacity-50"
          >
            <div className="p-1.5 bg-white rounded-lg border border-stone-200 shadow-xs">
              <Smartphone className="w-4 h-4 text-emerald-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-stone-900">{paidId ? 'Payment received — tap to finish' : 'Pay Online'}</p>
              <p className="text-[9.5px] text-stone-500">Cards, UPI, Wallets, NetBanking (via Razorpay)</p>
            </div>
          </button>

          {showOnlineModes && !paidId && (
            <div className="ml-4 pl-3 border-l-2 border-emerald-100 space-y-1.5">
              <button
                onClick={payOnline}
                disabled={busy}
                className="w-full p-2 rounded-lg border border-stone-200 hover:bg-stone-50 text-left disabled:opacity-50"
              >
                <p className="text-[11px] font-bold text-stone-900">Pay Now</p>
                <p className="text-[9.5px] text-stone-500">Pay online now via Razorpay</p>
              </button>
              <button
                onClick={() => finish({})}
                disabled={busy}
                className="w-full p-2 rounded-lg border border-stone-200 hover:bg-stone-50 text-left disabled:opacity-50"
              >
                <p className="text-[11px] font-bold text-stone-900">Pay at Salon</p>
                <p className="text-[9.5px] text-stone-500">Any mode except cash (UPI, Card, Wallet)</p>
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">{error}</p>}
        {busy && <p className="text-[10.5px] text-stone-500 text-center">Please wait…</p>}
      </div>
    </div>
  );
};
