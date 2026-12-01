import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Empty string = signed out in the mock backend.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e.started")) {
      sessionStorage.setItem("e2e.started", "1");
      localStorage.setItem("aba.mockUserId", "");
    }
  });
});

test("a signed-out visitor is sent to sign-in and returned afterwards", async ({ page }) => {
  await page.goto("/follow-ups?who=all");
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Ffollow-ups%3Fwho%3Dall$/);

  const email = page.getByLabel("Work email");
  await email.fill("not-an-email");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Enter a valid email address, like name@business.com.")).toBeVisible();

  await email.fill("tunde@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  await page.getByRole("button", { name: "Open the sign-in link" }).click();
  await expect(page).toHaveURL(/\/follow-ups\?who=all$/);
  await expect(page.getByRole("button", { name: "Account: Tunde Bello" })).toBeVisible();
});
