-- Homepage product sections: many-to-many between Product and values of the "Product Section" attribute.
-- CreateTable
CREATE TABLE `ProductSection` (
    `productId` INTEGER NOT NULL,
    `valueId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductSection_valueId_createdAt_idx`(`valueId`, `createdAt`),
    PRIMARY KEY (`productId`, `valueId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProductSection` ADD CONSTRAINT `ProductSection_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProductSection` ADD CONSTRAINT `ProductSection_valueId_fkey` FOREIGN KEY (`valueId`) REFERENCES `AttributeValue`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

