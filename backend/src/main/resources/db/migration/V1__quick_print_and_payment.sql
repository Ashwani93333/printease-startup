-- PrintEase: Quick Print and Payment Migration
-- Adds native columns and indexes with backward compatibility defaults

ALTER TABLE shop_requirements 
    ADD COLUMN IF NOT EXISTS quick_print_fee NUMERIC(10,2) DEFAULT 20.00;

ALTER TABLE print_jobs 
    ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'STANDARD';

ALTER TABLE print_jobs 
    ADD COLUMN IF NOT EXISTS priority_fee NUMERIC(10,2) DEFAULT 0.00;

ALTER TABLE print_jobs 
    ADD COLUMN IF NOT EXISTS payment_preference VARCHAR(20) DEFAULT 'PAY_AT_SHOP';

ALTER TABLE print_jobs 
    ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'UNPAID';

UPDATE shop_requirements SET quick_print_fee = 20.00 WHERE quick_print_fee IS NULL;
UPDATE print_jobs SET priority_fee = 0.00 WHERE priority_fee IS NULL;
UPDATE print_jobs SET priority = 'STANDARD' WHERE priority IS NULL;
UPDATE print_jobs SET payment_preference = 'PAY_AT_SHOP' WHERE payment_preference IS NULL;
UPDATE print_jobs SET payment_status = 'UNPAID' WHERE payment_status IS NULL;

-- Create performance indexes for dashboard queries and queue filtering
CREATE INDEX IF NOT EXISTS idx_print_jobs_shop_priority 
    ON print_jobs (shop_id, priority);

CREATE INDEX IF NOT EXISTS idx_print_jobs_shop_payment_status 
    ON print_jobs (shop_id, payment_status);

-- Backfill legacy records where metadata was embedded in special_instructions
UPDATE print_jobs
SET priority = 'QUICK_PRINT',
    priority_fee = 20.00
WHERE special_instructions LIKE '%[QUICK_PRINT%'
  AND (priority IS NULL OR priority = 'STANDARD');

UPDATE print_jobs
SET payment_preference = 'PAY_ONLINE',
    payment_status = 'PAID'
WHERE special_instructions LIKE '%[PAY_ONLINE]%'
  AND (payment_preference IS NULL OR payment_preference = 'PAY_AT_SHOP');

UPDATE print_jobs
SET payment_status = 'PAID'
WHERE special_instructions LIKE '%[PAY_STATUS:PAID]%';

UPDATE print_jobs
SET payment_status = 'UNPAID'
WHERE special_instructions LIKE '%[PAY_STATUS:UNPAID]%'
  AND special_instructions NOT LIKE '%[PAY_ONLINE]%';
