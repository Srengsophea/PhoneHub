<?php

namespace Tests\Feature;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderCancellationTest extends TestCase
{
    use RefreshDatabase;

    private function createOrderWithStock(User $user, string $status = 'pending', string $paymentStatus = 'pending'): array
    {
        $brand = Brand::create(['name' => 'Apple', 'slug' => 'apple', 'is_active' => true]);
        $category = Category::create(['name' => 'Flagship', 'slug' => 'flagship', 'is_active' => true]);

        $product = Product::create([
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'name' => 'iPhone 16 Pro Max',
            'slug' => 'iphone-16-pro-max',
            'sku' => 'IP16PM',
            'base_price' => 1199,
            'sale_price' => 1149,
            'has_variants' => true,
            'is_active' => true,
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'IP16PM-256-NAT',
            'name' => 'Natural Titanium - 256GB',
            'color' => 'Natural Titanium',
            'storage' => '256GB',
            'price' => 1199,
            'sale_price' => 1149,
            'stock' => 5,
            'is_active' => true,
        ]);

        $order = Order::create([
            'order_number' => 'PH-20261212-TEST1',
            'user_id' => $user->id,
            'status' => $status,
            'payment_status' => $paymentStatus,
            'payment_method' => 'khqr',
            'shipping_method' => 'standard',
            'subtotal' => 1149,
            'discount_amount' => 0,
            'shipping_fee' => 0,
            'tax_amount' => 0,
            'total_amount' => 1149,
            'shipping_address_snapshot' => [
                'full_name' => $user->name,
                'phone' => '+855 87 656 560',
                'address_line_1' => 'St. 2004',
                'province' => 'Phnom Penh',
            ],
        ]);

        $order->items()->create([
            'product_id' => $product->id,
            'variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_name' => $variant->name,
            'sku' => $variant->sku,
            'unit_price' => 1149,
            'quantity' => 2,
            'subtotal' => 2298,
        ]);

        return [$order, $variant];
    }

    public function test_customer_can_cancel_pending_unpaid_order_and_restore_stock(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        [$order, $variant] = $this->createOrderWithStock($user, 'pending', 'pending');

        $res = $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/orders/{$order->order_number}/cancel");

        $res->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'status' => 'cancelled',
                    'payment_status' => 'cancelled',
                ],
            ]);

        // 5 + 2 restored = 7
        $this->assertEquals(7, $variant->fresh()->stock);
        $this->assertDatabaseHas('order_status_histories', [
            'order_id' => $order->id,
            'status' => 'cancelled',
        ]);
    }

    public function test_customer_cannot_cancel_paid_order(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        [$order, $variant] = $this->createOrderWithStock($user, 'pending', 'paid');

        $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/orders/{$order->order_number}/cancel")
            ->assertStatus(422);

        $this->assertEquals(5, $variant->fresh()->stock);
        $this->assertEquals('paid', $order->fresh()->payment_status);
    }

    public function test_customer_cannot_cancel_another_users_order(): void
    {
        $owner = User::factory()->create(['role' => 'customer']);
        $other = User::factory()->create(['role' => 'customer']);
        [$order] = $this->createOrderWithStock($owner, 'pending', 'pending');

        $this->actingAs($other, 'sanctum')
            ->postJson("/api/v1/orders/{$order->order_number}/cancel")
            ->assertStatus(403);
    }
}
