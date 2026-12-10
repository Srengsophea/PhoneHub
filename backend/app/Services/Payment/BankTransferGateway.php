<?php

namespace App\Services\Payment;

use App\Models\Order;
use App\Models\Payment;
use App\Services\BakongKhqrService;
use Illuminate\Support\Str;

class BankTransferGateway implements PaymentGatewayInterface
{
    public function __construct(protected ?BakongKhqrService $bakongService = null)
    {
        $this->bakongService ??= app(BakongKhqrService::class);
    }

    public function process(Order $order, array $paymentData = []): array
    {
        $refNumber = 'KHQR-' . strtoupper(Str::random(8));
        $currency = strtoupper((string) ($paymentData['currency'] ?? 'USD')) === 'KHR' ? 'KHR' : 'USD';

        // Generate EMVCo KHQR + MD5 locally during checkout (no external network call inside DB transaction)
        $khqr = $this->bakongService->generateIndividualKhqr(
            (float) $order->total_amount,
            $order->order_number,
            $currency,
            withDeeplink: false
        );

        $payment = Payment::create([
            'order_id' => $order->id,
            'transaction_id' => $refNumber,
            'provider' => 'khqr',
            'amount' => $order->total_amount,
            'currency' => $khqr['currency'],
            'status' => 'pending',
            'payload' => [
                'provider' => 'Official NBC Bakong KHQR',
                'bank_name' => 'Bakong KHQR (All Banks)',
                'account_name' => $khqr['merchantName'],
                'account_number' => $khqr['accountId'],
                'bakong_id' => $khqr['accountId'],
                'reference_code' => $order->order_number,
                'khqr_payload' => $khqr['qrString'],
                'qr_string' => $khqr['qrString'],
                'md5' => $khqr['md5'],
                'expires_at' => $khqr['expiresAt'],
            ],
        ]);

        $order->update([
            'payment_status' => 'pending',
            'payment_method' => 'khqr',
        ]);

        return [
            'success' => true,
            'payment' => $payment,
            'message' => 'Official Bakong KHQR generated. Scan to complete payment.',
            'redirect_url' => null,
            'bank_info' => $payment->payload,
        ];
    }

    public function handleWebhook(array $payload, ?string $signature = null): array
    {
        $txId = $payload['tran_id'] ?? null;
        if ($txId) {
            $payment = Payment::where('transaction_id', $txId)->first();
            if ($payment) {
                $payment->update([
                    'status' => 'paid',
                    'payload' => array_merge($payment->payload ?? [], ['webhook' => $payload]),
                ]);
                $payment->order->update(['payment_status' => 'paid']);
                $payment->order->addStatusHistory('confirmed', 'Payment received via Official Bakong KHQR.');
                return ['success' => true];
            }
        }
        return ['success' => false, 'message' => 'Payment not found.'];
    }
}
