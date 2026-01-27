import { Controller, Get, Post, Put, Body, Param, Query } from "@nestjs/common";
import { NotificationService } from "./notification.service";

@Controller("api/notifications")
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get(":userId")
  async getUserNotifications(
    @Param("userId") userId: string,
    @Query("unread") unread?: string
  ): Promise<any[]> {
    return this.notificationService.getUserNotifications(userId, unread === "true");
  }

  @Get(":userId/unread-count")
  async getUnreadCount(@Param("userId") userId: string): Promise<{ count: number }> {
    const count = await this.notificationService.getUnreadCount(userId);
    return { count };
  }

  @Put(":id/read")
  async markAsRead(@Param("id") id: string): Promise<any> {
    return this.notificationService.markAsRead(id);
  }

  @Put(":userId/read-all")
  async markAllAsRead(@Param("userId") userId: string) {
    return this.notificationService.markAllAsRead(userId);
  }

  @Post("send")
  async sendNotification(@Body() data: any) {
    return this.notificationService.send(data);
  }
}
