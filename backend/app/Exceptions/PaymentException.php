<?php

namespace App\Exceptions;

use RuntimeException;

/** Kegagalan komunikasi dengan Midtrans atau data pembayaran yang tidak konsisten. */
class PaymentException extends RuntimeException
{
}
