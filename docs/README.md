# Investment AI Agent Documentation

Complete documentation for the Investment AI Agent platform.

## Quick Start

- [Host Setup](HOST-SETUP.md) - Initial environment configuration
- [Quick Reference](QUICK-REFERENCE.md) - API endpoints and commands
- [Dev Setup](README.dev.md) - Development environment guide

## Core Systems

### Shared Infrastructure
- [Shared Utilities](SHARED-UTILITIES.md) - FormatUtil, API responses, caching, error handling

### Data & Analysis
- [Data Sources](DATA-SOURCES.md) - Market data providers and connectors
- [Deterministic Analysis System](DETERMINISTIC-ANALYSIS-SYSTEM.md) - AI analysis architecture
- [Enterprise Market Data Platform](ENTERPRISE-MARKET-DATA-PLATFORM.md) - Multi-source data aggregation
- [Monitoring](MONITORING-QUICK-REFERENCE.md) - System monitoring and alerts

### Services
- [Content Service](services/content-service/) - News, SEC filings, earnings, embeddings
- [Futu Broker Integration](FUTU-BROKER-INTEGRATION-PLAN.md) - HK broker sync
- [Portfolio Sync](FUTU-PORTFOLIO-SYNC-PLAN.md) - Multi-portfolio management
- [Multi-Portfolio Sorting](MULTI-PORTFOLIO-SORTING-IMPLEMENTATION.md) - Cross-currency portfolio display

## Guides

- [Instrument Management](guides/INSTRUMENT-MANAGEMENT.md) - Managing trading instruments
- [Earnings Transcripts](guides/EARNINGS-TRANSCRIPT-SETUP.md) - Earnings call data setup
- [Screener Testing](guides/SCREENER-TEST-GUIDE.md) - Testing stock screener
- [Your Portfolio Analysis](YOUR-PORTFOLIO-ANALYSIS.md) - Portfolio analytics

## Setup & Configuration

- [Data Source Configuration](setup/DATA-SOURCE-CONFIGURATION.md) - Configuring data providers
- [Data Source Providers](setup/DATA-SOURCE-PROVIDERS.md) - Provider setup guide
- [PGVector Setup](setup/PGVECTOR-SETUP.md) - Vector database configuration
- [Database Migrations](database/MIGRATION-WORKFLOW.md) - Database schema changes

## Features

- [Screener Display Design](SCREENER-DISPLAY-DESIGN.md) - Stock screener UI
- [Today's P&L Scheduler](TODAY_PNL_SCHEDULER_GUIDE.md) - Daily P&L calculations
- [Project Restructure](PROJECT-RESTRUCTURE-SUMMARY.md) - Architecture changes

## Archive

Historical documentation and deprecated features are in the [archive/](archive/) folder.

---

**Last Updated:** 2025-02-02
