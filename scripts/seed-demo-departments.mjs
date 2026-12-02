import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { demoDepartments } from "../data/demo-departments.mjs";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const imageDir = path.join(root, "data/demo-departments");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function validateDemoDepartments(departments) {
  if (departments.length !== 2 || new Set(departments.map((item) => item.slug)).size !== 2) throw new Error("Expected two distinct demo departments.");
  return departments.map((department) => {
    if (!department.slug || !department.name || !department.intro || !department.head?.photo || !department.referenceDescription || department.facts?.length !== 3 || !department.scenario?.welcomeText || !department.scenario?.emergencyBody) {
      throw new Error(`Incomplete department: ${department.slug}`);
    }
    const steps = department.scenario.steps;
    if (!steps.length || steps[0].key !== "start" || steps.length > 24) throw new Error(`Unexpected step count: ${department.slug}`);
    const keys = new Set(steps.map((item) => item.key));
    if (keys.size !== steps.length) throw new Error(`Duplicate step key: ${department.slug}`);
    let buttons = 0;
    for (const step of steps) {
      if (!step.title?.trim() || !step.description?.trim() || !step.buttons?.length || step.title.length > 180 || step.description.length > 2000) throw new Error(`Incomplete step: ${department.slug}/${step.key}`);
      for (const [label, target] of step.buttons) {
        if (!label?.trim() || label.length > 180 || (!keys.has(target) && target !== "emergency" && target !== "restart")) throw new Error(`Broken button: ${department.slug}/${step.key} -> ${target}`);
        buttons++;
      }
    }
    const reached = new Set(["start"]);
    const queue = ["start"];
    while (queue.length) {
      const current = queue.shift();
      const step = steps.find((item) => item.key === current);
      for (const [, target] of step.buttons) {
        if (keys.has(target) && !reached.has(target)) { reached.add(target); queue.push(target); }
      }
    }
    if (reached.size !== steps.length) throw new Error(`Unreachable screen in ${department.slug}: ${steps.filter((item) => !reached.has(item.key)).map((item) => item.key).join(", ")}`);
    return { department: department.name, screens: steps.length, buttons };
  });
}

