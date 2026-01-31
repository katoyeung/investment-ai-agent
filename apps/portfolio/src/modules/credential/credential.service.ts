import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "@investment-ai/database";
import { CreateCredentialDto, BrokerType, CredentialResponseDto } from "./dto/credential.dto";
import * as crypto from "crypto";

interface EncryptedData {
  encrypted: string;
  iv: string;
  authTag: string;
}

interface AdditionalConfig {
  passphraseEncrypted?: string;
}

interface DecryptedCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase?: string;
  isTestnet: boolean;
  additionalConfig?: any;
}

@Injectable()
export class CredentialService {
  private readonly logger = new Logger(CredentialService.name);

  constructor(private prisma: PrismaService) {
    // Validate encryption key on startup
    if (!this.getEncryptionKey()) {
      throw new Error("CREDENTIAL_ENCRYPTION_KEY environment variable is required");
    }
  }

  /**
   * Create and encrypt broker credentials
   */
  async createCredential(userId: string, dto: CreateCredentialDto): Promise<CredentialResponseDto> {
    // Check if broker provider exists
    const brokerProvider = await this.prisma.brokerProvider.findUnique({
      where: { name: dto.broker.toLowerCase() },
    });

    if (!brokerProvider) {
      throw new BadRequestException(`Broker provider ${dto.broker} not found`);
    }

    // Note: Multiple credentials per broker are now allowed
    // Users can add multiple Binance accounts with different names

    let apiKeyEncrypted: string;
    let apiSecretEncrypted: string;
    const additionalConfig: any = {};

    // Handle FUTU broker differently - uses additionalConfig instead of API keys
    if (dto.broker === BrokerType.FUTU) {
      // For Futu, we don't use API keys, so store placeholder values
      const placeholderKey = this.encrypt("FUTU_OPEND");
      const placeholderSecret = this.encrypt("FUTU_OPEND");
      apiKeyEncrypted = JSON.stringify(placeholderKey);
      apiSecretEncrypted = JSON.stringify(placeholderSecret);

      // Store Futu-specific config
      if (dto.additionalConfig) {
        additionalConfig.futu = dto.additionalConfig;
      }
    } else {
      // For other brokers, encrypt API key and secret
      const encryptedKey = this.encrypt(dto.apiKey!);
      const encryptedSecret = this.encrypt(dto.apiSecret!);
      apiKeyEncrypted = JSON.stringify(encryptedKey);
      apiSecretEncrypted = JSON.stringify(encryptedSecret);

      // Prepare additional config (like passphrase for OKX/Bitget)
      if (dto.passphrase) {
        const encryptedPassphrase = this.encrypt(dto.passphrase);
        additionalConfig.passphraseEncrypted = JSON.stringify(encryptedPassphrase);
      }
    }

    // Create credential record
    const credential = await this.prisma.brokerCredential.create({
      data: {
        userId,
        brokerId: brokerProvider.id,
        name: dto.name, // Optional name to identify the account
        apiKeyEncrypted,
        apiSecretEncrypted,
        additionalConfig: Object.keys(additionalConfig).length > 0 ? additionalConfig : undefined,
        isTestnet: dto.isTestnet ?? false,
      },
      include: {
        broker: true,
      },
    }) as any;

    return {
      id: credential.id,
      broker: credential.broker.name,
      name: credential.name, // Include name in response
      isActive: credential.isActive,
      isTestnet: credential.isTestnet,
      maskedKey: dto.broker === BrokerType.FUTU ? "OpenD" : this.maskApiKey(dto.apiKey || "****"),
      createdAt: credential.createdAt,
    };
  }

  /**
   * Get decrypted credentials for connector use
   * This should ONLY be called internally by the broker sync system
   * Returns the most recently created active credential for the broker
   */
  async getDecryptedCredentials(userId: string, broker: BrokerType): Promise<DecryptedCredentials> {
    this.logger.debug(`Looking up credentials for userId: ${userId}, broker: ${broker}`);

    const brokerProvider = await this.prisma.brokerProvider.findUnique({
      where: { name: broker.toLowerCase() },
    });

    if (!brokerProvider) {
      throw new NotFoundException(`Broker provider ${broker} not found`);
    }

    this.logger.debug(`Found broker provider: ${brokerProvider.name} (ID: ${brokerProvider.id})`);

    // Find the most recently created active credential for this broker
    const credential = await this.prisma.brokerCredential.findFirst({
      where: {
        userId,
        brokerId: brokerProvider.id,
        isActive: true,
      },
      orderBy: {
        createdAt: "desc", // Get the most recent one
      },
      include: {
        broker: true,
      },
    });

    if (!credential) {
      this.logger.error(`No credential found for userId: ${userId}, brokerId: ${brokerProvider.id}`);
      throw new NotFoundException(`No credential found for ${broker}`);
    }

    return this.decryptCredential(credential);
  }

