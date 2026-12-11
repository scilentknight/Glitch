-- Attributes, dynamic variant options, variant images and a hierarchical category tree.
-- Non-destructive: existing color/size variant data is converted into attribute values,
-- legacy columns are retained, and codes are backfilled before unique indexes are added.

-- AlterTable
ALTER TABLE `Category` ADD COLUMN `banner` VARCHAR(191) NULL,
    ADD COLUMN `code` VARCHAR(32) NULL,
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `image` VARCHAR(191) NULL,
    ADD COLUMN `parentId` INTEGER NULL;

-- AlterTable
ALTER TABLE `OrderItem` ADD COLUMN `options` VARCHAR(255) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE `Product` ADD COLUMN `code` VARCHAR(32) NULL;

-- AlterTable
ALTER TABLE `Variant` ADD COLUMN `image` VARCHAR(191) NULL,
    ADD COLUMN `optionKey` VARCHAR(191) NOT NULL DEFAULT '',
    ADD COLUMN `title` VARCHAR(255) NOT NULL DEFAULT '',
    MODIFY `color` VARCHAR(191) NOT NULL DEFAULT '',
    MODIFY `size` VARCHAR(191) NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE `Attribute` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Attribute_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttributeValue` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `attributeId` INTEGER NOT NULL,
    `value` VARCHAR(100) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AttributeValue_attributeId_position_idx`(`attributeId`, `position`),
    UNIQUE INDEX `AttributeValue_attributeId_value_key`(`attributeId`, `value`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VariantOption` (
    `variantId` INTEGER NOT NULL,
    `attributeId` INTEGER NOT NULL,
    `valueId` INTEGER NOT NULL,

    INDEX `VariantOption_valueId_idx`(`valueId`),
    INDEX `VariantOption_attributeId_idx`(`attributeId`),
    PRIMARY KEY (`variantId`, `attributeId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `VariantImage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `variantId` INTEGER NOT NULL,
    `url` VARCHAR(191) NOT NULL,
    `alt` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `VariantImage_variantId_position_idx`(`variantId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Backfill: each product's option labels become attributes (first label ordered first).
INSERT IGNORE INTO `Attribute` (`name`, `position`, `createdAt`, `updatedAt`)
SELECT DISTINCT LEFT(p.`option1Name`, 100), 0, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Product` p JOIN `Variant` v ON v.`productId` = p.`id` WHERE v.`color` <> '';
INSERT IGNORE INTO `Attribute` (`name`, `position`, `createdAt`, `updatedAt`)
SELECT DISTINCT LEFT(p.`option2Name`, 100), 1, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Product` p JOIN `Variant` v ON v.`productId` = p.`id` WHERE v.`size` <> '';

-- Backfill: distinct variant labels become values, ordered by first appearance.
INSERT IGNORE INTO `AttributeValue` (`attributeId`, `value`, `position`, `createdAt`, `updatedAt`)
SELECT a.`id`, LEFT(v.`color`, 100), MIN(v.`id`), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Variant` v JOIN `Product` p ON p.`id` = v.`productId`
JOIN `Attribute` a ON a.`name` = LEFT(p.`option1Name`, 100)
WHERE v.`color` <> '' GROUP BY a.`id`, LEFT(v.`color`, 100);
INSERT IGNORE INTO `AttributeValue` (`attributeId`, `value`, `position`, `createdAt`, `updatedAt`)
SELECT a.`id`, LEFT(v.`size`, 100), MIN(v.`id`), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Variant` v JOIN `Product` p ON p.`id` = v.`productId`
JOIN `Attribute` a ON a.`name` = LEFT(p.`option2Name`, 100)
WHERE v.`size` <> '' GROUP BY a.`id`, LEFT(v.`size`, 100);

-- Backfill: link every existing variant to its values.
INSERT IGNORE INTO `VariantOption` (`variantId`, `attributeId`, `valueId`)
SELECT v.`id`, a.`id`, av.`id` FROM `Variant` v JOIN `Product` p ON p.`id` = v.`productId`
JOIN `Attribute` a ON a.`name` = LEFT(p.`option1Name`, 100)
JOIN `AttributeValue` av ON av.`attributeId` = a.`id` AND av.`value` = LEFT(v.`color`, 100)
WHERE v.`color` <> '';
INSERT IGNORE INTO `VariantOption` (`variantId`, `attributeId`, `valueId`)
SELECT v.`id`, a.`id`, av.`id` FROM `Variant` v JOIN `Product` p ON p.`id` = v.`productId`
JOIN `Attribute` a ON a.`name` = LEFT(p.`option2Name`, 100)
JOIN `AttributeValue` av ON av.`attributeId` = a.`id` AND av.`value` = LEFT(v.`size`, 100)
WHERE v.`size` <> '';

-- Backfill: combination key (value IDs ordered by attribute ID) and display title.
UPDATE `Variant` v JOIN (
  SELECT vo.`variantId`, GROUP_CONCAT(vo.`valueId` ORDER BY vo.`attributeId` SEPARATOR '-') AS k
  FROM `VariantOption` vo GROUP BY vo.`variantId`
) x ON x.`variantId` = v.`id` SET v.`optionKey` = x.k;
UPDATE `Variant` v JOIN (
  SELECT vo.`variantId`, GROUP_CONCAT(av.`value` ORDER BY a.`position`, a.`id` SEPARATOR ' / ') AS t
  FROM `VariantOption` vo JOIN `AttributeValue` av ON av.`id` = vo.`valueId`
  JOIN `Attribute` a ON a.`id` = vo.`attributeId` GROUP BY vo.`variantId`
) x ON x.`variantId` = v.`id` SET v.`title` = LEFT(x.t, 255);
UPDATE `Variant` SET `optionKey` = CONCAT('legacy-', `id`) WHERE `optionKey` = '';

-- Backfill: purchase-time option labels and merchant codes.
UPDATE `OrderItem` SET `options` = LEFT(CONCAT_WS(' / ', NULLIF(`color`, ''), NULLIF(`size`, '')), 255) WHERE `options` = '';
UPDATE `Category` SET `code` = CONCAT('CAT-', LPAD(`id`, 5, '0')) WHERE `code` IS NULL;
UPDATE `Product` SET `code` = CONCAT('GLT-', LPAD(`id`, 5, '0')) WHERE `code` IS NULL;

-- Replace the fixed color/size uniqueness with combination uniqueness.
ALTER TABLE `Variant` DROP FOREIGN KEY `Variant_productId_fkey`;
DROP INDEX `Variant_productId_color_size_key` ON `Variant`;
ALTER TABLE `Variant` ALTER COLUMN `optionKey` DROP DEFAULT;
CREATE UNIQUE INDEX `Variant_productId_optionKey_key` ON `Variant`(`productId`, `optionKey`);
ALTER TABLE `Variant` ADD CONSTRAINT `Variant_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX `Category_code_key` ON `Category`(`code`);
CREATE INDEX `Category_parentId_position_idx` ON `Category`(`parentId`, `position`);
CREATE UNIQUE INDEX `Product_code_key` ON `Product`(`code`);

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `AttributeValue` ADD CONSTRAINT `AttributeValue_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `VariantOption` ADD CONSTRAINT `VariantOption_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `Variant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `VariantOption` ADD CONSTRAINT `VariantOption_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `Attribute`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `VariantOption` ADD CONSTRAINT `VariantOption_valueId_fkey` FOREIGN KEY (`valueId`) REFERENCES `AttributeValue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `VariantImage` ADD CONSTRAINT `VariantImage_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `Variant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
