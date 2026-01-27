import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Creating dev user for mock authentication...");

  const devUserId = "dev-user-id";

  // Check if user exists
  const existing = await prisma.user.findUnique({
    where: { id: devUserId },
  });

  if (existing) {
    console.log("Dev user already exists:", existing);
  } else {
    const user = await prisma.user.create({
      data: { id: devUserId, email: "dev@example.com" },
    });
    console.log("Created dev user:", user);
  }

  // Also create a portfolio for this user
  const existingPortfolio = await prisma.portfolio.findFirst({
    where: { ownerId: devUserId, name: "Dev Portfolio" },
  });

  if (!existingPortfolio) {
    const portfolio = await prisma.portfolio.create({
      data: {
        name: "Dev Portfolio",
        description: "Development portfolio for testing",
        ownerId: devUserId,
        isDefault: true,
      },
    });
    console.log("Created dev portfolio:", portfolio);
  } else {
    console.log("Dev portfolio already exists:", existingPortfolio);
  }
}

main()
  .catch((e) => {
    console.error("Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