  /**
   * Get decrypted credentials by ID
   * Use this when you want to sync with a specific credential
   */
  async getDecryptedCredentialsById(userId: string, credentialId: string): Promise<DecryptedCredentials> {
    this.logger.debug(`Looking up credentials by ID: ${credentialId} for userId: ${userId}`);

    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: credentialId },
      include: {
        broker: true,
      },
    });

    if (!credential) {
      throw new NotFoundException("Credential not found");
    }

    if (credential.userId !== userId) {
      throw new ForbiddenException("You can only access your own credentials");
    }

    if (!credential.isActive) {
      throw new ForbiddenException("This credential is not active");
    }

    return this.decryptCredential(credential);
  }

  /**
   * Helper method to decrypt a credential object
   */
  private decryptCredential(credential: any): DecryptedCredentials {
    // Decrypt sensitive data
    this.logger.debug(`Decrypting credentials...`);
    const encryptedKey: EncryptedData = JSON.parse(credential.apiKeyEncrypted);
    const encryptedSecret: EncryptedData = JSON.parse(credential.apiSecretEncrypted);

    this.logger.debug(`Encrypted key length: ${encryptedKey.encrypted?.length || 0}`);
    this.logger.debug(`Encrypted secret length: ${encryptedSecret.encrypted?.length || 0}`);

    const apiKey = this.decrypt(encryptedKey);
    const apiSecret = this.decrypt(encryptedSecret);

    this.logger.debug(`Decrypted API key: ${apiKey ? apiKey.substring(0, 8) : 'UNDEFINED'}...`);
    this.logger.debug(`Decrypted API secret length: ${apiSecret?.length || 0}`);

    const result: DecryptedCredentials = {
      apiKey,
      apiSecret,
      isTestnet: credential.isTestnet,
    };

    // Handle additional config
    if (credential.additionalConfig && typeof credential.additionalConfig === "object") {
      const config = credential.additionalConfig;

      // Decrypt passphrase if exists (for OKX, Bitget)
      if (config.passphraseEncrypted) {
        const encryptedPassphrase: EncryptedData = JSON.parse(config.passphraseEncrypted);
        result.passphrase = this.decrypt(encryptedPassphrase);
      }

      // Add Futu additional config
      if (config.futu) {
        result.additionalConfig = config.futu;
      }
    }

    return result;
  }

  /**
   * List user's credentials (masked for security)
   */
  async getCredentials(userId: string): Promise<CredentialResponseDto[]> {
    const credentials = await this.prisma.brokerCredential.findMany({
      where: { userId },
      include: {
        broker: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return credentials.map((cred) => {
      // Decrypt just the API key to mask it
      const encryptedKey: EncryptedData = JSON.parse(cred.apiKeyEncrypted);
      const apiKey = this.decrypt(encryptedKey);

      // For FUTU, show "OpenD" instead of masked API key
      const maskedKey = cred.broker.name.toLowerCase() === 'futu'
        ? "OpenD"
        : this.maskApiKey(apiKey);

      return {
        id: cred.id,
        broker: cred.broker.name,
        name: cred.name, // Include name in response
        isActive: cred.isActive,
        isTestnet: cred.isTestnet,
        maskedKey,
        createdAt: cred.createdAt,
      };
    });
  }

  /**
   * Delete credentials
   */
  async deleteCredential(userId: string, credentialId: string): Promise<void> {
    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: credentialId },
    });

    if (!credential) {
      throw new NotFoundException("Credential not found");
    }

    if (credential.userId !== userId) {
      throw new ForbiddenException("You can only delete your own credentials");
    }

    await this.prisma.brokerCredential.delete({
      where: { id: credentialId },
    });
  }

  /**
   * Mask API key showing only first 4 and last 4 characters
   */
  private maskApiKey(apiKey: string): string {
    if (apiKey.length <= 8) {
      return "****";
    }
    const firstFour = apiKey.substring(0, 4);
    const lastFour = apiKey.substring(apiKey.length - 4);
    const maskedLength = apiKey.length - 8;
    return `${firstFour}${"*".repeat(maskedLength)}${lastFour}`;
  }

  /**
   * Encrypt using AES-256-GCM
   */
  private encrypt(text: string): EncryptedData {
    const key = this.getEncryptionKey();
    const iv = crypto.randomBytes(16); // Initialization vector
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");

    const authTag = cipher.getAuthTag();

    return {
      encrypted,
      iv: iv.toString("hex"),
      authTag: authTag.toString("hex"),
    };
  }

  /**
   * Decrypt using AES-256-GCM
   */
  private decrypt(encryptedData: EncryptedData): string {
    try {
      const key = this.getEncryptionKey();
      const iv = Buffer.from(encryptedData.iv, "hex");
      const authTag = Buffer.from(encryptedData.authTag, "hex");

      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encryptedData.encrypted, "hex", "utf8");
      decrypted += decipher.final("utf8");

      return decrypted;
    } catch (error) {
      throw new BadRequestException("Failed to decrypt credentials. The data may be corrupted.");
    }
  }

  /**
   * Get encryption key from environment
   * Key must be 32 bytes for AES-256
   */
  private getEncryptionKey(): Buffer {
    const key = process.env.CREDENTIAL_ENCRYPTION_KEY;
    if (!key) {
      throw new Error("CREDENTIAL_ENCRYPTION_KEY environment variable is not set");
    }

    // Use SHA-256 to derive a 32-byte key from the environment variable
    return crypto.createHash("sha256").update(key).digest();
  }

  /**
   * TEMPORARY: Migrate credential from dev-user-id to actual user
   * This is a dev-only fix for migration issues
   */
  async migrateCredentialToUser(credentialId: string, newUserId: string) {
    this.logger.log(`Migrating credential ${credentialId} to user ${newUserId}`);

    const credential = await this.prisma.brokerCredential.findUnique({
      where: { id: credentialId },
    });

    if (!credential) {
      throw new NotFoundException("Credential not found");
    }

    if (credential.userId === 'dev-user-id' || credential.userId !== newUserId) {
      const updated = await this.prisma.brokerCredential.update({
        where: { id: credentialId },
        data: { userId: newUserId },
      });

      this.logger.log(`Migrated credential from ${credential.userId} to ${newUserId}`);
      return {
        success: true,
        previousUserId: credential.userId,
        newUserId: newUserId,
      };
    }

    return {
      success: false,
      message: "Credential already belongs to this user",
    };
  }
}
