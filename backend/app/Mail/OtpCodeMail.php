<?php

namespace App\Mail;

use App\Models\EmailOtp;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class OtpCodeMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $code,
        public string $purpose,
        public int $expiryMinutes = 10,
        public ?string $recipientName = null,
    ) {}

    public function envelope(): Envelope
    {
        $subject = $this->purpose === EmailOtp::PURPOSE_PASSWORD_RESET
            ? 'PhoneHub — Your Password Reset Code'
            : 'PhoneHub — Verify Your Email Address';

        return new Envelope(
            subject: $subject,
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.otp-code',
            with: [
                'code' => $this->code,
                'purpose' => $this->purpose,
                'expiryMinutes' => $this->expiryMinutes,
                'recipientName' => $this->recipientName,
                'isReset' => $this->purpose === EmailOtp::PURPOSE_PASSWORD_RESET,
            ],
        );
    }
}
