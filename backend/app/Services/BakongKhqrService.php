<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Official National Bank of Cambodia (NBC) Bakong KHQR Service.
 *
 * Generates EMVCo-compliant Individual KHQR payloads locally with CRC16-CCITT
 * and MD5 hashing, and integrates directly with the official Bakong Open API
 * (https://api-bakong.nbc.gov.kh) for transaction verification and deeplinks.
 */
class BakongKhqrService
{
    public function baseUrl(): string
    {
        return rtrim((string) config('services.bakong.api_base_url', 'https://api-bakong.nbc.gov.kh'), '/');
    }

    public function token(): string
    {
        return trim((string) config('services.bakong.token', ''));
    }

    public function accountId(): string
    {
        return trim((string) config('services.bakong.account_id', ''));
    }

    public function merchantName(): string
    {
        return trim((string) config('services.bakong.merchant_name', 'PhoneHub')) ?: 'PhoneHub';
    }

    public function merchantCity(): string
    {
        return trim((string) config('services.bakong.merchant_city', 'Phnom Penh')) ?: 'Phnom Penh';
    }

    public function usdToKhrRate(): int
    {
        $rate = (int) config('services.bakong.usd_to_khr_rate', 4100);
        return $rate > 0 ? $rate : 4100;
    }

    public function expiryMinutes(): int
    {
        $minutes = (int) config('services.bakong.expiry_minutes', 15);
        return $minutes > 0 ? $minutes : 15;
    }

    public function isConfigured(): bool
    {
        return $this->accountId() !== '';
    }

    public function hasApiToken(): bool
    {
        return $this->token() !== '';
    }

    /**
     * Generates an official NBC Bakong EMVCo Individual KHQR string, MD5 hash,
     * and optional Bakong mobile deeplink.
     *
     * @return array{
     *   qrString: string,
     *   md5: string,
     *   amount: float|int,
     *   currency: string,
     *   accountId: string,
     *   merchantName: string,
     *   merchantCity: string,
     *   billNumber: string,
     *   expiresAt: int,
     *   deeplink: string|null
     * }
     */
    public function generateIndividualKhqr(
        float $amountUsd,
        string $billNumber,
        string $currency = 'USD',
        bool $withDeeplink = true
    ): array {
        $accountId = $this->accountId();
        if ($accountId === '') {
            throw new RuntimeException(
                'Bakong Account ID is not configured. Set BAKONG_ACCOUNT_ID in backend/.env.'
            );
        }

        $currency = strtoupper(trim($currency)) === 'KHR' ? 'KHR' : 'USD';
        $amount = $currency === 'KHR'
            ? (int) round($amountUsd * $this->usdToKhrRate())
            : round($amountUsd, 2);

        $currencyCode = $currency === 'KHR' ? '116' : '840';
        $amountStr = $currency === 'KHR'
            ? (string) $amount
            : $this->formatUsdAmount($amount);

        $merchantName = substr($this->merchantName(), 0, 25);
        $merchantCity = substr($this->merchantCity(), 0, 15);
        $storeLabel = substr(trim((string) config('services.bakong.store_label', $merchantName)), 0, 25);
        $terminalLabel = substr(trim((string) config('services.bakong.terminal_label', 'Mobile App')), 0, 25);
        $mobileNumber = substr(trim((string) config('services.bakong.mobile_number', '')), 0, 25);
        $safeBill = substr(trim($billNumber), 0, 25);

        $nowMs = (int) round(microtime(true) * 1000);
        $expMs = $nowMs + ($this->expiryMinutes() * 60 * 1000);

        $body = '';
        // 00: Payload Format Indicator
        $body .= $this->tlv('00', '01');
        // 01: Point of Initiation Method (12 = Dynamic QR)
        $body .= $this->tlv('01', '12');
        // 29: Merchant Account Information (Bakong Individual)
        $body .= $this->tlv('29', $this->tlv('00', substr($accountId, 0, 32)));
        // 52: Merchant Category Code
        $body .= $this->tlv('52', '5999');
        // 53: Transaction Currency (840 = USD, 116 = KHR)
        $body .= $this->tlv('53', $currencyCode);
        // 54: Transaction Amount
        if ($amount > 0) {
            $body .= $this->tlv('54', $amountStr);
        }
        // 58: Country Code
        $body .= $this->tlv('58', 'KH');
        // 59: Merchant Name
        $body .= $this->tlv('59', $merchantName);
        // 60: Merchant City
        $body .= $this->tlv('60', $merchantCity);

        // 62: Additional Data Field Template
        $additional = '';
        if ($safeBill !== '') {
            $additional .= $this->tlv('01', $safeBill);
        }
        if ($mobileNumber !== '') {
            $additional .= $this->tlv('02', $mobileNumber);
        }
        if ($storeLabel !== '') {
            $additional .= $this->tlv('03', $storeLabel);
        }
        if ($terminalLabel !== '') {
            $additional .= $this->tlv('07', $terminalLabel);
        }
        if ($additional !== '') {
            $body .= $this->tlv('62', $additional);
        }

        // 99: Timestamp Template (Creation & Expiration ms)
        $timestamp = $this->tlv('00', (string) $nowMs) . $this->tlv('01', (string) $expMs);
        $body .= $this->tlv('99', $timestamp);

        // 63: CRC16-CCITT Checksum
        $unsigned = $body . '6304';
        $qrString = $unsigned . $this->crc16($unsigned);
        $md5 = md5($qrString);

        $deeplink = $withDeeplink ? $this->generateDeeplink($qrString) : null;

        return [
            'qrString' => $qrString,
            'md5' => $md5,
            'amount' => $amount,
            'currency' => $currency,
            'accountId' => $accountId,
            'merchantName' => $merchantName,
            'merchantCity' => $merchantCity,
            'billNumber' => $safeBill,
            'expiresAt' => $expMs,
            'deeplink' => $deeplink,
        ];
    }

    /**
     * Checks payment settlement directly with the official NBC Bakong Open API.
     *
     * @return array{
     *   paid: bool,
     *   configured: bool,
     *   httpStatus: int|null,
     *   responseCode: int|null,
     *   errorCode: mixed,
     *   message: string,
     *   data: array<string, mixed>|null
     * }
     */
    public function checkTransactionByMd5(string $md5): array
    {
        $token = $this->token();
        if ($token === '') {
            return [
                'paid' => false,
                'configured' => false,
                'httpStatus' => null,
                'responseCode' => null,
                'errorCode' => 'MISSING_TOKEN',
                'message' => 'BAKONG_API_TOKEN is not configured in backend/.env.',
                'data' => null,
            ];
        }

        try {
            $response = Http::withToken($token)
                ->acceptJson()
                ->timeout(8)
                ->post($this->baseUrl() . '/v1/check_transaction_by_md5', [
                    'md5' => $md5,
                ]);

            $json = $response->json() ?? [];
            $responseCode = isset($json['responseCode']) ? (int) $json['responseCode'] : null;
            $errorCode = $json['errorCode'] ?? null;

            if ($response->status() === 401 || $response->status() === 403) {
                return [
                    'paid' => false,
                    'configured' => true,
                    'httpStatus' => $response->status(),
                    'responseCode' => $responseCode,
                    'errorCode' => $errorCode,
                    'message' => 'Bakong API token is invalid or expired. Please renew BAKONG_API_TOKEN in backend/.env.',
                    'data' => null,
                ];
            }

            if ($response->successful() && $responseCode === 0 && !empty($json['data']) && is_array($json['data'])) {
                return [
                    'paid' => true,
                    'configured' => true,
                    'httpStatus' => $response->status(),
                    'responseCode' => 0,
                    'errorCode' => null,
                    'message' => (string) ($json['responseMessage'] ?? 'Transaction confirmed on Bakong network.'),
                    'data' => $json['data'],
                ];
            }

            return [
                'paid' => false,
                'configured' => true,
                'httpStatus' => $response->status(),
                'responseCode' => $responseCode,
                'errorCode' => $errorCode,
                'message' => (string) ($json['responseMessage'] ?? 'Payment has not been received yet. Please scan the KHQR code to pay.'),
                'data' => null,
            ];
        } catch (\Throwable $e) {
            return [
                'paid' => false,
                'configured' => true,
                'httpStatus' => null,
                'responseCode' => null,
                'errorCode' => 'NETWORK_ERROR',
                'message' => 'Unable to reach official Bakong API right now. Please try verifying again in a moment.',
                'data' => null,
            ];
        }
    }

    /**
     * Generates an official Bakong short deeplink from a KHQR string so mobile
     * users can tap "Open in Bakong App". Returns null silently if unavailable.
     */
    public function generateDeeplink(string $qrString): ?string
    {
        $token = $this->token();
        if ($token === '') {
            return null;
        }

        $sourceInfo = array_filter([
            'appName' => (string) config('services.bakong.app_name', 'PhoneHub'),
            'appIconUrl' => trim((string) config('services.bakong.app_icon_url', '')),
            'appDeepLinkCallback' => trim((string) config('services.bakong.callback_url', '')),
        ], fn ($v) => $v !== '');

        try {
            $response = Http::withToken($token)
                ->acceptJson()
                ->timeout(5)
                ->post($this->baseUrl() . '/v1/generate_deeplink_by_qr', [
                    'qr' => $qrString,
                    'sourceInfo' => $sourceInfo,
                ]);

            if ($response->successful()) {
                $json = $response->json();
                if (($json['responseCode'] ?? 1) === 0 && !empty($json['data']['shortLink'])) {
                    return (string) $json['data']['shortLink'];
                }
            }
        } catch (\Throwable $e) {
            // Deeplink is optional; QR scanning still works without it
        }

        return null;
    }

    private function tlv(string $tag, string $value): string
    {
        return $tag . str_pad((string) strlen($value), 2, '0', STR_PAD_LEFT) . $value;
    }

    private function formatUsdAmount(float $amount): string
    {
        $formatted = number_format($amount, 2, '.', '');
        return rtrim(rtrim($formatted, '0'), '.');
    }

    /**
     * Standard EMVCo CRC16-CCITT (polynomial 0x1021, initial value 0xFFFF).
     */
    private function crc16(string $input): string
    {
        $crc = 0xFFFF;
        $len = strlen($input);
        for ($i = 0; $i < $len; $i++) {
            $crc ^= (ord($input[$i]) << 8);
            for ($j = 0; $j < 8; $j++) {
                if ($crc & 0x8000) {
                    $crc = (($crc << 1) ^ 0x1021) & 0xFFFF;
                } else {
                    $crc = ($crc << 1) & 0xFFFF;
                }
            }
        }
        return strtoupper(str_pad(dechex($crc), 4, '0', STR_PAD_LEFT));
    }
}