async function loadPhotos() {
  return Promise.all(demoDepartments.map(async (department) => {
    const bytes = await readFile(path.join(imageDir, department.head.photo));
    if (bytes.length < 10_000 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error(`Invalid PNG: ${department.head.photo}`);
    return { slug: department.slug, bytes, key: `demo/heads/${department.slug}/${sha(bytes).slice(0, 16)}.png` };
  }));
}

function matchesSeed(actual, source, photoKey) {
  if (!actual || actual.name !== source.name || actual.intro !== source.intro || actual.sortOrder !== source.sortOrder || actual.status !== "PUBLISHED") return false;
  const head = actual.head;
  if (!head || head.firstName !== source.head.firstName || head.middleName !== source.head.middleName || head.lastName !== source.head.lastName || head.roleTitle !== source.head.roleTitle || head.biography !== source.head.biography || head.photoObjectKey !== photoKey || head.photoAlt !== source.head.photoAlt) return false;
  if (actual.reference?.title !== source.referenceTitle || actual.reference.description !== source.referenceDescription) return false;
  if (actual.facts.length !== source.facts.length || actual.facts.some((fact) => { const expected = source.facts[fact.sortOrder]; return !expected || fact.iconKey !== expected.iconKey || fact.title !== expected.title || fact.body !== expected.body; })) return false;
  const scenario = actual.scenario;
  if (!scenario || scenario.title !== source.scenario.title || scenario.description !== source.scenario.description || scenario.welcomeText !== source.scenario.welcomeText || scenario.emergencyTitle !== source.scenario.emergencyTitle || scenario.emergencyBody !== source.scenario.emergencyBody || scenario.status !== "PUBLISHED" || scenario.steps.length !== source.scenario.steps.length || actual.media.length) return false;
  const byKey = new Map(scenario.steps.map((item) => [item.sourceKey, item]));
  return source.scenario.steps.every((expected, sortOrder) => {
    const step = byKey.get(expected.key);
    if (!step || step.sortOrder !== sortOrder || step.title !== expected.title || step.description !== expected.description || step.isAuxiliary || step.isFeedback || step.videoMediaId || step.actions.length !== expected.buttons.length) return false;
    const actions = [...step.actions].sort((a, b) => a.sortOrder - b.sortOrder);
    return expected.buttons.every(([label, target], index) => {
      const action = actions[index];
      return action.sortOrder === index && action.title === label && action.actionLabel === label && !action.body && action.kind === (target === "emergency" ? "EMERGENCY" : target === "restart" ? "RESTART" : "STEP") && action.targetStepId === (byKey.get(target)?.id ?? null) && !action.targetMediaId;
    });
  });
}

async function apply(photos) {
  const required = ["DATABASE_URL", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error("Missing runtime configuration: " + missing.join(", "));
  const [{ PrismaClient, Prisma }, { S3Client, HeadObjectCommand, PutObjectCommand }] = await Promise.all([import("@prisma/client"), import("@aws-sdk/client-s3")]);
  const db = new PrismaClient();
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
    forcePathStyle: true, requestChecksumCalculation: "WHEN_REQUIRED",
  });
  try {
    const existing = await db.department.findMany({ where: { slug: { in: demoDepartments.map((item) => item.slug) } }, include: {
      head: true, reference: true, facts: true, media: true,
      scenario: { include: { steps: { include: { actions: true } } } },
    } });
    const bySlug = new Map(existing.map((item) => [item.slug, item]));
    for (const source of demoDepartments) {
      const current = bySlug.get(source.slug);
      if (current && !matchesSeed(current, source, photos.find((photo) => photo.slug === source.slug).key)) {
        throw new Error(`Existing ${source.slug} differs from the demo seed; no records changed.`);
      }
    }
    const pending = demoDepartments.filter((item) => !bySlug.has(item.slug));
    for (const source of demoDepartments) {
      const photo = photos.find((item) => item.slug === source.slug);
      let exists = false;
      try {
        const head = await s3.send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: photo.key }));
        if (head.ContentLength !== photo.bytes.length || head.ContentType !== "image/png") throw new Error(`Stored image differs: ${source.slug}`);
        exists = true;
      } catch (error) {
        if (error?.$metadata?.httpStatusCode !== 404 && error?.name !== "NoSuchKey" && error?.name !== "NotFound") throw error;
      }
      if (!exists) await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: photo.key, Body: photo.bytes, ContentType: "image/png", ContentLength: photo.bytes.length }));
      const head = await s3.send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: photo.key }));
      if (head.ContentLength !== photo.bytes.length || head.ContentType !== "image/png") throw new Error(`Image upload verification failed: ${source.slug}`);
    }
    if (!pending.length) { console.log("Both demo departments are already installed. Database unchanged."); return; }
    await db.$transaction(async (tx) => {
      for (const source of pending) {
        const photo = photos.find((item) => item.slug === source.slug);
        const department = await tx.department.create({ data: {
          slug: source.slug, name: source.name, intro: source.intro, sortOrder: source.sortOrder, status: "PUBLISHED",
        } });
        await tx.departmentHead.create({ data: {
          departmentId: department.id, firstName: source.head.firstName, middleName: source.head.middleName,
          lastName: source.head.lastName, roleTitle: source.head.roleTitle, biography: source.head.biography,
          photoObjectKey: photo.key, photoAlt: source.head.photoAlt,
        } });
        await tx.departmentReferenceSection.create({ data: { departmentId: department.id, title: source.referenceTitle, description: source.referenceDescription } });
        await tx.departmentFact.createMany({ data: source.facts.map((fact, sortOrder) => ({ departmentId: department.id, sortOrder, ...fact })) });
        const scenario = await tx.scenario.create({ data: {
          departmentId: department.id, title: source.scenario.title, description: source.scenario.description,
          welcomeText: source.scenario.welcomeText, emergencyTitle: source.scenario.emergencyTitle,
          emergencyBody: source.scenario.emergencyBody, status: "PUBLISHED",
        } });
        const ids = new Map(source.scenario.steps.map((step) => [step.key, randomUUID()]));
        await tx.scenarioStep.createMany({ data: source.scenario.steps.map((step, sortOrder) => ({
          id: ids.get(step.key), scenarioId: scenario.id, sourceKey: step.key, title: step.title,
          description: step.description, sortOrder,
        })) });
        await tx.scenarioAction.createMany({ data: source.scenario.steps.flatMap((step) => step.buttons.map(([label, target], sortOrder) => ({
          stepId: ids.get(step.key), title: label, actionLabel: label, sortOrder,
          kind: target === "emergency" ? "EMERGENCY" : target === "restart" ? "RESTART" : "STEP",
          targetStepId: ids.get(target) ?? null,
        }))) });
        await tx.auditLog.create({ data: { entityType: "department", entityId: department.id, action: "demo_department_seed", payload: {
          slug: source.slug, contentHash: sha(Buffer.from(JSON.stringify(source))), photoObjectKey: photo.key,
          screens: source.scenario.steps.length, buttons: source.scenario.steps.reduce((n, step) => n + step.buttons.length, 0),
        } } });
      }
    }, { timeout: 60_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    const installed = await db.department.findMany({ where: { slug: { in: pending.map((item) => item.slug) } }, include: {
      head: true, reference: true, facts: true, media: true,
      scenario: { include: { steps: { include: { actions: true } } } },
    } });
    for (const source of pending) {
      if (!matchesSeed(installed.find((item) => item.slug === source.slug), source, photos.find((item) => item.slug === source.slug).key)) throw new Error(`Post-import verification failed: ${source.slug}`);
      console.log(`Published ${source.name}: ${source.scenario.steps.length} screens, ${source.scenario.steps.reduce((n, step) => n + step.buttons.length, 0)} buttons, head photo. No video.`);
    }
  } finally {
    s3.destroy();
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const mode = process.argv[2] || "--check";
  if (!["--check", "--apply"].includes(mode) || process.argv.length > 3) throw new Error("Usage: node scripts/seed-demo-departments.mjs [--check|--apply]");
  const summary = validateDemoDepartments(demoDepartments);
  const photos = await loadPhotos();
  for (const item of summary) console.log(`${item.department}: ${item.screens} screens, ${item.buttons} buttons.`);
  if (mode === "--apply") await apply(photos);
}
