/**
 * Futu OpenD Connector
 * Raw TCP client for Futu OpenD API
 */

import { Socket } from 'net';
import { EventEmitter } from 'events';
import { ProtoId, ProtoFmt, TrdEnv, TrdMarket, Market, DEFAULT_CONFIG } from './futu-protocol.constant';
import { packMessage, parseMessage, generateSerialNo, ProtoMessage } from './futu-protocol.utils';
import { encodeMessage, decodeMessage } from './futu-protobuf';

export interface FutuConfig {
  host: string;
  port: number;
  enableSSL?: boolean;
  timeout?: number;
  /** Filter by market (like Python's filter_trdmarket) */
  filterMarket?: TrdMarket;
  /** Filter by security firm (like Python's security_firm) */
  securityFirm?: number;
}

export interface FutuAccount {
  accID: string | bigint;
  trdEnv: number;
  trdMarketAuthList: number[];
  accType?: number;
  cardNum?: string;
  accStatus?: number;
  securityFirm?: number;
}

export interface FutuPosition {
  code: string;
  stockName: string;
  positionMarket: string;
  qty: number;
  canSellQty: number;
  costPrice: number;
  costPriceValid: boolean;
  averageCost: number;
  dilutedCost: number;
  marketVal: number;
  nominalPrice: number;
  plRatio: number;
  plRatioValid: boolean;
  plRatioAvgCost: number;
  plVal: number;
  plValValid: boolean;
  todayBuyQty: number;
  todayBuyVal: number;
  todayPlVal: number;
  todayTrdVal: number;
  todaySellQty: number;
  todaySellVal: number;
  positionSide: string;
  unrealizedPl: number;
  realizedPl: number;
  currency: string;
}

export interface FutuFunds {
  cash: number;
  availableFunds: number;
  maxPowerShort: number;
  netCashPower: number;
  totalAssets: number;
  marketVal: number;
  frozenCash: number;
  currency: number;
  cashInfoList?: Array<{
    currency: number;
    cash: number;
    availableBalance: number;
  }>;
}

export interface FutuQuote {
  code: string;
  lastPrice: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  turnover: number;
}

interface PendingRequest {
  protoId: number;
  serialNo: number;
  resolve: (data: any) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

/**
 * Main Futu OpenD connector class
 */
export class FutuConnector extends EventEmitter {
  private config: FutuConfig;
  private socket: Socket | null = null;
  private isConnected = false;
  private connID = 0;
  private pendingRequests = new Map<number, PendingRequest>();
  private receiveBuffer = Buffer.alloc(0);
  private encryptionKey = Buffer.alloc(0);
  private isEncrypt = false;
  private packetAESKey = Buffer.alloc(0);
  private packetAESIv = Buffer.alloc(0);
  private keepAliveTimer?: NodeJS.Timeout;
  // Security firm constants (matching Python's SecurityFirm)
  private static readonly SECURITY_FIRM_FUTU = 1;  // FUTUSECURITIES
  private static readonly SECURITY_FIRM_NONE = 0;  // NoneDataValue

