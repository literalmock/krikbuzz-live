import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkAccessibility, expectNoSidewaysScroll, signUp } from "./helpers.ts";

/** A browser whose speech recognition hears what the test tells it to. */
declare global {
  interface Window {
    hear: (text: string) => void;
    failWith: (error: string) => void;
    said: string[];
    finishSpeaking: () => void;
  }
}

test("a fan asks by voice, and hears the answer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult?: (event: object) => void;
      onerror?: (event: object) => void;
      onend?: () => void;
      start() {
        window.hear = (text) => this.onresult?.({ results: [[{ transcript: text }]] });
        window.failWith = (error) => {
          this.onerror?.({ error });
          this.onend?.();
        };
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    Object.assign(window, {
      SpeechRecognition: FakeRecognition,
      webkitSpeechRecognition: FakeRecognition,
      said: [],
    });
    speechSynthesis.cancel = () => {};
    speechSynthesis.speak = (utterance) => {
      if (utterance.text) window.said.push(utterance.text);
      window.finishSpeaking = () => utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    };
  });
  await page.goto("/#ask");
  await page.getByRole("link", { name: "Log in to ask" }).click();
  await signUp(page, `Fan ${randomUUID().slice(0, 8)}`);

  const box = page.getByLabel("Your question");
  const microphone = page.getByRole("button", { name: "Ask by voice" });
  await microphone.click();
  const stop = page.getByRole("button", { name: "Stop listening" });
  await expect(stop).toBeVisible();
  await checkAccessibility(page);
  await page.evaluate(() => window.hear("Top"));
  await expect(box).toHaveValue("Top");
  await page.evaluate(() => window.hear("Top scorer?"));
  await stop.click();

  const answer = page.getByRole("article").first();
  await expect(answer).toContainText("Top scorer?");
  await expect(page.getByRole("button", { name: "Stop reading out" })).toBeVisible();
  const said = await page.evaluate(() => window.said);
  expect(said).toHaveLength(1);
  await expect(answer.locator("p")).toHaveText(said[0] ?? "");
  await page.evaluate(() => window.finishSpeaking());
  await expect(microphone).toBeVisible();
  await expectNoSidewaysScroll(page);

  // A typed question is not read out.
  await box.fill("Last wicket?");
  await box.press("Enter");
  await expect(answer).toContainText("Last wicket?");
  expect(await page.evaluate(() => window.said.length)).toBe(1);

  await microphone.click();
  await page.evaluate(() => window.failWith("not-allowed"));
  await expect(page.getByRole("alert")).toContainText("The microphone is blocked.");
  await expect(microphone).toBeEnabled();
  await expect(page.getByRole("article")).toHaveCount(2);
});

test("without speech recognition, a note takes the place of the microphone", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined });
  });
  await page.goto("/#ask");
  await page.getByRole("link", { name: "Log in to ask" }).click();
  await signUp(page, `Fan ${randomUUID().slice(0, 8)}`);
  await expect(page.getByLabel("Your question")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask by voice" })).toHaveCount(0);
  await expect(page.getByText("This browser cannot turn speech into text.")).toBeVisible();
  await checkAccessibility(page);
  await expectNoSidewaysScroll(page);
});
