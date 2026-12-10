<?php

namespace App\Services;

use App\Mail\OtpCodeMail;
use App\Models\EmailOtp;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class EmailOtpService
{
    public const EXPIRY_MINUTES = 10;
    public const RESEND_COOLDOWN_SECONDS = 60;
    public const MAX_ATTEMPTS = 5;

    /**
     * Generate, persist (hashed), and email a 6-digit OTP code.
     *
     * @return array{email: string, expires_in: int, resend_after: int}
     */
    public function sendOtp(
        string $email,
        string $purpose,
        ?array $payload = null,
        ?string $recipientName = null
    ): array {
        $normalizedEmail = $this->normalizeEmail($email);

        $existing = EmailOtp::where('email', $normalizedEmail)
            ->where('purpose', $purpose)
            ->first();

        if ($existing && $existing->sent_at) {
            $elapsed = $existing->sent_at->diffInSeconds(now(), false);
            if ($elapsed >= 0 && $elapsed < self::RESEND_COOLDOWN_SECONDS) {
                $remaining = self::RESEND_COOLDOWN_SECONDS - (int) $elapsed;
                throw ValidationException::withMessages([
                    'email' => ["Please wait {$remaining} seconds before requesting another verification code."],
                ]);
            }
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        $record = EmailOtp::updateOrCreate(
            [
                'email' => $normalizedEmail,
                'purpose' => $purpose,
            ],
            [
                'code_hash' => Hash::make($code),
                'payload' => $payload,
                'attempts' => 0,
                'expires_at' => now()->addMinutes(self::EXPIRY_MINUTES),
                'sent_at' => now(),
            ]
        );

        try {
            Mail::to($normalizedEmail)->send(
                new OtpCodeMail(
                    code: $code,
                    purpose: $purpose,
                    expiryMinutes: self::EXPIRY_MINUTES,
                    recipientName: $recipientName,
                )
            );
        } catch (\Throwable $e) {
            // Remove record so user is not locked in cooldown if SMTP fails
            $record->delete();

            Log::error('Failed to send OTP email', [
                'email' => $normalizedEmail,
                'purpose' => $purpose,
                'mailer' => config('mail.default'),
                'error' => $e->getMessage(),
            ]);

            throw new RuntimeException(
                'Unable to send verification email right now. Please try again in a moment or contact support.'
            );
        }

        return [
            'email' => $normalizedEmail,
            'expires_in' => self::EXPIRY_MINUTES * 60,
            'resend_after' => self::RESEND_COOLDOWN_SECONDS,
        ];
    }

    /**
     * Verify a 6-digit OTP code. Optionally consumes (deletes) the record on success.
     */
    public function verifyOtp(
        string $email,
        string $purpose,
        string $code,
        bool $consume = true
    ): EmailOtp {
        $normalizedEmail = $this->normalizeEmail($email);
        $cleanCode = preg_replace('/\D/', '', trim($code)) ?? '';

        $record = EmailOtp::where('email', $normalizedEmail)
            ->where('purpose', $purpose)
            ->first();

        if (!$record) {
            throw ValidationException::withMessages([
                'otp' => ['No active verification code found for this email. Please request a new code.'],
            ]);
        }

        if ($record->expires_at->isPast()) {
            $record->delete();
            throw ValidationException::withMessages([
                'otp' => ['This verification code has expired. Please request a new code.'],
            ]);
        }

        if ($record->attempts >= self::MAX_ATTEMPTS) {
            $record->delete();
            throw ValidationException::withMessages([
                'otp' => ['Too many invalid attempts. Please request a new verification code.'],
            ]);
        }

        if (!Hash::check($cleanCode, $record->code_hash)) {
            $record->increment('attempts');
            $remaining = max(0, self::MAX_ATTEMPTS - $record->attempts);

            if ($remaining === 0) {
                $record->delete();
                throw ValidationException::withMessages([
                    'otp' => ['Too many invalid attempts. Please request a new verification code.'],
                ]);
            }

            throw ValidationException::withMessages([
                'otp' => ["Invalid verification code. {$remaining} attempt(s) remaining."],
            ]);
        }

        if ($consume) {
            $record->delete();
        }

        return $record;
    }

    public function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }
}
