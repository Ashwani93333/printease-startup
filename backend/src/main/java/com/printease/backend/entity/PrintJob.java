package com.printease.backend.entity;

import com.printease.backend.entity.enums.JobPriority;
import com.printease.backend.entity.enums.JobStatus;
import com.printease.backend.entity.enums.PaymentPreference;
import com.printease.backend.entity.enums.PaymentStatus;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

//entity for the file upload by customer to shop via qr scan

@Entity
@Table(name = "print_jobs", indexes = {
        @Index(name = "idx_print_jobs_shop_id", columnList = "shop_id"),
        @Index(name = "idx_print_jobs_access_token", columnList = "access_token"),
        @Index(name = "idx_print_jobs_shop_priority", columnList = "shop_id, priority"),
        @Index(name = "idx_print_jobs_shop_payment_status", columnList = "shop_id, payment_status")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PrintJob {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "access_token", nullable = false, length = 20)
    private String accessToken;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "shop_id")
    private Shop shop;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    @Builder.Default
    private JobStatus status = JobStatus.PENDING;

    //client side cal.
    @Column(name = "total_pages")
    private Integer totalPages;

    @Column(name = "estimated_cost", precision = 10, scale = 2)
    private BigDecimal estimatedCost;

    @Enumerated(EnumType.STRING)
    @Column(name = "priority", nullable = false, length = 20)
    @Builder.Default
    private JobPriority priority = JobPriority.STANDARD;

    @Column(name = "priority_fee", precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal priorityFee = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_preference", nullable = false, length = 20)
    @Builder.Default
    private PaymentPreference paymentPreference = PaymentPreference.PAY_AT_SHOP;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 20)
    @Builder.Default
    private PaymentStatus paymentStatus = PaymentStatus.UNPAID;

    @Column(name = "special_instructions", columnDefinition = "TEXT")
    private String specialInstructions;



    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private Instant updatedAt;

    @OneToMany(mappedBy = "job", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @Builder.Default
    private List<PrintFile> files = new ArrayList<>();
}
