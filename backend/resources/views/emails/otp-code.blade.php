<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{ $isReset ? 'Reset Your Password' : 'Verify Your Email' }} — PhoneHub</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F4F5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border-radius:16px;border:1px solid #E4E4E7;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.04);">
          <!-- Header -->
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #F4F4F5;text-align:center;">
              <div style="display:inline-block;font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#09090B;">
                Phone<span style="color:#DC2626;">Hub</span>
              </div>
              <div style="margin-top:4px;font-size:12px;color:#71717A;font-weight:500;">
                Official Smartphone Store
              </div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#09090B;letter-spacing:-0.3px;">
                {{ $isReset ? 'Reset your password' : 'Verify your email address' }}
              </h1>
              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#52525B;">
                Hi{{ $recipientName ? ' ' . $recipientName : '' }},<br />
                @if ($isReset)
                  Use the 6-digit verification code below to reset your PhoneHub account password.
                @else
                  Thank you for joining PhoneHub! Enter the 6-digit verification code below to complete your registration.
                @endif
              </p>

              <!-- OTP Box -->
              <div style="margin:24px 0;padding:22px 16px;background-color:#F7F8FA;border:1px solid #E4E4E7;border-radius:12px;text-align:center;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.4px;color:#71717A;margin-bottom:8px;">
                  Verification Code
                </div>
                <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#09090B;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;padding-left:10px;">
                  {{ $code }}
                </div>
              </div>

              <p style="margin:0 0 8px 0;font-size:13px;line-height:1.5;color:#52525B;">
                This code will expire in <strong>{{ $expiryMinutes }} minutes</strong>. For your security, never share this code with anyone.
              </p>
              <p style="margin:0;font-size:12px;line-height:1.5;color:#A1A1AA;">
                If you did not request this code, you can safely ignore this email.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 32px;background-color:#FAFAFA;border-top:1px solid #F4F4F5;text-align:center;font-size:11px;color:#A1A1AA;">
              &copy; {{ date('Y') }} PhoneHub. All rights reserved.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
