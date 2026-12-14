<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Review;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProductController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Product::query()
            ->active()
            ->with(['brand', 'category', 'variants', 'images', 'primaryImage']);

        // Search
        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('sku', 'like', "%{$search}%")
                  ->orWhere('short_description', 'like', "%{$search}%")
                  ->orWhereHas('brand', function ($bq) use ($search) {
                      $bq->where('name', 'like', "%{$search}%");
                  });
            });
        }

        // Brand filter (slug or ID)
        if ($brand = $request->input('brand')) {
            $query->whereHas('brand', function ($bq) use ($brand) {
                if (is_numeric($brand)) {
                    $bq->where('id', $brand);
                } else {
                    $bq->where('slug', $brand);
                }
            });
        }

        // Category filter (slug or ID)
        if ($category = $request->input('category')) {
            $query->whereHas('category', function ($cq) use ($category) {
                if (is_numeric($category)) {
                    $cq->where('id', $category);
                } else {
                    $cq->where('slug', $category);
                }
            });
        }

        // Price range
        if ($request->filled('min_price')) {
            $query->where('base_price', '>=', (float) $request->input('min_price'));
        }
        if ($request->filled('max_price')) {
            $query->where('base_price', '<=', (float) $request->input('max_price'));
        }

        // RAM & Storage filter via variants
        if ($ram = $request->input('ram')) {
            $query->whereHas('variants', function ($vq) use ($ram) {
                $vq->where('ram', 'like', "%{$ram}%");
            });
        }
        if ($storage = $request->input('storage')) {
            $query->whereHas('variants', function ($vq) use ($storage) {
                $vq->where('storage', 'like', "%{$storage}%");
            });
        }

        // In Stock filter
        if ($request->boolean('in_stock')) {
            $query->whereHas('variants', function ($vq) {
                $vq->where('stock', '>', 0);
            });
        }

        // On Sale filter
        if ($request->boolean('on_sale')) {
            $query->where(function ($q) {
                $q->whereNotNull('sale_price')
                  ->orWhereHas('variants', function ($vq) {
                      $vq->whereNotNull('sale_price');
                  });
            });
        }

        // Featured filter
        if ($request->boolean('featured')) {
            $query->featured();
        }

        // Sorting
        $sort = $request->input('sort', 'featured');
        match ($sort) {
            'newest' => $query->latest(),
            'price_asc' => $query->orderBy('base_price', 'asc'),
            'price_desc' => $query->orderBy('base_price', 'desc'),
            'best_selling' => $query->orderBy('is_bestseller', 'desc')->latest(),
            'highest_rated' => $query->orderBy('rating_cache', 'desc')->orderBy('reviews_count', 'desc'),
            default => $query->orderBy('is_featured', 'desc')->latest(),
        };

        $perPage = (int) $request->input('per_page', 12);
        $products = $query->paginate($perPage);

        return response()->json([
            'success' => true,
            'data' => $products->items(),
            'meta' => [
                'current_page' => $products->currentPage(),
                'last_page' => $products->lastPage(),
                'per_page' => $products->perPage(),
                'total' => $products->total(),
            ],
        ]);
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $product = Product::active()
            ->where('slug', $slug)
            ->with([
                'brand',
                'category',
                'variants.images',
                'images',
                'specifications',
                'reviews' => function ($q) {
                    $q->where('status', 'approved')->with(['user', 'images'])->latest();
                },
            ])
            ->firstOrFail();

        $similarProducts = Product::active()
            ->where('id', '!=', $product->id)
            ->with(['brand', 'category', 'variants', 'images', 'primaryImage'])
            ->orderByRaw(
                'CASE WHEN brand_id = ? THEN 0 WHEN category_id = ? THEN 1 ELSE 2 END ASC, ABS(base_price - ?) ASC',
                [$product->brand_id ?? 0, $product->category_id ?? 0, (float) $product->base_price]
            )
            ->limit(4)
            ->get();

        $canReview = false;
        $hasReviewed = false;
        $eligibleOrderItemId = null;

        if ($user = $request->user('sanctum')) {
            $hasReviewed = Review::where('user_id', $user->id)
                ->where('product_id', $product->id)
                ->exists();

            if (!$hasReviewed) {
                $eligibleItem = OrderItem::whereHas('order', function ($q) use ($user) {
                    $q->where('user_id', $user->id)
                      ->where('status', 'delivered');
                })
                    ->where('product_id', $product->id)
                    ->whereDoesntHave('review')
                    ->latest('id')
                    ->first();

                if ($eligibleItem) {
                    $canReview = true;
                    $eligibleOrderItemId = $eligibleItem->id;
                }
            }
        }

        return response()->json([
            'success' => true,
            'data' => $product,
            'similar_products' => $similarProducts,
            'can_review' => $canReview,
            'has_reviewed' => $hasReviewed,
            'eligible_order_item_id' => $eligibleOrderItemId,
        ]);
    }

    public function suggestions(Request $request): JsonResponse
    {
        $q = trim((string)$request->input('q', ''));
        if (strlen($q) < 1) {
            return response()->json(['success' => true, 'data' => []]);
        }

        $products = Product::active()
            ->where(function ($query) use ($q) {
                $query->where('name', 'like', "%{$q}%")
                      ->orWhereHas('brand', function ($b) use ($q) {
                          $b->where('name', 'like', "%{$q}%");
                      });
            })
            ->with(['brand', 'primaryImage'])
            ->limit(8)
            ->get(['id', 'brand_id', 'name', 'slug', 'base_price', 'sale_price']);

        return response()->json([
            'success' => true,
            'data' => $products,
        ]);
    }
}
