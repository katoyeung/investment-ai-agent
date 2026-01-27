import { BrokerType, AssetType, Currency, Balance } from "@investment-ai/shared";

interface BinanceAccountInfo {
  balances: Array<{ asset: string; free: string; locked: string }>;
}

class BinanceConnector {
  private readonly broker = BrokerType.BINANCE;
  private credentials?: any;

  async signedRequest<T>(endpoint: string): Promise<T> {
    return Promise.resolve({} as T);
  }

  async getAccountBalance(): Promise<Balance[]> {
    if (!this.credentials) throw new Error("Not connected");
    const response = await this.signedRequest<BinanceAccountInfo>("/api/v3/account");
    return [];
  }
}
