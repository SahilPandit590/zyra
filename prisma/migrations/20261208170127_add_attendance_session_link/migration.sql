-- AlterTable
ALTER TABLE "AttendanceSession" ADD COLUMN     "sessionId" TEXT;

-- CreateIndex
CREATE INDEX "AttendanceSession_sessionId_idx" ON "AttendanceSession"("sessionId");

-- AddForeignKey
ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE;
