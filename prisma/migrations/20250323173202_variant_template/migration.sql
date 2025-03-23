-- CreateTable
CREATE TABLE "PlanVariantTemplate" (
    "id" TEXT NOT NULL,
    "templateName" TEXT NOT NULL,
    "description" TEXT,
    "dataVariants" INTEGER[],
    "validityVariants" INTEGER[],
    "policyType" TEXT NOT NULL,
    "priceStrategy" TEXT NOT NULL,
    "basePricePerGb" DOUBLE PRECISION,
    "gbMultipliers" JSONB,
    "validityModifiers" JSONB,
    "fixedPrices" JSONB,
    "discountGroup" TEXT,
    "inShowCase" BOOLEAN NOT NULL DEFAULT true,
    "planDescription" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" INTEGER,

    CONSTRAINT "PlanVariantTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateProductRelation" (
    "id" SERIAL NOT NULL,
    "templateId" TEXT NOT NULL,
    "productId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateProductRelation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TemplateProductRelation_templateId_productId_key" ON "TemplateProductRelation"("templateId", "productId");

-- AddForeignKey
ALTER TABLE "TemplateProductRelation" ADD CONSTRAINT "TemplateProductRelation_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "PlanVariantTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateProductRelation" ADD CONSTRAINT "TemplateProductRelation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ProductTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
