import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Empty string = signed out in the mock backend (only on the first page load).
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e.started")) {
      sessionStorage.setItem("e2e.started", "1");
      localStorage.setItem("aba.mockUserId", "");
    }
  });
});

test("a signed-out visitor signs in with email and password and lands where they were going", async ({ page }) => {
  await page.goto("/follow-ups?who=all");
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Ffollow-ups%3Fwho%3Dall$/);

  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password", { exact: true });
  await email.fill("not-an-email");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a valid email address, like name@business.com.")).toBeVisible();

  await email.fill("tunde@example.com");
  await password.fill("wrong-password1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();

  await password.fill("skillboost1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/follow-ups\?who=all$/);
  await expect(page.getByRole("button", { name: "Account: Tunde Bello" })).toBeVisible();
});
