<?php

namespace Tests\Feature;

use App\Mail\OtpCodeMail;
use App\Models\EmailOtp;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AuthOtpTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_with_email_otp_full_flow(): void
    {
        Mail::fake();

        // 1. Request registration OTP
        $sendRes = $this->postJson('/api/v1/auth/register/send-otp', [
            'name' => 'Sophea Sreng',
            'email' => 'Sophea@Example.com',
            'phone' => '+855 87 656 560',
            'password' => 'SecretPass123!',
            'password_confirmation' => 'SecretPass123!',
        ]);

        $sendRes->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'email' => 'sophea@example.com',
                ],
            ]);

        // User should NOT exist until OTP is verified
        $this->assertDatabaseMissing('users', ['email' => 'sophea@example.com']);

        // Capture sent OTP code from Mailable
        $capturedCode = null;
        Mail::assertSent(OtpCodeMail::class, function (OtpCodeMail $mail) use (&$capturedCode) {
            $capturedCode = $mail->code;
            return $mail->hasTo('sophea@example.com')
                && $mail->purpose === EmailOtp::PURPOSE_REGISTER
                && strlen($mail->code) === 6;
        });

        $this->assertNotNull($capturedCode);

        // 2. Wrong OTP should fail with 422
        $wrongRes = $this->postJson('/api/v1/auth/register/verify-otp', [
            'email' => 'sophea@example.com',
            'otp' => $capturedCode === '000000' ? '111111' : '000000',
        ]);
        $wrongRes->assertStatus(422);
        $this->assertDatabaseMissing('users', ['email' => 'sophea@example.com']);

        // 3. Valid OTP creates verified user and issues token
        $verifyRes = $this->postJson('/api/v1/auth/register/verify-otp', [
            'email' => 'sophea@example.com',
            'otp' => $capturedCode,
        ]);

        $verifyRes->assertStatus(201)
            ->assertJson(['success' => true])
            ->assertJsonStructure([
                'data' => [
                    'user' => ['id', 'name', 'email', 'email_verified_at'],
                    'token',
                ],
            ]);

        $user = User::where('email', 'sophea@example.com')->first();
        $this->assertNotNull($user);
        $this->assertNotNull($user->email_verified_at);
        $this->assertTrue(Hash::check('SecretPass123!', $user->password));
        $this->assertDatabaseMissing('email_otps', ['email' => 'sophea@example.com']);

        // 4. Newly registered user can log in immediately
        $loginRes = $this->postJson('/api/v1/auth/login', [
            'email' => 'SOPHEA@EXAMPLE.COM',
            'password' => 'SecretPass123!',
        ]);
        $loginRes->assertStatus(200)->assertJson(['success' => true]);
    }

    public function test_forgot_password_with_email_otp_full_flow(): void
    {
        Mail::fake();

        $user = User::factory()->create([
            'name' => 'Reset Tester',
            'email' => 'reset@example.com',
            'password' => Hash::make('OldPassword123!'),
            'role' => 'customer',
            'is_active' => true,
        ]);

        // 1. Send forgot password OTP
        $sendRes = $this->postJson('/api/v1/auth/forgot-password/send-otp', [
            'email' => 'reset@example.com',
        ]);
        $sendRes->assertStatus(200)->assertJson(['success' => true]);

        $capturedCode = null;
        Mail::assertSent(OtpCodeMail::class, function (OtpCodeMail $mail) use (&$capturedCode) {
            $capturedCode = $mail->code;
            return $mail->hasTo('reset@example.com')
                && $mail->purpose === EmailOtp::PURPOSE_PASSWORD_RESET;
        });

        $this->assertNotNull($capturedCode);

        // 2. Verify OTP step (does not consume code yet)
        $verifyRes = $this->postJson('/api/v1/auth/forgot-password/verify-otp', [
            'email' => 'reset@example.com',
            'otp' => $capturedCode,
        ]);
        $verifyRes->assertStatus(200)->assertJson(['success' => true]);

        // 3. Reset password with OTP
        $resetRes = $this->postJson('/api/v1/auth/forgot-password/reset', [
            'email' => 'reset@example.com',
            'otp' => $capturedCode,
            'password' => 'NewPassword456!',
            'password_confirmation' => 'NewPassword456!',
        ]);
        $resetRes->assertStatus(200)->assertJson(['success' => true]);

        // OTP should be consumed
        $this->assertDatabaseMissing('email_otps', ['email' => 'reset@example.com']);

        // 4. Old password fails, new password succeeds
        $this->postJson('/api/v1/auth/login', [
            'email' => 'reset@example.com',
            'password' => 'OldPassword123!',
        ])->assertStatus(422);

        $this->postJson('/api/v1/auth/login', [
            'email' => 'reset@example.com',
            'password' => 'NewPassword456!',
        ])->assertStatus(200)->assertJson(['success' => true]);
    }

    public function test_otp_resend_cooldown_enforced(): void
    {
        Mail::fake();

        $this->postJson('/api/v1/auth/register/send-otp', [
            'name' => 'Cooldown User',
            'email' => 'cooldown@example.com',
            'password' => 'Password123!',
            'password_confirmation' => 'Password123!',
        ])->assertStatus(200);

        // Immediate retry within 60s should fail with 422
        $this->postJson('/api/v1/auth/register/send-otp', [
            'name' => 'Cooldown User',
            'email' => 'cooldown@example.com',
            'password' => 'Password123!',
            'password_confirmation' => 'Password123!',
        ])->assertStatus(422);
    }
}
