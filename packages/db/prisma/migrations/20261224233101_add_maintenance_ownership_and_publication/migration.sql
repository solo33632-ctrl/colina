-- AlterTable
ALTER TABLE "MaintenanceCategory" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "isPublished" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "MaintenanceShowcase" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "isPublished" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "MaintenanceCategory_createdById_idx" ON "MaintenanceCategory"("createdById");

-- CreateIndex
CREATE INDEX "MaintenanceCategory_isPublished_idx" ON "MaintenanceCategory"("isPublished");

-- CreateIndex
CREATE INDEX "MaintenanceShowcase_createdById_idx" ON "MaintenanceShowcase"("createdById");

-- CreateIndex
CREATE INDEX "MaintenanceShowcase_isPublished_idx" ON "MaintenanceShowcase"("isPublished");

-- AddForeignKey
ALTER TABLE "MaintenanceCategory" ADD CONSTRAINT "MaintenanceCategory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceShowcase" ADD CONSTRAINT "MaintenanceShowcase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
