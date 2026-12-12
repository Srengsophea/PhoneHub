<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Product extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'brand_id',
        'category_id',
        'name',
        'slug',
        'sku',
        'short_description',
        'description',
        'base_price',
        'sale_price',
        'has_variants',
        'is_featured',
        'is_bestseller',
        'is_active',
        'warranty_info',
        'rating_cache',
        'reviews_count',
    ];

    protected $casts = [
        'base_price' => 'decimal:2',
        'sale_price' => 'decimal:2',
        'has_variants' => 'boolean',
        'is_featured' => 'boolean',
        'is_bestseller' => 'boolean',
        'is_active' => 'boolean',
        'rating_cache' => 'decimal:2',
        'reviews_count' => 'integer',
    ];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function variants(): HasMany
    {
        return $this->hasMany(ProductVariant::class);
    }

    public function images(): HasMany
    {
        return $this->hasMany(ProductImage::class)->orderBy('display_order');
    }

    public function primaryImage(): HasOne
    {
        return $this->hasOne(ProductImage::class)->where('is_primary', true);
    }

    public function specifications(): HasMany
    {
        return $this->hasMany(ProductSpecification::class)->orderBy('display_order');
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(Review::class)->where('status', 'approved');
    }

    public function allReviews(): HasMany
    {
        return $this->hasMany(Review::class);
    }

    public function wishlists(): HasMany
    {
        return $this->hasMany(Wishlist::class);
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeFeatured(Builder $query): Builder
    {
        return $query->where('is_featured', true);
    }

    public function scopeBestseller(Builder $query): Builder
    {
        return $query->where('is_bestseller', true);
    }

    /**
     * Resolve effective selling price for a product/variant, inheriting any
     * product-level discount when a variant does not define its own sale_price.
     */
    public function effectiveVariantPrice(?ProductVariant $variant = null): float
    {
        $basePrice = (float) $this->base_price;
        $productSale = $this->sale_price !== null ? (float) $this->sale_price : null;
        $hasProductDiscount = $productSale !== null && $productSale > 0 && $productSale < $basePrice;

        if (!$variant) {
            return $hasProductDiscount ? $productSale : $basePrice;
        }

        $variantPrice = (float) $variant->price;
        $variantSale = $variant->sale_price !== null ? (float) $variant->sale_price : null;

        if ($variantSale !== null && $variantSale > 0 && $variantSale < $variantPrice) {
            return $variantSale;
        }

        if ($hasProductDiscount) {
            $discountAmount = $basePrice - $productSale;
            return round(max(0.01, $variantPrice - $discountAmount), 2);
        }

        return $variantPrice;
    }
}
