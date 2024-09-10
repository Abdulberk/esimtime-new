-- CreateTable
CREATE TABLE "CommunicationSettings" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "notifyOn70Percent" BOOLEAN NOT NULL DEFAULT false,
    "notifyOn50Percent" BOOLEAN NOT NULL DEFAULT false,
    "notifyOn25Percent" BOOLEAN NOT NULL DEFAULT false,
    "notifyViaEmail" BOOLEAN NOT NULL DEFAULT false,
    "notifyViaSms" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CommunicationSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommunicationSettings_userId_key" ON "CommunicationSettings"("userId");

-- CreateIndex
CREATE INDEX "CommunicationSettings_userId_idx" ON "CommunicationSettings"("userId");

-- AddForeignKey
ALTER TABLE "CommunicationSettings" ADD CONSTRAINT "CommunicationSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
