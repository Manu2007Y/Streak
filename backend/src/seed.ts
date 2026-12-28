import 'dotenv/config';
import { prisma } from './db.js';
import { hashPassword } from './auth/password.js';

async function seedAdmin() {
  const username = (process.env.ADMIN_USERNAME ?? 'admin').trim();
  const password = process.env.ADMIN_PASSWORD ?? 'admin-dev-password';
  const usernameLower = username.toLowerCase();

  const passwordHash = await hashPassword(password);

  const existing = await prisma.user.findUnique({ where: { usernameLower } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { passwordHash, role: 'ADMIN' },
    });
    console.log(`Updated admin user "${existing.username}"`);
  } else {
    await prisma.user.create({
      data: {
        username,
        usernameLower,
        passwordHash,
        role: 'ADMIN',
      },
    });
    console.log(`Created admin user "${username}"`);
  }
}

seedAdmin()
  .catch((err) => {
    console.error('Failed to seed admin:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
