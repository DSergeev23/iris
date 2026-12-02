import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const sourceDir = path.join(root, "data/mvp-rehabilitation");
const sourceName = "iris 2.0/app";
const departmentSlug = "early-medical-rehabilitation";
const departmentName = "Реабилитация";

const stepTitles = {
  operation_question: "Планируемая операция",
  greeting_message: "Приветствие",
  stage_selection: "Выбор этапа",
  consultation_info: "Консультация травматолога",
  call_center_schedule: "Расписание колл-центра",
  preoperative_examination: "Предоперационное обследование",
  anesthesiologist_consultation: "Консультация анестезиолога",
  call_center_hours: "Часы работы КДЦ",
  anesthesiologist_documents: "Документы для анестезиолога",
  documents_required: "Документы для травматолога",
  pre_operation_materials: "Подготовка к операции",
  what_to_bring: "Что взять в больницу",
  hospitalization_notice: "Перед госпитализацией",
  traumatology_information: "В отделении травматологии",
  hospitalization_day_info: "День госпитализации",
  operation_day_info: "День операции",
  post_operation_info: "После операции",
  discharge_info: "Выписка домой",
  rehabilitation_info: "Реабилитация в ГКБ №1",
  surgery_joint_selection: "После операции: выбор сустава",
  planned_surgery_joint: "Перед операцией: выбор сустава",
  feedback_survey: "Анкета пациента",
  feedback_iris_help: "Помог ли ИРИС",
  support_feedback: "Оценка информационной поддержки",
  overall_satisfaction: "Общая оценка помощи",
  feedback_text: "Пожелание или отзыв",
  educational_video_list: "Видео для коленного сустава",
  exercise_guidelines: "Упражнения и реабилитация",
  educational_video_menu: "Видео для тазобедренного сустава",
  goodbye_message: "Завершение сценария",
  thank_you_message: "Благодарность",
  unknown_command: "Неизвестная команда",
};

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function target(next) {
  if (/^overall_satisfaction_[1-5]$/.test(next)) return "overall_satisfaction";
  if (/^feedback_text_[1-5]$/.test(next)) return "feedback_text";
  return next;
}

export function buildPlan(screens) {
  if (!screens.start_prompt?.text || !screens.operation_question || !screens.stage_selection) {
    throw new Error("The archive is missing its start screens.");
  }
  const keys = Object.keys(screens);
  const reachable = new Set();
  const pending = ["operation_question"];
  while (pending.length) {
    const key = pending.pop();
    if (reachable.has(key)) continue;
    const screen = screens[key];
    if (!screen) throw new Error("Broken MVP transition: " + key);
    reachable.add(key);
    for (const button of screen.buttons || []) {
      if (button.next !== "restart") pending.push(target(button.next));
    }
  }
  const videos = new Map();
  for (const [key, screen] of Object.entries(screens)) {
    if (screen.video && !videos.has(screen.video)) videos.set(screen.video, {
      filename: screen.video,
      title: (screen.caption || screen.video).trim(),
      description: (screen.text || "").trim(),
      firstScreen: key,
    });
  }
  const orderedKeys = ["operation_question", ...keys.filter((key) => key !== "operation_question" && key !== "start_prompt")];
  const steps = orderedKeys.map((key) => {
    const screen = screens[key];
    const auxiliary = !reachable.has(key);
    const buttons = (screen.buttons || []).map((button) => ({
      title: button.text,
      next: target(button.next),
      sourceNext: button.next,
    }));
    if (!buttons.length && auxiliary) buttons.push({
      title: "⏪ В главное меню",
      next: "stage_selection",
      sourceNext: null,
    });
    const title = (screen.caption || stepTitles[key] || key.replaceAll("_", " ")).trim();
    if (!title || title.length > 180 || (screen.text || "").length > 2000 || !buttons.length) {
      throw new Error("Invalid or empty MVP step: " + key);
    }
    for (const button of buttons) {
      if (!button.title?.trim() || button.title.length > 180) throw new Error("Empty MVP button in " + key);
      if (button.next !== "restart" && !screens[button.next]) throw new Error("Broken MVP button: " + key + " -> " + button.next);
    }
    return {
      key,
      title,
      description: screen.text || "",
      auxiliary,
      feedback: key === "feedback_text",
      video: screen.video || null,
      buttons,
    };
  });
  return {
    sourceScreens: keys.length,
    welcomeText: screens.start_prompt.text,
    steps,
    patientSteps: reachable.size,
    patientButtons: steps.filter((step) => !step.auxiliary).reduce((count, step) => count + step.buttons.length, 0),
    videos: [...videos.values()],
    auxiliaryKeys: steps.filter((step) => step.auxiliary).map((step) => step.key),
  };
}

