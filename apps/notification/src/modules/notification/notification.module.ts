import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { NotificationService } from "./notification.service";
import { NotificationController } from "./notification.controller";

@Module({
  imports: [BullModule.registerQueue({ name: "notifications" })],
  controllers: [NotificationController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}
