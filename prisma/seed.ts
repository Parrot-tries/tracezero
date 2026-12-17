import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import { prisma } from '../packages/database/src/index';
import {
  defaultProjectSettings,
  parseHttpUrl,
  serializeProjectSettings,
  validateJourney,
} from '../packages/journey-schema/src/index';

/**
 * Seed script — idempotent.
 *
 * Creates the demo account and the demo project with seven journeys loaded from
 * examples/journeys. These are fixtures: the executions that appear on the
 * dashboard are produced only by the real worker when a journey is run.
 */

const DEMO_USER_EMAIL = 'demo@tracezero.dev';
const DEMO_USER_PASSWORD = 'tracezero-demo';
const DEMO_PROJECT_ID = 'demo-project-store';

interface SeedJourney {
  file: string;
  id: string;
  intentionalFailure: boolean;
}

const SEED_JOURNEYS: SeedJourney[] = [
  { file: 'homepage-navigation.json', id: 'demo-journey-homepage-navigation', intentionalFailure: false },
  { file: 'product-discovery.json', id: 'demo-journey-product-discovery', intentionalFailure: false },
  { file: 'add-to-cart.json', id: 'demo-journey-add-to-cart', intentionalFailure: false },
  { file: 'form-validation.json', id: 'demo-journey-form-validation', intentionalFailure: false },
  { file: 'complete-checkout.json', id: 'demo-journey-complete-checkout', intentionalFailure: false },
  {
    file: 'expected-fail-missing-element.json',
    id: 'demo-journey-expected-fail-missing-element',
    intentionalFailure: true,
  },
  {
    file: 'expected-fail-wrong-total.json',
    id: 'demo-journey-expected-fail-wrong-total',
    intentionalFailure: true,
  },
];

async function main(): Promise<void> {
  const repoRoot = resolve(__dirname, '..');
  const demoBaseUrl = process.env.DEMO_APP_URL || 'http://localhost:3001';
  const parsedBase = parseHttpUrl(demoBaseUrl);
  if (parsedBase.error) throw new Error(`DEMO_APP_URL is invalid: ${parsedBase.error.reason}`);

  const passwordHash = bcrypt.hashSync(DEMO_USER_PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { email: DEMO_USER_EMAIL },
    create: { email: DEMO_USER_EMAIL, name: 'Demo Engineer', passwordHash },
    update: { name: 'Demo Engineer' },
  });

  const project = await prisma.project.upsert({
    where: { id: DEMO_PROJECT_ID },
    create: {
      id: DEMO_PROJECT_ID,
      ownerId: user.id,
      name: 'Fieldwork Supply (Demo Store)',
      description:
        'Demo data. The sample e-commerce store shipped in apps/demo. Start it on port 3001, then run the seven demo journeys to produce real execution evidence.',
      baseUrl: demoBaseUrl,
      isDemo: true,
    },
    update: {
      ownerId: user.id,
      name: 'Fieldwork Supply (Demo Store)',
      description:
        'Demo data. The sample e-commerce store shipped in apps/demo. Start it on port 3001, then run the seven demo journeys to produce real execution evidence.',
      baseUrl: demoBaseUrl,
      isDemo: true,
    },
  });

  const settings = defaultProjectSettings();
  // The project baseUrl origin is always authorized by resolveExecutionConfig.
  // Extra origins stay empty unless the user adds them in project settings.
  await prisma.setting.upsert({
    where: { projectId: project.id },
    create: { projectId: project.id, configuration: serializeProjectSettings(settings) },
    update: { configuration: serializeProjectSettings(settings) },
  });

  let createdOrUpdated = 0;
  for (const seedItem of SEED_JOURNEYS) {
    const filePath = resolve(repoRoot, 'examples', 'journeys', seedItem.file);
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as unknown;
    const result = validateJourney(raw);
    if (!result.ok) {
      throw new Error(
        `Seed journey ${seedItem.file} is invalid:\n${result.errors.map((e) => `  ${e.path}: ${e.message}`).join('\n')}`,
      );
    }
    const journey = result.journey;
    const definition = JSON.stringify(journey);
    await prisma.journey.upsert({
      where: { id: seedItem.id },
      create: {
        id: seedItem.id,
        projectId: project.id,
        name: journey.name,
        description: journey.description ?? '',
        definition,
        status: 'ACTIVE',
        isIntentionalFailure: seedItem.intentionalFailure,
      },
      update: {
        projectId: project.id,
        name: journey.name,
        description: journey.description ?? '',
        definition,
        isIntentionalFailure: seedItem.intentionalFailure,
      },
    });
    createdOrUpdated += 1;
  }

  console.log('TRACEZERO seed complete (demo data):');
  console.log(`  user:    ${DEMO_USER_EMAIL} / ${DEMO_USER_PASSWORD}`);
  console.log(`  project: ${project.name} (${project.id}) -> ${project.baseUrl}`);
  console.log(`  journeys: ${createdOrUpdated} (5 expected to pass, 2 intentionally failing)`);
  console.log('  No executions are seeded. Runs create real evidence.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
