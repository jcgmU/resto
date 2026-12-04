-- CreateTable
CREATE TABLE IF NOT EXISTS "cart_reservation_fences" (
    "operation_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_reservation_fences_pkey" PRIMARY KEY ("operation_id")
);
