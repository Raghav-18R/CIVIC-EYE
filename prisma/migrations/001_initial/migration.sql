-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `session` INTEGER NOT NULL DEFAULT 0,
    `passwordHash` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `role` ENUM('CITIZEN', 'REVIEWER', 'ADMIN') NOT NULL DEFAULT 'CITIZEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CivicReport` (
    `id` VARCHAR(191) NOT NULL,
    `reporterId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `category` ENUM('POTHOLE', 'WASTE', 'STREETLIGHT', 'DRAIN', 'FOOTPATH', 'OTHER') NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `status` ENUM('SUBMITTED', 'UNDER_REVIEW', 'DUPLICATE_LINKED', 'IN_PROGRESS', 'AWAITING_VERIFICATION', 'RESOLVED_VERIFIED', 'RESOLUTION_DISPUTED', 'INCONCLUSIVE') NOT NULL DEFAULT 'SUBMITTED',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `CivicReport_latitude_longitude_idx`(`latitude`, `longitude`),
    INDEX `CivicReport_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CivicIncident` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `category` ENUM('POTHOLE', 'WASTE', 'STREETLIGHT', 'DRAIN', 'FOOTPATH', 'OTHER') NOT NULL,
    `status` ENUM('SUBMITTED', 'UNDER_REVIEW', 'DUPLICATE_LINKED', 'IN_PROGRESS', 'AWAITING_VERIFICATION', 'RESOLVED_VERIFIED', 'RESOLUTION_DISPUTED', 'INCONCLUSIVE') NOT NULL DEFAULT 'SUBMITTED',
    `priority` INTEGER NOT NULL DEFAULT 2,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `summary` TEXT NOT NULL,
    `archived` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CivicIncident_status_category_idx`(`status`, `category`),
    INDEX `CivicIncident_latitude_longitude_idx`(`latitude`, `longitude`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `EvidenceAsset` (
    `id` VARCHAR(191) NOT NULL,
    `reportId` VARCHAR(191) NULL,
    `owner` VARCHAR(191) NOT NULL,
    `path` VARCHAR(191) NOT NULL,
    `verificationId` VARCHAR(191) NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `kind` ENUM('ORIGINAL', 'FOLLOW_UP', 'REPAIR', 'VIDEO', 'VOICE') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `metadata` JSON NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IncidentReportLink` (
    `id` VARCHAR(191) NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `reportId` VARCHAR(191) NOT NULL,
    `score` DOUBLE NULL,
    `rejected` BOOLEAN NOT NULL DEFAULT false,
    `confirmed` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `IncidentReportLink_incidentId_reportId_key`(`incidentId`, `reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AIAnalysis` (
    `id` VARCHAR(191) NOT NULL,
    `reportId` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL,
    `modelVersion` VARCHAR(191) NOT NULL,
    `promptVersion` VARCHAR(191) NOT NULL,
    `result` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ResolutionVerification` (
    `id` VARCHAR(191) NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `originals` JSON NOT NULL,
    `promptVersion` VARCHAR(191) NOT NULL,
    `outcome` ENUM('RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INCONCLUSIVE') NOT NULL,
    `confidenceLabel` VARCHAR(191) NOT NULL,
    `rationale` TEXT NOT NULL,
    `limitations` TEXT NOT NULL,
    `reviewState` ENUM('PENDING', 'REVIEWED', 'OVERRIDDEN') NOT NULL DEFAULT 'PENDING',
    `modelVersion` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `IncidentStatusHistory` (
    `id` VARCHAR(191) NOT NULL,
    `incidentId` VARCHAR(191) NOT NULL,
    `status` ENUM('SUBMITTED', 'UNDER_REVIEW', 'DUPLICATE_LINKED', 'IN_PROGRESS', 'AWAITING_VERIFICATION', 'RESOLVED_VERIFIED', 'RESOLUTION_DISPUTED', 'INCONCLUSIVE') NOT NULL,
    `note` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReviewerDecision` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `verificationId` VARCHAR(191) NOT NULL,
    `outcome` ENUM('RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INCONCLUSIVE') NOT NULL,
    `rationale` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ReviewerDecision_verificationId_key`(`verificationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CivicReport` ADD CONSTRAINT `CivicReport_reporterId_fkey` FOREIGN KEY (`reporterId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EvidenceAsset` ADD CONSTRAINT `EvidenceAsset_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `CivicReport`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `EvidenceAsset` ADD CONSTRAINT `EvidenceAsset_verificationId_fkey` FOREIGN KEY (`verificationId`) REFERENCES `ResolutionVerification`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncidentReportLink` ADD CONSTRAINT `IncidentReportLink_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `CivicIncident`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncidentReportLink` ADD CONSTRAINT `IncidentReportLink_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `CivicReport`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AIAnalysis` ADD CONSTRAINT `AIAnalysis_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `CivicReport`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResolutionVerification` ADD CONSTRAINT `ResolutionVerification_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `CivicIncident`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `IncidentStatusHistory` ADD CONSTRAINT `IncidentStatusHistory_incidentId_fkey` FOREIGN KEY (`incidentId`) REFERENCES `CivicIncident`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReviewerDecision` ADD CONSTRAINT `ReviewerDecision_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReviewerDecision` ADD CONSTRAINT `ReviewerDecision_verificationId_fkey` FOREIGN KEY (`verificationId`) REFERENCES `ResolutionVerification`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

