import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";
import { prisma } from "@investment-ai/database";

@Injectable()
export class NotificationService implements OnModuleInit {
  private readonly logger = new Logger(NotificationService.name);
  private telegramClient: any = null;

  constructor(@InjectQueue("notifications") private notificationsQueue: Queue) {}

  async onModuleInit() {
    this.logger.log("Notification Service initialized");

    // Process notification queue
    this.notificationsQueue.process("send", async (job) => {
      return this.sendNotification(job.data);
    });

    // Initialize Telegram if token is provided
    if (process.env.TELEGRAM_BOT_TOKEN) {
      this.initializeTelegramBot();
    }
  }

  private initializeTelegramBot() {
    this.logger.log("Telegram bot initialized");
    // Bot initialization would go here using telegram Bot API
  }

  async send(data: {
    userId?: string;
    type: string;
    title: string;
    message: string;
    channels?: ("WEB" | "TELEGRAM" | "EMAIL")[];
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  }) {
    // Get user preferences
    const preferences = data.userId
      ? await prisma.notificationPreference.findMany({
          where: { userId: data.userId },
        })
      : [];

    const channels = data.channels || ["TELEGRAM"];

    // Add to queue for each channel
    for (const channel of channels) {
      const pref = preferences.find((p) => p.notificationType === data.type);
      if (pref) {
        if (channel === "TELEGRAM" && !pref.telegramEnabled) continue;
        if (channel === "WEB" && !pref.webEnabled) continue;
        if (channel === "EMAIL" && !pref.emailEnabled) continue;
      }

      await this.notificationsQueue.add("send", {
        ...data,
        channel,
      });
    }

    return { queued: true };
  }

  private async sendNotification(data: any) {
    const { channel, title, message } = data;

    try {
      switch (channel) {
        case "TELEGRAM":
          return this.sendTelegram(title, message, data.userId);
        case "EMAIL":
          return this.sendEmail(title, message, data.userId);
        case "WEB":
          return this.sendWeb(title, message, data.userId, data.priority);
      }

      // Store in database
      await prisma.notificationSent.create({
        data: {
          userId: data.userId,
          type: data.type,
          channel,
          title,
          message,
          status: "SENT",
          sentAt: new Date(),
        },
      });

      return { success: true };
    } catch (error) {
      this.logger.error(`Failed to send notification:`, error);

      await prisma.notificationSent.create({
        data: {
          userId: data.userId,
          type: data.type,
          channel,
          title,
          message,
          status: "FAILED",
        },
      });

      throw error;
    }
  }

  private async sendTelegram(title: string, message: string, userId?: string) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      this.logger.warn("Telegram bot token not configured");
      return { skipped: true };
    }

    // Get user's Telegram chat ID
    let chatId: string | undefined;
    if (userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      chatId = user?.telegramChatId ?? undefined;
    }

    if (!chatId) {
      this.logger.warn(`No Telegram chat ID for user ${userId}`);
      return { skipped: true };
    }

    // Send via Telegram Bot API
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `<b>${title}</b>\n\n${message}`,
        parse_mode: "HTML",
      }),
    });

    if (!response.ok) {
      throw new Error(`Telegram API error: ${response.statusText}`);
    }

    return { success: true };
  }

  private async sendEmail(title: string, message: string, userId?: string) {
    // Email implementation would go here
    this.logger.debug(`Sending email: ${title}`);
    return { success: true };
  }

  private async sendWeb(title: string, message: string, userId?: string, priority?: string) {
    // Web notifications are stored and fetched by the dashboard
    this.logger.debug(`Sending web notification: ${title}`);
    return { success: true };
  }

  async getUserNotifications(userId: string, unreadOnly = false): Promise<any[]> {
    const where: any = { userId };
    if (unreadOnly) {
      where.readAt = null;
    }

    return prisma.notificationSent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }

  async markAsRead(notificationId: string): Promise<any> {
    return prisma.notificationSent.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    return prisma.notificationSent.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async getUnreadCount(userId: string) {
    return prisma.notificationSent.count({
      where: { userId, readAt: null },
    });
  }
}
