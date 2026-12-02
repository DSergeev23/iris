import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildPlan } from "../scripts/import-mvp-archive.mjs";

const screens = JSON.parse(readFileSync(new URL("../data/mvp-rehabilitation/screens.json", import.meta.url), "utf8"));
const profile = JSON.parse(readFileSync(new URL("../data/mvp-rehabilitation/department.json", import.meta.url), "utf8"));
const plan = buildPlan(screens);

test("patient text is the pinned iris_simple_mvp version", () => {
  const bytes = readFileSync(new URL("../data/mvp-rehabilitation/screens.json", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), "c8ba7e3ee1d7da21d4eb61ab6d82c53f9f6a2fbd306bee111949a0fda7abfd15");
  assert.equal(profile.source, "DSergeev23/iris_simple_mvp@dd0e81c046c94e76f671cab1d59a3c7e241e7d9e");
  assert.equal(profile.facts.length, 3);
  assert.equal(profile.emergencyBody.split("\n").length, 5);
});

function normalizedTarget(next) {
  if (/^overall_satisfaction_[1-5]$/.test(next)) return "overall_satisfaction";
  if (/^feedback_text_[1-5]$/.test(next)) return "feedback_text";
  return next;
}

test("the archive is one complete patient route with all eight videos", () => {
  assert.equal(plan.sourceScreens, 48);
  assert.equal(plan.steps.length, 47);
  assert.equal(plan.patientSteps, 42);
  assert.equal(plan.patientButtons, 94);
  assert.equal(plan.steps.reduce((count, step) => count + step.buttons.length, 0), 99);
  assert.deepEqual(plan.auxiliaryKeys, [
    "greeting_message", "call_center_schedule", "exercise_guidelines",
    "thank_you_message", "unknown_command",
  ]);
  assert.equal(plan.videos.length, 8);
  assert.equal(plan.steps.filter((step) => step.video).length, 16);
  assert.equal(plan.videos.find((video) => video.filename === "Uprajneniya.mp4")?.firstScreen, "exercise_guidelines");
  assert.equal(plan.welcomeText, screens.start_prompt.text);
});

test("every MVP button keeps its label, order and destination", () => {
  const keys = new Set(plan.steps.map((step) => step.key));
  for (const step of plan.steps) {
    const source = screens[step.key];
    const sourceButtons = source.buttons || [];
    assert.equal(step.description, source.text || "", step.key);
    assert.ok(step.buttons.length, step.key + " has no exit");
    for (const [index, button] of sourceButtons.entries()) {
      assert.equal(step.buttons[index].title, button.text, step.key + " button " + index);
      assert.equal(step.buttons[index].next, normalizedTarget(button.next), step.key + " target " + index);
      if (step.buttons[index].next !== "restart") assert.ok(keys.has(step.buttons[index].next));
    }
    if (!sourceButtons.length) {
      assert.equal(step.auxiliary, true);
      assert.equal(step.buttons[0].next, "stage_selection");
    } else {
      assert.equal(step.buttons.length, sourceButtons.length);
    }
    assert.equal(step.video, source.video || null);
  }
});
