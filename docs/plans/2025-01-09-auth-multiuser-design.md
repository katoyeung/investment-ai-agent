# Multi-User Authentication & Shared Portfolios Design

**Date:** 2025-01-09
**Author:** Claude + User
**Status:** Approved for Implementation

## Overview

Add multi-user support with email/password authentication, shared portfolio workspaces, and role-based access control.

## Requirements

- Email/password registration with email verification
- HTTP-only cookie sessions with JWT
- Shared portfolios with Owner/Editor/Viewer roles
- Custom roles support
- All data isolated by user/portfolio

## Architecture

### New Services

**Auth Service** (`apps/auth-service`, port 3008)
- NestJS microservice
- Handles: auth, users, portfolios, sharing
- JWT token generation/validation
- Email service integration

### Database Schema Changes

```prisma
// New models
model Portfolio {
  id          String   @id @default(uuid())
  name        String
  description String?  @db.Text
  ownerId     String
  isDefault   Boolean  @default(false)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  owner       User              @relation("PortfolioOwner", fields: [ownerId], references: [id])
  members     PortfolioMember[]
  positions   Position[]
  ideas       InvestmentIdea[]
  riskLimits  RiskLimits[]
}

model PortfolioMember {
  id         String   @id @default(uuid())
  portfolioId String
  userId     String
  role       String   // OWNER, EDITOR, VIEWER, or custom
  canTrade   Boolean  @default(false)
  canInvite  Boolean  @default(false)
  createdAt  DateTime @default(now())

  portfolio  Portfolio @relation(fields: [portfolioId], references: [id], onDelete: Cascade)
  user       User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([portfolioId, userId])
}

model PasswordReset {
  id        String   @id @default(uuid())
  email     String
  token     String   @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())
}

// User additions
// - passwordHash String
// - isEmailVerified Boolean @default(false)
// - emailVerificationToken String?
```

## API Endpoints

### Auth
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `POST /api/auth/verify-email` - Verify email
- `POST /api/auth/forgot-password` - Reset request
- `POST /api/auth/reset-password` - Reset password
- `GET /api/auth/me` - Get current user
- `PUT /api/auth/me` - Update profile
- `POST /api/auth/change-password` - Change password

### Portfolios
- `GET /api/portfolios` - List user's portfolios
- `POST /api/portfolios` - Create portfolio
- `GET /api/portfolios/:id` - Get details
- `PUT /api/portfolios/:id` - Update portfolio
- `DELETE /api/portfolios/:id` - Delete portfolio
- `POST /api/portfolios/:id/members` - Add member
- `DELETE /api/portfolios/:id/members/:userId` - Remove member
- `PUT /api/portfolios/:id/members/:userId` - Update role

## Frontend Routes

### Public
- `/login` - Login form
- `/register` - Registration
- `/verify-email` - Email verification
- `/forgot-password` - Password reset request
- `/reset-password` - Set new password

### Protected (auth required)
- `/` → Redirect to default portfolio
- `/portfolio` → Current portfolio overview
- `/ideas` → Portfolio ideas
- `/risk` → Portfolio risk
- `/backtesting` → Portfolio backtests
- `/settings` → User & portfolio settings

## Security

- Passwords: bcrypt, 12 rounds
- JWT: 15min access, 7d refresh
- Rate limiting: 5 attempts / 15min
- Account lockout: 10 failed attempts
- HTTP-only cookies for tokens

## Roles & Permissions

| Role | View | Trade | Invite | Settings |
|------|------|-------|--------|----------|
| OWNER | ✓ | ✓ | ✓ | ✓ |
| EDITOR | ✓ | ✓ | ✗ | ✗ |
| VIEWER | ✓ | ✗ | ✗ | ✗ |
| CUSTOM | Configurable |

## Implementation Order

1. Auth service scaffold
2. Database migrations
3. Auth endpoints (register, login, logout)
4. JWT middleware
5. Frontend auth pages
6. Protected route middleware
7. Portfolio CRUD
8. Portfolio sharing/invitations
9. Update existing services to use portfolioId
10. Testing