async function loadSnapshot() {
  const manifest = JSON.parse(await readFile(path.join(sourceDir, "manifest.json"), "utf8"));
  const files = Object.keys(manifest.files);
  for (const relativePath of files) {
    const bytes = await readFile(path.join(sourceDir, relativePath));
    const expected = manifest.files[relativePath];
    if (bytes.length !== expected.bytes || hash(bytes) !== expected.sha256) {
      throw new Error("Archive asset differs from the verified snapshot: " + relativePath);
    }
  }
  const screens = JSON.parse(await readFile(path.join(sourceDir, "screens.json"), "utf8"));
  const plan = buildPlan(screens);
  const videoFiles = files.filter((name) => name.startsWith("videos/") && name.endsWith(".mp4"));
  if (plan.sourceScreens !== 48 || plan.patientSteps !== 42 || plan.patientButtons !== 94) {
    throw new Error("The patient route differs from the original MVP.");
  }
  if (plan.videos.length !== 8 || videoFiles.length !== 8 || plan.videos.some((video) => !videoFiles.includes("videos/" + video.filename))) {
    throw new Error("The video inventory differs from the original MVP.");
  }
  return { manifest, plan };
}

function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item));
}

async function applySnapshot(manifest, plan) {
  const required = ["DATABASE_URL", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error("Missing runtime configuration: " + missing.join(", "));
  const [{ PrismaClient, PublicationStatus, MediaKind, ScenarioActionKind, Prisma }, s3Module] = await Promise.all([
    import("@prisma/client"),
    import("@aws-sdk/client-s3"),
  ]);
  const { S3Client, HeadObjectCommand, PutObjectCommand, DeleteObjectCommand } = s3Module;
  const db = new PrismaClient();
  const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  const bucket = process.env.S3_BUCKET;
  const sourceHash = hash(Buffer.from(JSON.stringify(manifest.files)));
  const items = [
    ...plan.videos.map((video) => ({
      filename: video.filename,
      relativePath: "videos/" + video.filename,
      mimeType: "video/mp4",
      kind: MediaKind.VIDEO,
      status: PublicationStatus.PUBLISHED,
      title: video.title,
      description: video.description,
    })),
    {
      filename: "iris-logo.jpg",
      relativePath: "assets/iris-logo.jpg",
      mimeType: "image/jpeg",
      kind: MediaKind.IMAGE,
      status: PublicationStatus.DRAFT,
      title: "Логотип ИРИС",
      description: "",
    },
  ].map((item) => ({
    ...item,
    bytes: manifest.files[item.relativePath].bytes,
    objectKey: "archive/rehabilitation/" + item.relativePath.replace(/[^a-zA-Z0-9./-]/g, "_") + "-" + manifest.files[item.relativePath].sha256.slice(0, 16),
  }));
  async function ensureStored(item) {
    let exists = false;
    try {
      const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: item.objectKey }));
      if (head.ContentLength !== item.bytes || head.ContentType !== item.mimeType) {
        throw new Error("Stored archive file differs: " + item.filename);
      }
      exists = true;
    } catch (error) {
      const status = error?.$metadata?.httpStatusCode;
      if (status !== 404 && error?.name !== "NoSuchKey" && error?.name !== "NotFound") throw error;
    }
    if (exists) return;
    const body = await readFile(path.join(sourceDir, item.relativePath));
    await s3.send(new PutObjectCommand({
      Bucket: bucket, Key: item.objectKey, Body: body, ContentType: item.mimeType, ContentLength: body.length,
    }));
    const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: item.objectKey }));
    if (head.ContentLength !== item.bytes || head.ContentType !== item.mimeType) {
      throw new Error("Archive upload verification failed: " + item.filename);
    }
    console.log("Uploaded " + item.filename);
  }
  try {
    const priorImport = await db.auditLog.findFirst({
      where: { entityType: "department", action: "mvp_archive_replace" },
      orderBy: { createdAt: "desc" },
      select: { payload: true },
    });
    if (priorImport?.payload?.sourceHash === sourceHash) {
      const current = await db.department.findMany({
        select: {
          slug: true, name: true, status: true,
          media: { select: { storageObjectKey: true, status: true } },
          scenario: { select: { status: true, steps: { select: { actions: { select: { id: true } } } } } },
        },
      });
      const installed = current[0];
      if (current.length === 1 && installed.slug === departmentSlug && installed.name === departmentName &&
        installed.status === PublicationStatus.PUBLISHED && installed.scenario?.status === PublicationStatus.PUBLISHED &&
        installed.scenario.steps.length === plan.steps.length &&
        installed.scenario.steps.reduce((count, step) => count + step.actions.length, 0) === plan.steps.reduce((count, step) => count + step.buttons.length, 0) &&
        installed.media.length === items.length &&
        items.every((item) => installed.media.some((media) => media.storageObjectKey === item.objectKey && media.status === item.status))) {
        for (const item of items) await ensureStored(item);
        console.log("The verified MVP archive is already installed. Database unchanged.");
        return;
      }
    }
    const existing = await db.department.findMany({
      include: {
        head: true, reference: true, facts: true, media: true,
        scenario: { include: { steps: { include: { actions: true } } } },
      },
    });
    for (const item of items) await ensureStored(item);
    const mediaIds = new Map(items.map((item) => [item.filename, randomUUID()]));
    const stepIds = new Map(plan.steps.map((step) => [step.key, randomUUID()]));
    const oldKeys = existing.flatMap((department) => [
      department.head?.photoObjectKey,
      ...department.media.flatMap((media) => [media.storageObjectKey, media.posterObjectKey]),
    ]).filter(Boolean);
    await db.$transaction(async (tx) => {
      await tx.department.deleteMany({});
      const department = await tx.department.create({
        data: {
          slug: departmentSlug,
          name: departmentName,
          intro: plan.welcomeText.split("\n\n")[1]?.trim() || "",
          status: PublicationStatus.PUBLISHED,
          sortOrder: 0,
        },
      });
      await tx.mediaItem.createMany({
        data: items.map((item, sortOrder) => ({
          id: mediaIds.get(item.filename),
          departmentId: department.id,
          kind: item.kind,
          title: item.title,
          description: item.description,
          status: item.status,
          storageObjectKey: item.objectKey,
          originalFilename: item.filename,
          mimeType: item.mimeType,
          fileSizeBytes: BigInt(item.bytes),
          sortOrder,
        })),
      });
      const scenario = await tx.scenario.create({
        data: {
          departmentId: department.id,
          title: "ИРИС",
          description: "Информационный ресурс инновационного стационара ГКБ №1 им. Н.И. Пирогова.",
          welcomeText: plan.welcomeText,
          emergencyTitle: "Позовите медицинскую сестру",
          emergencyBody: "Если у Вас появилась боль, нажмите незамедлительно кнопку вызова, расположенную в изголовье кровати для вызова медицинской сестры.",
          status: PublicationStatus.PUBLISHED,
        },
      });
      await tx.scenarioStep.createMany({
        data: plan.steps.map((step, sortOrder) => ({
          id: stepIds.get(step.key),
          scenarioId: scenario.id,
          title: step.title,
          description: step.description,
          sourceKey: step.key,
          isAuxiliary: step.auxiliary,
          isFeedback: step.feedback,
          videoMediaId: step.video ? mediaIds.get(step.video) : null,
          sortOrder,
        })),
      });
      await tx.scenarioAction.createMany({
        data: plan.steps.flatMap((step) => step.buttons.map((button, sortOrder) => ({
          stepId: stepIds.get(step.key),
          title: button.title,
          body: "",
          actionLabel: button.title,
          kind: button.next === "restart" ? ScenarioActionKind.RESTART : ScenarioActionKind.STEP,
          targetStepId: button.next === "restart" ? null : stepIds.get(button.next),
          sortOrder,
        }))),
      });
      await tx.auditLog.create({
        data: {
          entityType: "department",
          entityId: department.id,
          action: "mvp_archive_replace",
          payload: {
            source: sourceName,
            sourceHash,
            screens: plan.sourceScreens,
            patientSteps: plan.patientSteps,
            patientButtons: plan.patientButtons,
            mediaObjectKeys: items.map((item) => item.objectKey),
            previousDepartments: jsonSafe(existing),
          },
        },
      });
    }, { timeout: 60_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    const actual = await db.department.findMany({
      include: { media: true, scenario: { include: { steps: { include: { actions: true } } } } },
    });
    const steps = actual[0]?.scenario?.steps || [];
    if (actual.length !== 1 || steps.length !== plan.steps.length || steps.some((step) => !step.actions.length) ||
      actual[0].media.filter((item) => item.kind === MediaKind.VIDEO).length !== 8) {
      throw new Error("Post-import verification failed. Review the audit event before retrying.");
    }
    const newKeys = new Set(items.map((item) => item.objectKey));
    const staleKeys = [...new Set(oldKeys)].filter((key) => !newKeys.has(key));
    for (const key of staleKeys) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      } catch (error) {
        console.error("Could not remove an old S3 object; its key is recorded in the import audit event.");
      }
    }
    console.log("Imported one rehabilitation department, " + steps.length + " screens, " +
      steps.reduce((count, step) => count + step.actions.length, 0) + " buttons, eight videos and one logo.");
  } finally {
    s3.destroy();
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const mode = process.argv[2] || "--check";
  if (!["--check", "--apply"].includes(mode) || process.argv.length > 3) {
    throw new Error("Usage: node scripts/import-mvp-archive.mjs [--check|--apply]");
  }
  const { manifest, plan } = await loadSnapshot();
  console.log("Verified " + plan.sourceScreens + " source screens, " + plan.patientSteps +
    " patient steps, " + plan.patientButtons + " source buttons, " + plan.videos.length + " unique videos.");
  console.log("Auxiliary source screens: " + plan.auxiliaryKeys.join(", "));
  if (mode === "--apply") await applySnapshot(manifest, plan);
}
