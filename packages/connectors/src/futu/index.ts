/**
 * Futu OpenD Connector - Public API
 */

export { FutuConnector } from './futu-connector';
export {
  ProtoId,
  ProtoFmt,
  Market,
  TrdEnv,
  TrdMarket,
  KLPeriod,
  RetType,
  DEFAULT_CONFIG,
} from './futu-protocol.constant';
export {
  packMessage,
  parseMessage,
  generateSerialNo,
  verifySHA1,
  type ProtoMessage,
  type ParsedMessage,
} from './futu-protocol.utils';
export {
  encodeMessage,
  decodeMessage,
  getMessageType,
} from './futu-protobuf';
export type {
  FutuConfig,
  FutuAccount,
  FutuPosition,
  FutuFunds,
  FutuQuote,
} from './futu-connector';
