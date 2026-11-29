package com.printease.backend.config;

import com.printease.backend.entity.PrintJob;
import com.printease.backend.entity.enums.JobPriority;
import com.printease.backend.entity.enums.PaymentPreference;
import com.printease.backend.entity.enums.PaymentStatus;
import com.printease.backend.repository.PrintJobRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Executes database column setup, index creation, and backfills legacy orders
 * that previously encoded Quick Print or payment metadata in specialInstructions.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class QuickPrintMigrationRunner implements ApplicationRunner {

    private final JdbcTemplate jdbcTemplate;
    private final PrintJobRepository printJobRepository;

    private static final Pattern QUICK_PRINT_PATTERN = Pattern.compile("\\[QUICK_PRINT(?::(\\d+(?:\\.\\d+)?))?\\]");

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        log.info("Running QuickPrintMigrationRunner: ensuring database schema and backfilling legacy orders...");
        try {
            // 1. Ensure columns exist
            jdbcTemplate.execute("ALTER TABLE shop_requirements ADD COLUMN IF NOT EXISTS quick_print_fee NUMERIC(10,2) DEFAULT 20.00;");
            jdbcTemplate.execute("ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'STANDARD';");
            jdbcTemplate.execute("ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS priority_fee NUMERIC(10,2) DEFAULT 0.00;");
            jdbcTemplate.execute("ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS payment_preference VARCHAR(20) DEFAULT 'PAY_AT_SHOP';");
            jdbcTemplate.execute("ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'UNPAID';");

            // 2. Ensure indexes exist
            jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_print_jobs_shop_priority ON print_jobs (shop_id, priority);");
            jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_print_jobs_shop_payment_status ON print_jobs (shop_id, payment_status);");

            // 3. Backfill legacy PrintJob entities with metadata in specialInstructions
            List<PrintJob> jobs = printJobRepository.findAll();
            int updatedCount = 0;

            for (PrintJob job : jobs) {
                String instructions = job.getSpecialInstructions();
                if (instructions == null || instructions.isBlank()) {
                    continue;
                }

                boolean changed = false;

                // Priority & Surcharge check
                Matcher qpMatcher = QUICK_PRINT_PATTERN.matcher(instructions);
                if (qpMatcher.find() || instructions.contains("[PRIORITY: QUICK_PRINT]")) {
                    BigDecimal fee = new BigDecimal("20.00");
                    if (qpMatcher.group(1) != null) {
                        try {
                            fee = new BigDecimal(qpMatcher.group(1));
                        } catch (Exception ignored) {}
                    }
                    if (job.getPriority() != JobPriority.QUICK_PRINT) {
                        job.setPriority(JobPriority.QUICK_PRINT);
                        job.setPriorityFee(fee);
                        changed = true;
                    }
                }

                // Payment Preference check
                if (instructions.contains("[PAY_ONLINE]")) {
                    if (job.getPaymentPreference() != PaymentPreference.PAY_ONLINE) {
                        job.setPaymentPreference(PaymentPreference.PAY_ONLINE);
                        changed = true;
                    }
                    // DEV-ONLY simulation: Pay Online -> PAID
                    if (job.getPaymentStatus() != PaymentStatus.PAID) {
                        job.setPaymentStatus(PaymentStatus.PAID);
                        changed = true;
                    }
                } else if (instructions.contains("[PAY_AT_SHOP]")) {
                    if (job.getPaymentPreference() != PaymentPreference.PAY_AT_SHOP) {
                        job.setPaymentPreference(PaymentPreference.PAY_AT_SHOP);
                        changed = true;
                    }
                }

                // Explicit Payment Status tags
                if (instructions.contains("[PAY_STATUS:PAID]")) {
                    if (job.getPaymentStatus() != PaymentStatus.PAID) {
                        job.setPaymentStatus(PaymentStatus.PAID);
                        changed = true;
                    }
                } else if (instructions.contains("[PAY_STATUS:UNPAID]") && !instructions.contains("[PAY_ONLINE]")) {
                    if (job.getPaymentStatus() != PaymentStatus.UNPAID) {
                        job.setPaymentStatus(PaymentStatus.UNPAID);
                        changed = true;
                    }
                }

                // Clean legacy instructions if needed
                String cleanedInstructions = cleanLegacyInstructions(instructions);
                if (!cleanedInstructions.equals(instructions)) {
                    job.setSpecialInstructions(cleanedInstructions.isEmpty() ? null : cleanedInstructions);
                    changed = true;
                }

                if (changed) {
                    printJobRepository.save(job);
                    updatedCount++;
                }
            }

            log.info("QuickPrintMigrationRunner completed successfully. Migrated {} legacy jobs.", updatedCount);
        } catch (Exception e) {
            log.error("QuickPrintMigrationRunner encountered an error during migration: {}", e.getMessage(), e);
        }
    }

    private String cleanLegacyInstructions(String text) {
        if (text == null) return "";
        return text
                .replaceAll("\\[QUICK_PRINT(?::\\d+(?:\\.\\d+)?)?\\]", "")
                .replaceAll("\\[PRIORITY:\\s*QUICK_PRINT\\]", "")
                .replaceAll("\\[PAY_ONLINE\\]", "")
                .replaceAll("\\[PAY_AT_SHOP\\]", "")
                .replaceAll("\\[PAY_STATUS:\\s*[^]]+\\]", "")
                .replaceAll("\\[PAYMENT_PREF:\\s*[^]]+\\]", "")
                .trim();
    }
}
