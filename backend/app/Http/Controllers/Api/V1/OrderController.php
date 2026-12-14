<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Review;
use App\Services\BakongKhqrService;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class OrderController extends Controller
{
    public function __construct(
        protected BakongKhqrService $bakongService,
        protected InventoryService $inventoryService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $orders = Order::where('user_id', $user->id)
            ->with(['items.product.primaryImage', 'items.review', 'payments'])
            ->latest()
            ->paginate(10);

        $reviewedProductIds = Review::where('user_id', $user->id)
            ->pluck('product_id')
            ->unique()
            ->values();

        return response()->json([
            'success' => true,
            'data' => $orders->items(),
            'reviewed_product_ids' => $reviewedProductIds,
            'meta' => [
                'current_page' => $orders->currentPage(),
                'last_page' => $orders->lastPage(),
                'total' => $orders->total(),
            ],
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $user = $request->user();

        $order = Order::where('id', $id)
            ->where('user_id', $user->id)
            ->with([
                'items.product.primaryImage',
                'items.review',
                'statusHistories',
                'payments',
            ])
            ->firstOrFail();

        return response()->json([
            'success' => true,
            'data' => $order,
        ]);
    }

    public function track(string $orderNumber): JsonResponse
    {
        if (empty($orderNumber) || $orderNumber === 'undefined' || $orderNumber === 'null') {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid PhoneHub tracking number.',
            ], 400);
        }

        $order = Order::where('order_number', $orderNumber)
            ->with([
                'items.product.primaryImage',
                'items.review',
                'statusHistories',
                'payments',
            ])
            ->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => "Order #{$orderNumber} was not found. Please double-check your tracking ID.",
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $order,
        ]);
    }

    public function verifyPayment(Request $request, string $orderNumber): JsonResponse
    {
        $order = Order::where('order_number', $orderNumber)->first();
        if (!$order && is_numeric($orderNumber)) {
            $order = Order::where('id', (int) $orderNumber)->first();
        }

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => "Order #{$orderNumber} was not found.",
            ], 404);
        }

        if ($order->status === 'cancelled') {
            return response()->json([
                'success' => false,
                'message' => 'This order has been cancelled and cannot be paid.',
            ], 422);
        }

        if ($order->payment_status === 'paid') {
            return response()->json([
                'success' => true,
                'paid' => true,
                'message' => 'Payment has been confirmed.',
                'data' => $order->fresh(['items.product.primaryImage', 'statusHistories', 'payments']),
            ]);
        }

        if ($order->status === 'cancelled') {
            return response()->json([
                'success' => false,
                'paid' => false,
                'message' => 'This order has been cancelled and can no longer be paid.',
            ], 422);
        }

        $payment = $order->payments()->latest()->first();
        $md5 = trim((string) ($request->input('md5') ?? $payment?->payload['md5'] ?? ''));

        if ($md5 === '') {
            return response()->json([
                'success' => false,
                'paid' => false,
                'message' => 'No KHQR transaction hash found for this order. Please regenerate the KHQR code.',
            ], 422);
        }

        $check = $this->bakongService->checkTransactionByMd5($md5);

        if (!$check['configured']) {
            return response()->json([
                'success' => false,
                'paid' => false,
                'message' => $check['message'],
            ], 503);
        }

        if ($check['paid']) {
            $txData = $check['data'];

            $order->update([
                'payment_status' => 'paid',
                'status' => 'confirmed',
            ]);

            if ($payment) {
                $payload = $payment->payload ?? [];
                $payload['md5'] = $md5;
                $payload['bakong_transaction'] = $txData;
                $payload['verified_at'] = now()->toIso8601String();
                $payment->update([
                    'status' => 'paid',
                    'payload' => $payload,
                ]);
            } else {
                $order->payments()->create([
                    'transaction_id' => 'KHQR-' . strtoupper(Str::random(8)),
                    'provider' => 'khqr',
                    'amount' => $order->total_amount,
                    'currency' => (string) ($txData['currency'] ?? 'USD'),
                    'status' => 'paid',
                    'payload' => [
                        'provider' => 'Official NBC Bakong KHQR',
                        'md5' => $md5,
                        'verified_at' => now()->toIso8601String(),
                        'bakong_transaction' => $txData,
                    ],
                ]);
            }

            $payer = $txData['fromAccountId'] ?? 'Customer';
            $order->statusHistories()->create([
                'status' => 'confirmed',
                'notes' => "Payment verified via Official NBC Bakong Open API (Payer: {$payer}).",
            ]);

            return response()->json([
                'success' => true,
                'paid' => true,
                'message' => 'Payment confirmed on Bakong network! Your order has been confirmed.',
                'data' => $order->fresh(['items.product.primaryImage', 'statusHistories', 'payments']),
            ]);
        }

        return response()->json([
            'success' => true,
            'paid' => false,
            'message' => $check['message'],
            'data' => $order,
        ]);
    }

    public function generateKhqr(Request $request, string $orderNumber): JsonResponse
    {
        $order = Order::where('order_number', $orderNumber)->first();
        if (!$order && is_numeric($orderNumber)) {
            $order = Order::where('id', (int) $orderNumber)->first();
        }

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => "Order #{$orderNumber} was not found.",
            ], 404);
        }

        if ($order->status === 'cancelled') {
            return response()->json([
                'success' => false,
                'message' => 'This order has been cancelled and cannot be paid.',
            ], 422);
        }

        $currency = strtoupper((string) $request->input('currency', 'USD')) === 'KHR' ? 'KHR' : 'USD';

        try {
            $khqr = $this->bakongService->generateIndividualKhqr(
                (float) $order->total_amount,
                $order->order_number,
                $currency,
                withDeeplink: true
            );

            $payment = $order->payments()->latest()->first();
            if ($payment) {
                $payload = $payment->payload ?? [];
                $payload['provider'] = 'Official NBC Bakong KHQR';
                $payload['account_name'] = $khqr['merchantName'];
                $payload['account_number'] = $khqr['accountId'];
                $payload['bakong_id'] = $khqr['accountId'];
                $payload['md5'] = $khqr['md5'];
                $payload['qr_string'] = $khqr['qrString'];
                $payload['khqr_payload'] = $khqr['qrString'];
                $payload['expires_at'] = $khqr['expiresAt'];
                if (!empty($khqr['deeplink'])) {
                    $payload['deeplink'] = $khqr['deeplink'];
                }
                $payment->update([
                    'currency' => $khqr['currency'],
                    'payload' => $payload,
                ]);
            }

            return response()->json([
                'success' => true,
                'data' => $khqr,
            ]);
        } catch (RuntimeException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Unable to generate official Bakong KHQR.',
            ], 500);
        }
    }

    /**
     * Allow the order owner (or admin) to cancel a pending, unpaid order
     * and automatically restore reserved variant stock.
     */
    public function cancel(Request $request, string $orderNumber): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'reason' => 'nullable|string|max:500',
        ]);

        return DB::transaction(function () use ($user, $orderNumber, $validated) {
            $query = Order::where('order_number', $orderNumber);
            if (is_numeric($orderNumber)) {
                $query->orWhere('id', (int) $orderNumber);
            }

            /** @var Order|null $order */
            $order = $query->lockForUpdate()->with('items')->first();

            if (!$order) {
                return response()->json([
                    'success' => false,
                    'message' => "Order #{$orderNumber} was not found.",
                ], 404);
            }

            if ($order->user_id !== $user->id && !$user->isAdmin()) {
                return response()->json([
                    'success' => false,
                    'message' => 'You are not authorized to cancel this order.',
                ], 403);
            }

            if ($order->status === 'cancelled') {
                return response()->json([
                    'success' => false,
                    'message' => 'This order has already been cancelled.',
                ], 422);
            }

            if ($order->payment_status === 'paid') {
                return response()->json([
                    'success' => false,
                    'message' => 'Paid orders cannot be cancelled. Please contact PhoneHub support for assistance.',
                ], 422);
            }

            if ($order->status !== 'pending') {
                return response()->json([
                    'success' => false,
                    'message' => 'Only pending unpaid orders can be cancelled.',
                ], 422);
            }

            $reason = trim((string) ($validated['reason'] ?? ''));
            $notes = $reason !== ''
                ? "Cancelled by customer: {$reason}"
                : 'Cancelled by customer before payment.';

            $order->addStatusHistory('cancelled', $notes, $user->id);
            $order->update(['payment_status' => 'cancelled']);

            $order->payments()
                ->where('status', 'pending')
                ->update(['status' => 'cancelled']);

            $itemsForRestock = $order->items->map(fn ($item) => [
                'product_id' => $item->product_id,
                'variant_id' => $item->variant_id,
                'quantity' => $item->quantity,
            ])->toArray();

            if (!empty($itemsForRestock)) {
                $this->inventoryService->restoreStock(
                    $itemsForRestock,
                    $order->id,
                    $user->id,
                    'cancellation'
                );
            }

            return response()->json([
                'success' => true,
                'message' => 'Order cancelled successfully.',
                'data' => $order->fresh([
                    'items.product.primaryImage',
                    'statusHistories',
                    'payments',
                ]),
            ]);
        });
    }
}
