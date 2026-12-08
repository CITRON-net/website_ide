import { expect, test } from "@playwright/test";

test("the production build opens the IDE page without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  await page.goto("/");

  await expect(page).toHaveTitle("Klisson IDE");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Klisson IDE" })).toBeVisible();
  await expect(page.getByText("write one C17 file and run it in this browser")).toBeVisible();
  await expect(page.getByLabel("main.c")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run" })).toBeVisible();
  expect(errors).toEqual([]);
});
