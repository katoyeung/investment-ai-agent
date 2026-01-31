/**
 * Futu OpenD Protocol Constants
 * Based on Python futu-api implementation
 */

// Message header format: "<1s1sI2B2I20s8s"
// Magic (2) + ProtoID (4) + ProtoFmt (1) + APIVer (1) + SerialNo (4) + BodyLen (4) + SHA1 (20) + Reserve (8) = 44 bytes
export const MESSAGE_HEADER_SIZE = 44;

// Magic bytes
export const MAGIC_F = 0x46; // 'F'
export const MAGIC_T = 0x54; // 'T'

// Protocol format types
export enum ProtoFmt {
  Protobuf = 0,
  Json = 1,
}

// API Version
export const API_VERSION = 1;

// Protocol IDs (from ftCmdID in futu-api)
export enum ProtoId {
  // Global protocols
  InitConnect = 1001,
  GetGlobalState = 1002,
  Notify = 1003,
  KeepAlive = 1004,
  GetUserInfo = 1005,
  GetDelayStatistics = 1007,

  // Quote protocols
  QotSub = 3001,
  QotRegQotPush = 3002,
  QotGetSubInfo = 3003,
  QotGetBasicQot = 3004,
  QotGetKL = 3006,
  QotGetRT = 3008,
  QotGetTicker = 3010,
  QotGetOrderBook = 3012,
  QotGetBroker = 3014,
  QotGetHistoryKL = 3100,
  QotGetHistoryKLPoints = 3101,
  QotGetRehab = 3102,
  QotGetTradeDate = 3200,
  QotGetSuspend = 3201,
  QotGetStaticInfo = 3202,
  QotGetSecuritySnapshot = 3203,
  QotGetPlateSet = 3204,
  QotGetPlateSecurity = 3205,
  QotGetReference = 3206,
  QotGetOwnerPlate = 3207,
  QotGetOptionChain = 3209,
  QotGetWarrant = 3210,
  QotGetMarketState = 3223,

  // Trade protocols
  TrdGetAccList = 2001,
  TrdUnlockTrade = 2005,
  TrdSubAccPush = 2008,
  TrdGetFunds = 2101,
  TrdGetPositionList = 2102,
  TrdGetMaxTrdQtys = 2111,
  TrdGetOrderList = 2201,
  TrdPlaceOrder = 2202,
  TrdModifyOrder = 2205,
  TrdGetOrderFillList = 2211,
  TrdGetHistoryOrderList = 2221,
  TrdGetHistoryOrderFillList = 2222,
}

// Market types
export enum Market {
  Unknown = 0,
  HK = 1,      // Hong Kong
  US = 2,      // USA
  CN_SH = 3,   // Shanghai A-share
  CN_SZ = 4,   // Shenzhen A-share
  HK_Future = 5,
  US_Future = 6,
  SG = 7,      // Singapore
  JP = 8,      // Japan
  UK = 9,      // UK
}

// Trade environment
export enum TrdEnv {
  Simulate = 0,  // Paper trading (仿真环境)
  Real = 1,      // Real trading (真实环境)
}

// Trade market
export enum TrdMarket {
  HK = 1,
  US = 2,
  CN = 3,
  JP = 4,
  SG = 5,
}

// Period for K-line
export enum KLPeriod {
  K_1M = 1,
  K_5M = 2,
  K_15M = 3,
  K_30M = 4,
  K_60M = 5,
  K_DAY = 6,
  K_WEEK = 7,
  K_MON = 8,
  K_QUARTER = 9,
  K_YEAR = 10,
}

// Return types
export enum RetType {
  RetType_Succeed = 0,
  RetType_Failed = -1,
  RetType_DataNotReady = 1,
}

// Default connection settings
export const DEFAULT_CONFIG = {
  host: '127.0.0.1',
  port: 11111,
  enableSSL: false,
  timeout: 10000, // 10 seconds
} as const;
