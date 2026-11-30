import { Prisma, PublicationStatus, ScenarioActionKind } from "@prisma/client";

export type ScenarioReader = Pick<Prisma.TransactionClient, "scenario">;

export async function scenarioPublicationReadiness(scenarioId: string, client: ScenarioReader) {
  const scenario = await client.scenario.findUniqueOrThrow({
    where: { id: scenarioId },
    select: { steps: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true, isAuxiliary: true, videoMediaId: true, videoMedia: { select: { status: true } }, actions: { select: { kind: true, targetStepId: true, targetMedia: { select: { status: true } } } } } } },
  });
  const primarySteps = scenario.steps.filter((step) => !step.isAuxiliary);
  if (!primarySteps.length) return "добавьте хотя бы один основной этап";
  if (primarySteps.some((step) => !step.actions.length)) return "добавьте хотя бы одну кнопку в каждый основной этап";
  if (scenario.steps.some((step) => step.videoMediaId && step.videoMedia?.status !== PublicationStatus.PUBLISHED)) {
    return "опубликуйте все видео, выбранные для этапов сценария";
  }
  if (scenario.steps.some((step) => step.actions.some((action) => action.kind === ScenarioActionKind.MEDIA && action.targetMedia?.status !== PublicationStatus.PUBLISHED))) {
    return "опубликуйте все материалы, выбранные для кнопок сценария";
  }

  const stepsById = new Map(scenario.steps.map((step) => [step.id, step]));
  const reachableStepIds = new Set([primarySteps[0].id]);
  const pendingStepIds = [primarySteps[0].id];
  while (pendingStepIds.length) {
    const step = stepsById.get(pendingStepIds.pop()!);
    if (!step) continue;
    for (const action of step.actions) {
      if (action.kind !== ScenarioActionKind.STEP) continue;
      if (!action.targetStepId || !stepsById.has(action.targetStepId)) return "проверьте переходы между этапами";
      if (!reachableStepIds.has(action.targetStepId)) {
        reachableStepIds.add(action.targetStepId);
        pendingStepIds.push(action.targetStepId);
      }
    }
  }

  const unreachableSteps = primarySteps.filter((step) => !reachableStepIds.has(step.id)).map((step) => step.title);
  return unreachableSteps.length ? `свяжите со стартовым этапом: ${unreachableSteps.join(", ")}` : null;
}
