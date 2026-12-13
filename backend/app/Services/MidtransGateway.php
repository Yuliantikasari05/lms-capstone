<?php

namespace App\Services;

use App\Exceptions\PaymentException;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Klien Midtrans Snap minimal (tanpa SDK): membuat transaksi Snap, membaca status, dan memeriksa
 * tanda tangan notifikasi. Kunci hanya dibaca dari config (env), tidak pernah dikirim ke browser
 * selain client key yang memang publik.
 */
class MidtransGateway
{
    public function isConfigured(): bool
    {
        return filled($this->serverKey()) && filled($this->clientKey());
    }

    public function clientKey(): ?string
    {
        return config('lms.midtrans.client_key') ?: null;
    }

    public function isProduction(): bool
    {
        return (bool) config('lms.midtrans.is_production', false);
    }

    /** URL skrip snap.js yang sesuai lingkungan. */
    public function snapScriptUrl(): string
    {
        return $this->isProduction()
            ? 'https://app.midtrans.com/snap/snap.js'
            : 'https://app.sandbox.midtrans.com/snap/snap.js';
    }

    /**
     * Membuat transaksi Snap dan mengembalikan token + URL redirect.
     *
     * @param  array<int, array<string,mixed>>  $itemDetails
     * @return array{token:string,redirect_url:string|null}
     *
     * @throws PaymentException
     */
    public function createSnapTransaction(Payment $payment, array $itemDetails, User $buyer): array
    {
        try {
            $response = $this->request()->post($this->baseUrl().'/snap/v1/transactions', [
                'transaction_details' => [
                    'order_id' => $payment->order_id,
                    'gross_amount' => (int) $payment->amount,
                ],
                'item_details' => $itemDetails,
                'customer_details' => [
                    'first_name' => Str::limit((string) $buyer->name, 40, ''),
                    'email' => $buyer->email,
                ],
            ]);
        } catch (\Throwable $e) {
            Log::warning('Midtrans Snap tidak dapat dihubungi.', ['order_id' => $payment->order_id, 'error' => $e->getMessage()]);

            throw new PaymentException('Layanan pembayaran Midtrans tidak dapat dihubungi. Periksa koneksi internet server.');
        }

        if (! $response->successful()) {
            $message = (string) ($response->json('error_messages.0') ?? $response->json('status_message') ?? 'Midtrans menolak permintaan pembayaran.');
            Log::warning('Midtrans Snap gagal dibuat.', ['order_id' => $payment->order_id, 'status' => $response->status(), 'message' => $message]);

            throw new PaymentException($message);
        }

        $token = (string) $response->json('token');
        if ($token === '') {
            throw new PaymentException('Midtrans tidak mengembalikan token pembayaran.');
        }

        return ['token' => $token, 'redirect_url' => $response->json('redirect_url')];
    }

    /**
     * Status transaksi langsung dari Midtrans (dipakai saat webhook tidak dapat menjangkau server lokal).
     *
     * @return array<string,mixed>|null
     */
    public function fetchStatus(string $orderId): ?array
    {
        if (! $this->isConfigured()) {
            return null;
        }

        try {
            $response = $this->request()->get($this->baseUrl().'/v2/'.rawurlencode($orderId).'/status');
        } catch (\Throwable $e) {
            Log::warning('Midtrans status tidak dapat dibaca.', ['order_id' => $orderId, 'error' => $e->getMessage()]);

            return null;
        }

        if (! $response->successful()) {
            return null;
        }

        $payload = $response->json();

        return is_array($payload) ? $payload : null;
    }

    /**
     * Notifikasi sah bila signature_key = SHA512(order_id + status_code + gross_amount + server_key).
     *
     * @param  array<string,mixed>  $payload
     */
    public function verifySignature(array $payload): bool
    {
        // Signature Secret Key (baru) diprioritaskan; server key lama dipakai sebagai cadangan.
        $serverKey = config('lms.midtrans.signature_key') ?: $this->serverKey();
        $orderId = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $signature = (string) ($payload['signature_key'] ?? '');

        if ($serverKey === null || $orderId === '' || $statusCode === '' || $grossAmount === '' || $signature === '') {
            return false;
        }

        return hash_equals(hash('sha512', $orderId.$statusCode.$grossAmount.$serverKey), $signature);
    }

    private function request(): \Illuminate\Http\Client\PendingRequest
    {
        $request = Http::withBasicAuth((string) $this->serverKey(), '')
            ->acceptJson()
            ->asJson()
            ->timeout(20);

        $bundle = $this->caBundle();

        return $bundle === null ? $request : $request->withOptions(['verify' => $bundle]);
    }

    /** Berkas CA opsional (mis. MIDTRANS_CA_BUNDLE) bila PHP belum punya curl.cainfo. */
    private function caBundle(): ?string
    {
        $path = (string) config('lms.midtrans.ca_bundle');
        if ($path === '') {
            return null;
        }

        if (! str_starts_with($path, '/') && ! preg_match('/^[A-Za-z]:[\\\\\/]/', $path)) {
            $path = base_path($path);
        }

        return is_file($path) ? $path : null;
    }

    private function baseUrl(): string
    {
        return $this->isProduction() ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
    }

    private function serverKey(): ?string
    {
        return config('lms.midtrans.server_key') ?: null;
    }
}
