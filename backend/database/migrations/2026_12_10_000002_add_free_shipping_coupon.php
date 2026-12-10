<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('coupons')->insertOrIgnore([
            'code' => 'FREESHIP',
            'type' => 'free_shipping',
            'value' => 0,
            'per_user_limit' => 1,
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        // Preserve any promotion already using this code and its redemption history.
    }
};
