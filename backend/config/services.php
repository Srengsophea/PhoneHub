<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID', '768009154981-5jsg5cqo3l1dgfloqg1pbnb5m4ujs54p.apps.googleusercontent.com'),
    ],

    'bakong' => [
        'api_base_url' => rtrim((string) env('BAKONG_API_BASE_URL', 'https://api-bakong.nbc.gov.kh'), '/'),
        'token' => env('BAKONG_API_TOKEN', ''),
        'account_id' => env('BAKONG_ACCOUNT_ID', ''),
        'merchant_name' => env('BAKONG_MERCHANT_NAME', 'PhoneHub'),
        'merchant_city' => env('BAKONG_MERCHANT_CITY', 'Phnom Penh'),
        'store_label' => env('BAKONG_STORE_LABEL', 'PhoneHub'),
        'terminal_label' => env('BAKONG_TERMINAL_LABEL', 'Mobile App'),
        'mobile_number' => env('BAKONG_MOBILE_NUMBER', ''),
        'usd_to_khr_rate' => (int) env('BAKONG_USD_TO_KHR_RATE', 4100),
        'expiry_minutes' => (int) env('BAKONG_EXPIRY_MINUTES', 15),
        'app_name' => env('BAKONG_APP_NAME', 'PhoneHub'),
        'app_icon_url' => env('BAKONG_APP_ICON_URL', ''),
        'callback_url' => env('BAKONG_CALLBACK_URL', 'phonehub://payment/callback'),
    ],

];
