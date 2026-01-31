/**
 * Futu OpenD Protocol Utilities
 * Handles packing and unpacking of binary protocol messages
 */

import { createHash } from 'crypto';
import { MESSAGE_HEADER_SIZE, MAGIC_F, MAGIC_T, ProtoFmt, API_VERSION } from './futu-protocol.constant';

export interface ProtoMessage {
  protoId: number;
  protoFmt: ProtoFmt;
  serialNo: number;
  body: Buffer;
}

export interface ParsedMessage {
  magic: string;
  protoId: number;
  protoFmt: number;
  apiVer: number;
  serialNo: number;
  bodyLen: number;
  sha20: Buffer;
  reserve: Buffer;
  body: Buffer;
}

/**
 * Pack a protocol message into binary format
 * Format: "<1s1sI2B2I20s8s" + body
 */
export function packMessage(msg: ProtoMessage): Buffer {
  const body = msg.body;
  const sha20 = createHash('sha1').update(body).digest();
  const reserve = Buffer.alloc(8, 0);

  // Calculate total size
  const totalSize = MESSAGE_HEADER_SIZE + body.length;
  const buffer = Buffer.alloc(totalSize);

  let offset = 0;

  // Magic bytes: 'F' 'T'
  buffer.writeUInt8(MAGIC_F, offset); offset += 1;
  buffer.writeUInt8(MAGIC_T, offset); offset += 1;

  // Proto ID (uint32, little endian)
  buffer.writeUInt32LE(msg.protoId, offset); offset += 4;

  // Proto fmt type (uint8)
  buffer.writeUInt8(msg.protoFmt, offset); offset += 1;

  // API version (uint8)
  buffer.writeUInt8(API_VERSION, offset); offset += 1;

  // Serial number (uint32, little endian)
  buffer.writeUInt32LE(msg.serialNo, offset); offset += 4;

  // Body length (uint32, little endian)
  buffer.writeUInt32LE(body.length, offset); offset += 4;

  // SHA1 hash (20 bytes)
  sha20.copy(buffer, offset); offset += 20;

  // Reserve (8 bytes)
  reserve.copy(buffer, offset); offset += 8;

  // Body
  body.copy(buffer, offset);

  return buffer;
}

/**
 * Parse a binary message received from OpenD
 */
export function parseMessage(buffer: Buffer): ParsedMessage | null {
  if (buffer.length < MESSAGE_HEADER_SIZE) {
    return null;
  }

  let offset = 0;

  // Magic bytes
  const magic1 = buffer.readUInt8(offset); offset += 1;
  const magic2 = buffer.readUInt8(offset); offset += 1;
  const magic = String.fromCharCode(magic1, magic2);

  if (magic !== 'FT') {
    return null; // Invalid magic bytes
  }

  // Proto ID
  const protoId = buffer.readUInt32LE(offset); offset += 4;

  // Proto fmt
  const protoFmt = buffer.readUInt8(offset); offset += 1;

  // API version
  const apiVer = buffer.readUInt8(offset); offset += 1;

  // Serial number
  const serialNo = buffer.readUInt32LE(offset); offset += 4;

  // Body length
  const bodyLen = buffer.readUInt32LE(offset); offset += 4;

  // SHA1
  const sha20 = buffer.subarray(offset, offset + 20); offset += 20;

  // Reserve
  const reserve = buffer.subarray(offset, offset + 8); offset += 8;

  // Body
  const body = buffer.subarray(offset, offset + bodyLen);

  return {
    magic,
    protoId,
    protoFmt,
    apiVer,
    serialNo,
    bodyLen,
    sha20,
    reserve,
    body,
  };
}

/**
 * Generate a unique serial number
 */
let serialCounter = 0;
export function generateSerialNo(): number {
  serialCounter = (serialCounter % 0xFFFFFFFF) + 1;
  return serialCounter;
}

/**
 * Verify SHA1 of message body
 */
export function verifySHA1(body: Buffer, sha20: Buffer): boolean {
  const calculated = createHash('sha1').update(body).digest();
  return calculated.equals(sha20);
}
