import { useState, useEffect } from 'react';
import { X, CheckCircle, Clock, ShieldCheck, Smartphone, RefreshCw, Loader2, Sparkles, Printer, ArrowRight, Download } from 'lucide-react';
import { type GeneratedKHQR } from '@/lib/khqr';
import { formatPrice } from '@/lib/format';
import { Button } from './ui';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { updateLocalOrderStatus } from '@/lib/orders';
import { printOrderInvoice } from '@/lib/invoicePrinter';

interface KHQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  khqrData: GeneratedKHQR | null;
  order?: any;
}

export function KHQRModal({ isOpen, onClose, onSuccess, khqrData: initialKhqrData, order }: KHQRModalProps) {
  const [khqrData, setKhqrData] = useState<GeneratedKHQR | null>(initialKhqrData);
  const [timeLeft, setTimeLeft] = useState(5 * 60);
  const [checking, setChecking] = useState(false);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    setKhqrData(initialKhqrData);
  }, [initialKhqrData]);

  useEffect(() => {
    if (!isOpen || !khqrData) return;
    setTimeLeft(5 * 60);
    setPaid(false);

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen]);

  // Real-time verification with NBC Bakong Open API (ONLY confirms if money actually received)
  useEffect(() => {
    if (!isOpen || !khqrData || paid) return;
    let isSubscribed = true;

    const poll = async () => {
      try {
        const res = await api.post(`/orders/${encodeURIComponent(khqrData.billNumber)}/verify-payment`, {
          md5: khqrData.md5,
        });

        // ONLY mark paid if Bakong API actually verified the transaction
        if (isSubscribed && res.data?.paid) {
          setPaid(true);
          setChecking(false);
          updateLocalOrderStatus(khqrData.billNumber, 'confirmed', 'paid');
          toast.success('Payment received successfully via Bakong KHQR!');
          setTimeout(() => {
            onSuccess();
          }, 1200);
        }
      } catch (err) {
        // Silently continue polling
      }
    };

    const initialTimer = setTimeout(poll, 2500);
    const interval = setInterval(poll, 3000);

    return () => {
      isSubscribed = false;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [isOpen, khqrData?.billNumber, khqrData?.md5, paid, onSuccess]);

  if (!isOpen || !khqrData) return null;

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeFormatted = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

  const handleConfirmPaid = async () => {
    if (!khqrData) return;
    setChecking(true);
    try {
      const res = await api.post(`/orders/${encodeURIComponent(khqrData.billNumber)}/verify-payment`, {
        md5: khqrData.md5,
      });

      if (res.data?.paid) {
        updateLocalOrderStatus(khqrData.billNumber, 'confirmed', 'paid');
        setPaid(true);
        toast.success('Payment verified! Your order is confirmed.');
        return;
      }

      // DO NOT mark paid if Bakong account has not received the transfer
      toast.error('Payment not detected in Bakong account yet. Please scan the QR code to complete transfer.');
    } catch (err) {
      toast.error('Unable to verify transaction with Bakong at this moment.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl border border-zinc-100">
        {/* KHQR Official Red Header */}
        <div className="bg-[#E12326] px-6 py-4 text-white flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-white flex items-center justify-center font-black text-sm tracking-wider text-[#E12326] shadow-sm">
              KH
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-lg tracking-wide">KHQR</span>
                <span className="text-[10px] font-bold bg-white/20 text-white px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Bakong
                </span>
              </div>
              <p className="text-[11px] text-white/90 font-medium">National Bank of Cambodia Standard</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 text-center space-y-4">
          {paid ? (
            <div className="py-8 space-y-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 animate-bounce">
                <CheckCircle className="h-10 w-10" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-extrabold text-zinc-950">Payment Confirmed!</h3>
                <p className="text-xs text-zinc-500">
                  Transaction verified on the National Bank of Cambodia Bakong network.
                </p>
                {khqrData && (
                  <p className="text-xs font-mono font-bold text-zinc-800 pt-1">
                    Order #{khqrData.billNumber}
                  </p>
                )}
              </div>

              <div className="pt-2 flex flex-col gap-2.5">
                {order && (
                  <Button
                    type="button"
                    onClick={() => printOrderInvoice(order)}
                    className="w-full text-xs font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm rounded-lg h-11 justify-center"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Invoice (PDF)</span>
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={onSuccess}
                  variant="outline"
                  className="w-full text-xs font-bold gap-2 border-zinc-300 hover:bg-zinc-50 rounded-lg h-11 justify-center"
                >
                  <span>View Order Tracking</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Official Bakong KHQR Card */}
              <div className="mx-auto w-full max-w-[300px] rounded-2xl border border-zinc-200 bg-white shadow-lg overflow-hidden text-left">
                {/* Official KHQR Red Header */}
                <div className="bg-[#E12326] h-12 flex items-center justify-center">
                  <svg viewBox="0 0 88 24" className="h-5 w-auto" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="2" y1="2" x2="2" y2="22" />
                    <line x1="14" y1="2" x2="3" y2="12" />
                    <line x1="3" y1="12" x2="14" y2="22" />
                    <line x1="23" y1="2" x2="23" y2="22" />
                    <line x1="36" y1="2" x2="36" y2="22" />
                    <line x1="23" y1="12" x2="36" y2="12" />
                    <rect x="45" y="2" width="20" height="20" rx="2.5" />
                    <line x1="54" y1="13" x2="64" y2="23" />
                    <line x1="71" y1="2" x2="71" y2="22" />
                    <path d="M71 2 H80 A5 5 0 0 1 80 12 H71" />
                    <line x1="77" y1="12" x2="84" y2="22" />
                  </svg>
                </div>

                {/* Folded Corner Triangle + Merchant & Amount */}
                <div className="relative px-6 pt-4 pb-3.5">
                  <svg viewBox="0 0 24 24" className="absolute right-0 top-0 h-6 w-6" aria-hidden="true">
                    <polygon points="0,0 24,0 24,24" fill="#E12326" />
                  </svg>
                  <p className="text-xs font-semibold text-zinc-700 truncate">{khqrData.merchantName}</p>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black text-zinc-950 tracking-tight">
                      {khqrData.amountUsd.toFixed(2)}
                    </span>
                    <span className="text-xs font-semibold text-zinc-700 uppercase">
                      USD
                    </span>
                  </div>
                </div>

                {/* Official Dashed Divider */}
                <div className="border-t border-dashed border-zinc-300" />

                {/* QR Code + Official Bakong Red Star Emblem */}
                <div className="p-5 flex items-center justify-center">
                  <div className="relative w-52 h-52 flex items-center justify-center">
                    <img
                      src={khqrData.qrImageDataUrl}
                      alt="Bakong KHQR Payment Code"
                      className="w-full h-full object-contain select-none"
                    />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full bg-white p-[3px] shadow-sm flex items-center justify-center">
                        <div className="w-full h-full rounded-full bg-[#E12326] flex items-center justify-center">
                          <svg viewBox="0 0 32 32" className="w-6 h-6" aria-hidden="true">
                            <rect x="8.5" y="8.5" width="15" height="15" fill="none" stroke="white" strokeWidth="1.6" />
                            <rect x="8.5" y="8.5" width="15" height="15" fill="none" stroke="white" strokeWidth="1.6" transform="rotate(45 16 16)" />
                            <circle cx="16" cy="16" r="5.5" fill="#E12326" />
                            <path d="M19.2 13.4 A4 4 0 1 0 19.2 18.6" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
                          </svg>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Expiry countdown and live status */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/70 text-xs shadow-2xs">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600"></span>
                  </span>
                  <span>Live Bakong detection active</span>
                </div>
                <div className="flex items-center gap-1 font-mono font-bold text-zinc-600">
                  <Clock className="h-3.5 w-3.5 text-zinc-500" />
                  <span>{timeFormatted}</span>
                </div>
              </div>

              {/* Supported Banking Apps */}
              <div className="text-[11px] text-zinc-400 font-medium leading-relaxed">
                Scan with <strong className="text-zinc-600">ABA Mobile</strong>,{' '}
                <strong className="text-zinc-600">Bakong App</strong>,{' '}
                <strong className="text-zinc-600">Wing Bank</strong>,{' '}
                <strong className="text-zinc-600">ACLEDA</strong>, or any Cambodia banking app.
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                <Button
                  onClick={handleConfirmPaid}
                  loading={checking}
                  size="lg"
                  className="w-full bg-[#E12326] hover:bg-[#c11b1e] text-white font-bold text-sm shadow-md"
                >
                  <ShieldCheck className="h-4 w-4 mr-2" />
                  Check Payment Status
                </Button>

                <div className="flex gap-2">
                  <a
                    href={khqrData.deeplink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-2 text-xs font-semibold text-zinc-700 hover:text-zinc-950 border border-zinc-200 rounded-xl hover:bg-zinc-50 transition flex items-center justify-center gap-1.5"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-zinc-500" />
                    Open in Bakong App
                  </a>
                  <button
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-800 transition"
                  >
                    Close & Pay Later
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
