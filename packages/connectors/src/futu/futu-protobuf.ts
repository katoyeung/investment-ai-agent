/**
 * Futu Protobuf Helper
 * Uses the pre-compiled proto.js from futu-api npm package
 */

import protoRoot from 'futu-api/proto';

// Get protobuf types from the loaded proto
export function getType(name: string) {
  const parts = name.split('.');
  let current: any = protoRoot;

  for (const part of parts) {
    if (current[part] !== undefined) {
      current = current[part];
    } else {
      // Try nested property
      current = current.nested?.[part];
      if (!current) {
        throw new Error(`Type not found: ${name}`);
      }
    }
  }

  return current;
}

// Get a message type by full path
export function getMessageType(name: string) {
  // Handle package.Message.Type format
  const match = name.match(/^(\w+)\.(\w+)$/);
  if (match) {
    const [, pkg, typeName] = match;
    if (protoRoot[pkg] && protoRoot[pkg].nested[typeName]) {
      return protoRoot[pkg].nested[typeName];
    }
  }

  // Handle direct type names
  return getType(name);
}

/**
 * Encode a message to buffer
 */
export function encodeMessage(typeName: string, data: any): Buffer {
  try {
    const type = getMessageType(typeName);
    const message = type.create(data);
    const buffer = type.encode(message).finish();
    return Buffer.from(buffer);
  } catch (error: any) {
    throw new Error(`Failed to encode ${typeName}: ${error.message}`);
  }
}

/**
 * Decode a buffer to message
 */
export function decodeMessage(typeName: string, buffer: Buffer): any {
  try {
    const type = getMessageType(typeName);
    const message = type.decode(buffer);
    return type.toObject(message, {
      longs: String,
      enums: String,
      bytes: String,
    });
  } catch (error: any) {
    throw new Error(`Failed to decode ${typeName}: ${error.message}`);
  }
}

// Export enum values for convenience
export const TrdEnv = {
  REAL: 0,
  SIMULATE: 1,
};

export const TrdMarket = {
  HK: 1,
  US: 2,
  CN: 3,
  JP: 4,
  SG: 5,
};

export const Currency = {
  UNKNOWN: 0,
  HKD: 1,
  USD: 2,
  CNY: 3,
  JPY: 4,
  EUR: 5,
};

export const RetType = {
  Succeed: 0,
  Failed: -1,
  TimeOut: -100,
  DisConnect: -200,
  Unknown: -400,
};
