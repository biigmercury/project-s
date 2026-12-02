import { expect, test } from "@playwright/test";

// A fresh browser has no stored mock user, so the mock signs in as Amara
// (owner of Skillboost). Mock data resets on every page load.

test("take over a handed-off conversation, reply, then resume auto-reply", async ({ page }) => {
  await page.goto("/dashboard");

  const card = page.getByRole("link", { name: /Ifeoma Nwosu/ });
  await expect(card).toContainText("Needs a person");
  await card.click();

  await expect(page).toHaveURL(/\/conversations\/conv_ifeoma$/);
  await expect(page.getByRole("heading", { level: 1, name: "Ifeoma Nwosu" })).toBeVisible();
  await expect(page.getByText("Auto-reply paused: this conversation needs a person")).toBeVisible();
  await expect(page.getByText("This conversation is waiting for a person. Take over to reply.")).toBeVisible();
  // The founder's reply went out exactly as written (WhatsApp *bold* rendered).
  await expect(page.getByRole("link", { name: "https://skillboostafrica.com/data" })).toBeVisible();

  // Take over from the locked reply box (the banner has the same button).
  await page.getByRole("region", { name: "Chat" }).getByRole("button", { name: "Take over", exact: true }).last().click();
  await expect(page.getByText("You're handling this conversation")).toBeVisible();

  const reply = "Thanks Ifeoma, we've confirmed your payment. Your spot is reserved.";
  await page.getByPlaceholder("Write a reply…").fill(reply);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText(reply)).toBeVisible();
  await expect(page.getByPlaceholder("Write a reply…")).toHaveValue("");

  await page.getByRole("button", { name: "Resume auto-reply" }).click();
  const dialog = page.getByRole("dialog", { name: "Resume auto-reply?" });
  await dialog.getByRole("button", { name: "Resume auto-reply" }).click();

  await expect(page.getByText("Auto-reply is on", { exact: true })).toBeVisible();
  await expect(page.getByText("Auto-reply is on. Take over to reply yourself.")).toBeVisible();
});
