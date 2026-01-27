# Implementation Plan: Multi-User Authentication & Shared Portfolios

**Branch:** `feature/auth`
**Worktree:** `/Volumes/Dev/workspace/investment-ai-agent-auth`

---

## Phase 1: Auth Service Scaffold

### 1.1 Create auth-service
- [ ] Scaffold NestJS app: `apps/auth-service`
- [ ] Configure port 3008
- [ ] Setup Prisma to shared `packages/database`
- [ ] Add to Docker Compose

### 1.2 Dependencies
```bash
bun add @nestjs/jwt @nestjs/passport passport passport-jwt bcrypt class-validator class-transformer
bun add -D @types/bcrypt @types/passport-jwt
```

---

## Phase 2: Database Schema

### 2.1 Update Prisma schema
- [ ] Add `passwordHash`, `isEmailVerified`, `emailVerificationToken` to User
- [ ] Create Portfolio model
- [ ] Create PortfolioMember model
- [ ] Create PasswordReset model
- [ ] Add `portfolioId` to Position, InvestmentIdea, RiskLimits

### 2.2 Migration
- [ ] Run `prisma migrate dev --name add_auth_and_portfolios`
- [ ] Run `prisma generate`

---

## Phase 3: Auth Module

### 3.1 Create modules
```
apps/auth-service/src/
├── modules/
│   ├── auth/
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── auth.module.ts
│   │   ├── strategies/
│   │   │   ├── jwt.strategy.ts
│   │   │   └── local.strategy.ts
│   │   ├── guards/
│   │   │   └── jwt.guard.ts
│   │   └── decorators/
│   │       └── current-user.decorator.ts
│   ├── users/
│   │   ├── users.controller.ts
│   │   ├── users.service.ts
│   │   └── users.module.ts
│   ├── portfolios/
│   │   ├── portfolios.controller.ts
│   │   ├── portfolios.service.ts
│   │   └── portfolios.module.ts
│   └── email/
│       ├── email.service.ts
│       └── email.module.ts
```

### 3.2 Implement auth endpoints
- [ ] POST /api/auth/register - hash password, create user, send verification email
- [ ] POST /api/auth/login - validate credentials, issue JWT cookies
- [ ] POST /api/auth/logout - clear cookies
- [ ] POST /api/auth/verify-email - verify token, set isEmailVerified=true
- [ ] POST /api/auth/forgot-password - create reset token, send email
- [ ] POST /api/auth/reset-password - validate token, update password

### 3.3 JWT Configuration
```typescript
// Access token: 15 minutes
// Refresh token: 7 days
// HTTP-only cookies
// Signed with JWT_SECRET env var
```

---

## Phase 4: Frontend Auth Pages

### 4.1 Create pages
- [ ] `apps/dashboard/src/app/login/page.tsx`
- [ ] `apps/dashboard/src/app/register/page.tsx`
- [ ] `apps/dashboard/src/app/verify-email/page.tsx`
- [ ] `apps/dashboard/src/app/forgot-password/page.tsx`
- [ ] `apps/dashboard/src/app/reset-password/page.tsx`

### 4.2 Create components
- [ ] `components/auth/LoginForm.tsx`
- [ ] `components/auth/RegisterForm.tsx`
- [ ] `components/auth/EmailVerification.tsx`
- [ ] `components/auth/ForgotPasswordForm.tsx`
- [ ] `components/auth/ResetPasswordForm.tsx`

### 4.3 API client
- [ ] Add auth API functions to `lib/api/auth.ts`
- [ ] Setup axios with cookie support
- [ ] Add auth state to context/store

---

## Phase 5: Protected Routes

### 5.1 Middleware
- [ ] Create `apps/dashboard/src/middleware.ts`
- [ ] Redirect unauthenticated users to /login
- [ ] Allow public routes (/login, /register, etc.)

### 5.2 Route updates
- [ ] Update /portfolio → /portfolio (read from JWT)
- [ ] Update /ideas → /portfolio/{id}/ideas
- [ ] Update /risk → /portfolio/{id}/risk
- [ ] Update /backtesting → /portfolio/{id}/backtesting

### 5.3 Header updates
- [ ] Add user menu (logout, settings)
- [ ] Add portfolio switcher dropdown
- [ ] Hide protected nav when not logged in

---

## Phase 6: Portfolio Module

### 6.1 Portfolio endpoints
- [ ] GET /api/portfolios - list user's portfolios
- [ ] POST /api/portfolios - create (creates default for new users)
- [ ] GET /api/portfolios/:id - get details
- [ ] PUT /api/portfolios/:id - update
- [ ] DELETE /api/portfolios/:id - delete

### 6.2 Portfolio sharing
- [ ] POST /api/portfolios/:id/members - invite user
- [ ] DELETE /api/portfolios/:id/members/:userId - remove
- [ ] PUT /api/portfolios/:id/members/:userId - update role

### 6.3 Frontend portfolio management
- [ ] Create `/settings` page
- [ ] Portfolio switcher component
- [ ] Member management UI

---

## Phase 7: Update Existing Services

### 7.1 Add auth dependency
- [ ] All services import auth module for JWT validation
- [ ] Add JWT guard to protected endpoints
- [ ] Extract `userId` and `portfolioId` from request

### 7.2 Data filtering
- [ ] Portfolio service: filter by portfolioId
- [ ] Ideas service: filter by portfolioId
- [ ] Risk service: filter by portfolioId
- [ ] Market data: no filtering (public data)

---

## Phase 8: Testing

### 8.1 Unit tests
- [ ] Auth service tests
- [ ] JWT guard tests
- [ ] Portfolio service tests

### 8.2 Integration tests
- [ ] Register → verify email → login flow
- [ ] Create portfolio → invite member → accept
- [ ] Permission checks (viewer can't trade, etc.)

### 8.3 Manual testing
- [ ] Full user registration flow
- [ ] Login/logout
- [ ] Portfolio creation and sharing
- [ ] Role-based access control

---

## Environment Variables Needed

```env
# Auth Service
JWT_SECRET=your-secret-key-here
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Email (choose one)
RESEND_API_KEY=xxx
SENDGRID_API_KEY=xxx
# Or SES config

# Frontend
NEXT_PUBLIC_API_URL=http://localhost:3008
```

---

## File Changes Summary

**New files:**
- `apps/auth-service/` - entire new service
- `apps/dashboard/src/app/login/`
- `apps/dashboard/src/app/register/`
- `apps/dashboard/src/app/verify-email/`
- `apps/dashboard/src/app/forgot-password/`
- `apps/dashboard/src/app/reset-password/`
- `apps/dashboard/src/middleware.ts`
- `apps/dashboard/src/components/auth/`
- `apps/dashboard/src/lib/api/auth.ts`

**Modified files:**
- `packages/database/prisma/schema.prisma`
- `apps/dashboard/src/app/layout.tsx`
- `apps/dashboard/src/components/Header.tsx`
- All service controllers (add JWT guards)
