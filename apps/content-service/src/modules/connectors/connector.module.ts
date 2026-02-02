import { Module } from "@nestjs/common";
import { MarketauxConnectorService } from "./news/marketaux/marketaux-connector.service";
import { GoogleNewsConnectorService } from "./news/google-news/google-news-connector.service";
import { EdgarConnectorService } from "./sec/edgar-api.connector";
import { FinnhubEarningsConnector } from "./earnings/finnhub-earnings-connector.service";
import { DataSourceProviderModule } from "../data-source-provider/data-source-provider.module";

@Module({
  imports: [DataSourceProviderModule],
  providers: [
    MarketauxConnectorService,
    GoogleNewsConnectorService,
    EdgarConnectorService,
    FinnhubEarningsConnector,
  ],
  exports: [
    MarketauxConnectorService,
    GoogleNewsConnectorService,
    EdgarConnectorService,
    FinnhubEarningsConnector,
  ],
})
export class ConnectorsModule {}
