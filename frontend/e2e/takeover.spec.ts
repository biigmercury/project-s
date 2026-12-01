import { expect, test } from "@playwright/test";

// A fresh browser has no stored mock user, so the mock signs in as Amara
// (Owner of Glow Skincare Lagos). Mock data resets on every page load.

test("take over a handed-off conversation, reply, then resume the AI", async ({ page }) => {
  await page.goto("/dashboard");

  const card = page.getByRole("link", { name: /Ifeoma Nwosu/ });
  await expect(card).toContainText("Needs a person");
  await card.click();

  await expect(page).toHaveURL(/\/conversations\/conv_ifeoma$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ifeoma Nwosu" })).toBeVisible();
  await expect(page.getByText("AI paused: this conversation needs a person")).toBeVisible();
  await expect(page.getByText("This conversation is waiting for a person. Take over to reply.")).toBeVisible();

  // Take over from the locked reply box (the banner has the same button).
  await page.getByRole("region", { name: "Chat" }).getByRole("button", { name: "Take over", exact: true }).last().click();
  await expect(page.getByText("You're handling this conversation")).toBeVisible();

  const reply = "Yes, you can pay half now and the rest on delivery.";
  await page.getByPlaceholder("Write a reply…").fill(reply);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText(reply)).toBeVisible();
  await expect(page.getByPlaceholder("Write a reply…")).toHaveValue("");

  await page.getByRole("button", { name: "Resume AI" }).click();
  const dialog = page.getByRole("dialog", { name: "Resume AI replies?" });
  await dialog.getByRole("button", { name: "Resume AI" }).click();

  await expect(page.getByText("AI is replying automatically", { exact: true })).toBeVisible();
  await expect(page.getByText(/Resumed by you/)).toBeVisible();
  await expect(page.getByText("The AI is replying automatically. Take over to reply yourself.")).toBeVisible();
});
