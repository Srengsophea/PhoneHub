<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Coupon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminCouponController extends Controller
{
    public function index(): JsonResponse
    {
        $coupons = Coupon::withCount('usages')->latest()->paginate(15);

        return response()->json([
            'success' => true,
            'data' => $coupons->items(),
            'meta' => [
                'current_page' => $coupons->currentPage(),
                'last_page' => $coupons->lastPage(),
                'total' => $coupons->total(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $code = $request->input('code');
        if (is_string($code)) {
            $request->merge(['code' => strtoupper(trim($code))]);
        }

        $validated = $request->validate([
            'code' => 'required|string|unique:coupons,code|max:50',
            'type' => ['required', Rule::in(['fixed', 'percentage', Coupon::TYPE_FREE_SHIPPING])],
            'value' => 'exclude_if:type,free_shipping|required|numeric|min:0.01',
            'min_spend' => 'nullable|numeric|min:0',
            'max_discount' => 'exclude_if:type,free_shipping|nullable|numeric|min:0',
            'start_date' => 'nullable|date',
            'end_date' => 'nullable|date|after_or_equal:start_date',
            'usage_limit' => 'nullable|integer|min:1',
            'per_user_limit' => 'nullable|integer|min:1',
            'is_active' => 'boolean',
        ]);

        $coupon = Coupon::create(array_merge($validated, [
            'value' => $validated['value'] ?? 0,
            'per_user_limit' => $validated['per_user_limit'] ?? 1,
            'is_active' => $validated['is_active'] ?? true,
        ]));

        AuditLog::create([
            'user_id' => $request->user()->id,
            'action' => 'coupon_created',
            'entity_type' => 'Coupon',
            'entity_id' => $coupon->id,
            'new_values' => $coupon->toArray(),
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Coupon created successfully.',
            'data' => $coupon,
        ], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $coupon = Coupon::findOrFail($id);
        $coupon->delete();

        AuditLog::create([
            'user_id' => $request->user()->id,
            'action' => 'coupon_deleted',
            'entity_type' => 'Coupon',
            'entity_id' => $id,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Coupon deleted successfully.',
        ]);
    }
}