  constructor(config: Partial<FutuConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Connect to OpenD
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = new Socket();

      this.socket.on('connect', () => {
        this.isConnected = true;
        this.emit('connected');
        resolve();
      });

      this.socket.on('data', (data: Buffer) => {
        this.handleData(data);
      });

      this.socket.on('error', (err) => {
        this.isConnected = false;
        this.emit('error', err);
        reject(err);
      });

      this.socket.on('close', () => {
        this.isConnected = false;
        this.emit('disconnected');
        this.clearKeepAlive();
      });

      this.socket.connect(this.config.port, this.config.host);
    });
  }

  /**
   * Disconnect from OpenD
   */
  disconnect(): void {
    this.clearKeepAlive();
    if (this.socket) {
      this.socket.end();
      this.socket = null;
    }
    this.isConnected = false;
    this.connID = 0;
    // Reject all pending requests
    for (const req of this.pendingRequests.values()) {
      req.reject(new Error('Connection closed'));
    }
    this.pendingRequests.clear();
  }

  /**
   * Send a message and wait for response
   */
  private async sendMessage(
    protoId: number,
    requestBody: Buffer,
    timeoutMs = this.config.timeout || 10000,
  ): Promise<any> {
    if (!this.isConnected || !this.socket) {
      throw new Error('Not connected to OpenD');
    }

    const serialNo = generateSerialNo();

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(serialNo);
        reject(new Error(`Request timeout for protoId ${protoId}`));
      }, timeoutMs);

      this.pendingRequests.set(serialNo, {
        protoId,
        serialNo,
        resolve,
        reject,
        timeout,
      });

      const message: ProtoMessage = {
        protoId,
        protoFmt: ProtoFmt.Protobuf,
        serialNo,
        body: requestBody,
      };

      const packed = packMessage(message);
      this.socket!.write(packed);
    });
  }

  /**
   * Handle incoming data from OpenD
   */
  private handleData(data: Buffer): void {
    this.receiveBuffer = Buffer.concat([this.receiveBuffer, data]);

    while (this.receiveBuffer.length >= 44) {
      // Read body length from header
      const bodyLen = this.receiveBuffer.readUInt32LE(12);

      const totalLen = 44 + bodyLen;
      if (this.receiveBuffer.length < totalLen) {
        // Not enough data yet
        break;
      }

      // Extract the complete message
      const messageBuffer = this.receiveBuffer.subarray(0, totalLen);
      this.receiveBuffer = this.receiveBuffer.subarray(totalLen);

      // Parse the message
      const parsed = parseMessage(messageBuffer);
      if (!parsed) {
        continue;
      }

      // Handle the response
      this.handleResponse(parsed);
    }
  }

  /**
   * Handle a parsed response message
   */
  private handleResponse(parsed: any): void {
    // Find pending request by serial number
    const request = this.pendingRequests.get(parsed.serialNo);
    if (request) {
      clearTimeout(request.timeout);
      this.pendingRequests.delete(parsed.serialNo);
      request.resolve(parsed);
    } else {
      // This might be a push message
      this.emit('push', parsed);
    }
  }

  /**
   * Initialize connection (InitConnect request)
   */
  async initConnect(clientID = 'nodejs-futu-connector', clientVer = 106): Promise<any> {
    const body = await encodeMessage('InitConnect.Request', {
      c2s: {
        clientVer,
        clientID,
        programmingLanguage: 'TypeScript',
      },
    });

    const response = await this.sendMessage(ProtoId.InitConnect, body);
    const decoded = await decodeMessage('InitConnect.Response', response.body);
    return decoded;
  }

  /**
   * Get account list
   * Applies client-side filtering similar to Python's OpenSecTradeContext
   * @param userID User ID (0 for all accounts, or specific user ID)
   * @param trdCategory Trade category (1=SECURITY, default 1)
   * @param needGeneralSecAccount Whether to need general security account
   */
  async getAccList(userID = 0, trdCategory = 1, needGeneralSecAccount = true): Promise<FutuAccount[]> {
    const body = await encodeMessage('Trd_GetAccList.Request', {
      c2s: {
        userID,
        trdCategory,
        needGeneralSecAccount,
      },
    });

    const response = await this.sendMessage(ProtoId.TrdGetAccList, body);
    const decoded = await decodeMessage('Trd_GetAccList.Response', response.body);

    if (decoded.retType !== 0 || !decoded.s2c?.accList) {
      throw new Error(`GetAccList failed: retType=${decoded.retType}, retMsg=${decoded.retMsg}`);
    }

    // Apply client-side filtering (matching Python's OpenSecTradeContext behavior)
    const filterMarket = this.config.filterMarket;
    const securityFirm = this.config.securityFirm ?? FutuConnector.SECURITY_FIRM_FUTU;

    const filteredAccounts = decoded.s2c.accList
      .map((acc: any) => ({
        accID: acc.accID,
        trdEnv: typeof acc.trdEnv === 'string' ? parseInt(acc.trdEnv) : acc.trdEnv,
        trdMarketAuthList: acc.trdMarketAuthList || [],
        accType: acc.accType,
        cardNum: acc.cardNum,
        accStatus: acc.accStatus,
        securityFirm: acc.securityFirm,
      }))
      .filter((acc: FutuAccount) => {
        // Filter 1: Market filtering (if filterMarket is set)
        if (filterMarket !== undefined) {
          const hasMarket = acc.trdMarketAuthList.includes(filterMarket);
          if (!hasMarket) {
            return false;
          }
        }

        // Filter 2: Security firm filtering (matching Python's logic)
        // Include if: SIMULATE OR no security firm OR matching security firm
        const accSecurityFirm = acc.securityFirm ?? FutuConnector.SECURITY_FIRM_NONE;
        const isSimulate = acc.trdEnv === TrdEnv.Simulate;
        const hasNoSecurityFirm = accSecurityFirm === FutuConnector.SECURITY_FIRM_NONE || accSecurityFirm === 0;
        const hasMatchingSecurityFirm = accSecurityFirm === securityFirm;

        if (!isSimulate && !hasNoSecurityFirm && !hasMatchingSecurityFirm) {
          return false;
        }

        return true;
      });

    return filteredAccounts;
  }

  /**
   * Get account funds
   */
  async getFunds(accID: string | bigint, trdEnv: number, trdMarket: number): Promise<FutuFunds> {
    const body = await encodeMessage('Trd_GetFunds.Request', {
      c2s: {
        header: { trdEnv, accID: String(accID), trdMarket },
        refreshCache: false,
      },
    });

    const response = await this.sendMessage(ProtoId.TrdGetFunds, body);
    const decoded = await decodeMessage('Trd_GetFunds.Response', response.body);

    if (decoded.retType !== 0 || !decoded.s2c?.funds) {
      throw new Error(`GetFunds failed: retType=${decoded.retType}, retMsg=${decoded.retMsg}`);
    }

    const funds = decoded.s2c.funds;
    return {
      cash: funds.cash || 0,
      availableFunds: funds.power || 0,
      maxPowerShort: funds.maxPowerShort || 0,
      netCashPower: funds.netCashPower || 0,
      totalAssets: funds.totalAssets || 0,
      marketVal: funds.marketVal || 0,
      frozenCash: funds.frozenCash || 0,
      currency: funds.currency || 0,
      cashInfoList: funds.cashInfoList || [],
    };
  }

  /**
   * Get position list
   */
  async getPositionList(accID: string | bigint, trdEnv: number, trdMarket: number): Promise<FutuPosition[]> {
    const body = await encodeMessage('Trd_GetPositionList.Request', {
      c2s: {
        header: { trdEnv, accID: String(accID), trdMarket },
      },
    });

    const response = await this.sendMessage(ProtoId.TrdGetPositionList, body);
    const decoded = await decodeMessage('Trd_GetPositionList.Response', response.body);

    if (decoded.retType !== 0) {
      throw new Error(`GetPositionList failed: retType=${decoded.retType}, retMsg=${decoded.retMsg}`);
    }

    if (!decoded.s2c?.positionList) {
      return [];
    }

    // Market name mapping
    const marketNames: Record<number, string> = {
      1: 'HK',
      2: 'US',
      3: 'CN',
      4: 'SG',
      5: 'JP',
    };

    return decoded.s2c.positionList.map((pos: any) => ({
      code: pos.code,
      stockName: pos.name || pos.stockName || '',
      positionMarket: marketNames[pos.trdMarket] || `Market${pos.trdMarket}`,
      trdMarket: pos.trdMarket,
      secMarket: pos.secMarket,
      qty: pos.qty || 0,
      canSellQty: pos.canSellQty || 0,
      costPrice: pos.costPrice || 0,
      costPriceValid: pos.costPriceValid === 1,
      averageCost: pos.averageCostPrice || pos.averageCost || 0,
      dilutedCost: pos.dilutedCostPrice || pos.dilutedCost || 0,
      marketVal: pos.val || pos.marketVal || 0,
      nominalPrice: pos.price || pos.nominalPrice || 0,
      plRatio: pos.plRatio || 0,
      plRatioValid: false, // plRatioValid field doesn't exist in response
      plRatioAvgCost: pos.averagePlRatio || 0,
      plVal: pos.plVal || 0,
      plValValid: false, // plValValid field doesn't exist in response
      todayBuyQty: pos.tdBuyQty || 0,
      todayBuyVal: pos.tdBuyVal || 0,
      todayPlVal: pos.tdPlVal || 0,
      todayTrdVal: pos.tdTrdVal || 0,
      todaySellQty: pos.tdSellQty || 0,
      todaySellVal: pos.tdSellVal || 0,
      positionSide: pos.positionSide === 0 ? 'LONG' : 'SHORT',
      unrealizedPl: pos.unrealizedPL || 0,
      realizedPl: pos.realizedPL || 0,
      currency: pos.currency !== undefined ? marketNames[pos.currency] || `Currency${pos.currency}` : '',
    }));
  }

  /**
   * Get security snapshot (quote)
   */
  async getSecuritySnapshot(codes: string[]): Promise<FutuQuote[]> {
    // Build QotGetSecuritySnapshot request body (protobuf)
    // For codes like ['HK.00700']
    const body = Buffer.alloc(0);
    const response = await this.sendMessage(ProtoId.QotGetSecuritySnapshot, body);

    return [];
  }

  /**
   * Keep alive
   */
  private startKeepAlive(): void {
    this.clearKeepAlive();
    this.keepAliveTimer = setInterval(() => {
      if (this.isConnected) {
        const body = Buffer.alloc(0);
        this.sendMessage(ProtoId.KeepAlive, body, 2000).catch(() => {
          // Ignore keep alive failures
        });
      }
    }, 10000); // Every 10 seconds
  }

  private clearKeepAlive(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = undefined;
    }
  }

  /**
   * Check if connected
   */
  get connected(): boolean {
    return this.isConnected;
  }
}
