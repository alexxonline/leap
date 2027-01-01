import { createNodeDb } from './node';
import { badges, missionTemplates, missions, users } from './schema';

const db = createNodeDb();
const now = Date.now();

const existing = await db.select().from(users).limit(1);
if (existing.length > 0) {
  console.log('Database already has users, skipping seed');
  process.exit(0);
}

const [admin, ana, bruno] = await db
  .insert(users)
  .values([
    { email: 'admin@leap.dev', name: 'Admin', role: 'admin', createdAt: now },
    { email: 'ana@leap.dev', name: 'Ana', role: 'user', createdAt: now },
    { email: 'bruno@leap.dev', name: 'Bruno', role: 'user', createdAt: now },
  ])
  .returning();

const [bookworm, strong] = await db
  .insert(badges)
  .values([
    { name: 'Bookworm', emoji: '📚', color: '#3a7bd5', prize: 'A book of your choice', maxHeld: 2, points: 500, createdBy: admin!.id, createdAt: now },
    { name: 'Strong week', emoji: '💪', color: '#e8b93a', prize: 'A smoothie', maxHeld: 3, points: 100, createdBy: admin!.id, createdAt: now },
  ])
  .returning();

const [reading, gym, course] = await db
  .insert(missionTemplates)
  .values([
    { description: 'Read for 30 minutes', targetCount: 17, period: 'monthly', points: 10, bonusPoints: 100, badgeId: bookworm!.id, createdBy: admin!.id, createdAt: now },
    { description: 'Go to the gym', targetCount: 3, period: 'weekly', proofType: 'image', points: 20, bonusPoints: 50, badgeId: strong!.id, createdBy: admin!.id, createdAt: now },
    { description: 'Finish the onboarding course', targetCount: 1, period: 'once', proofType: 'link', points: 200, createdBy: admin!.id, createdAt: now },
  ])
  .returning();

await db.insert(missions).values([
  { templateId: reading!.id, userId: ana!.id, assignedBy: admin!.id, createdAt: now },
  { templateId: gym!.id, userId: ana!.id, assignedBy: admin!.id, createdAt: now },
  { templateId: course!.id, userId: bruno!.id, assignedBy: admin!.id, createdAt: now },
]);

console.log('Seeded 3 users, 2 badges, 3 templates, 3 missions');
