import { expect, test } from "@playwright/test";
import { signIn, trackProblems } from "./helpers";

const ROLES = [
  { email: "admin@example.com", home: "/admin/dashboard", heading: "Dashboard", role: "Admin", sees: ["Settings"], hidden: [] },
  { email: "staff@example.com", home: "/staff/dashboard", heading: "Dashboard", role: "Staff", sees: ["Students"], hidden: ["Settings"] },
  { email: "landlord@example.com", home: "/landlord/dashboard", heading: "Dashboard", role: "Landlord", sees: ["Agreements"], hidden: ["Students", "Settings"] },
  { email: "student@example.com", home: "/student/dashboard", heading: /Welcome/, role: "Student", sees: ["Find accommodation"], hidden: ["Students", "Settings"] },
  { email: "cleaner@example.com", home: "/cleaner/tasks", heading: "My tasks", role: "Cleaner", sees: ["History"], hidden: ["Students", "Settings"] },
];

for (const r of ROLES) {
  test(`${r.role} signs in, gets the right home and navigation, with no CSP or console errors`, async ({ page }) => {
    const problems = trackProblems(page);
    await signIn(page, r.email);
    await expect(page).toHaveURL(new RegExp(`${r.home}$`));
    await expect(page.getByRole("heading", { level: 1, name: r.heading })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const label of r.sees) await expect(nav.getByRole("link", { name: label })).toBeVisible();
    for (const label of r.hidden) await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
    expect(problems).toEqual([]);
  });
}

const PAGES: Record<string, string[]> = {
  "admin@example.com": ["students", "students/new", "applications", "properties", "properties/new", "rooms", "landlords", "landlords/new", "allocations", "allocations/new", "contracts", "rent", "payments", "cleaning", "cleaning/new", "maintenance", "maintenance/new", "documents", "reports", "notifications", "settings", "settings/users", "settings/invitations", "settings/roles", "settings/integrations", "settings/audit", "search?q=Berlin"].map((p) => `/admin/${p}`),
  "landlord@example.com": ["dashboard", "properties", "agreements", "finance", "maintenance", "documents", "notifications"].map((p) => `/landlord/${p}`),
  "student@example.com": ["dashboard", "accommodation", "applications", "applications/new", "agreement", "payments", "maintenance", "maintenance/new", "documents", "notifications", "profile"].map((p) => `/student/${p}`),
  "cleaner@example.com": ["tasks", "history", "notifications"].map((p) => `/cleaner/${p}`),
};

for (const [email, paths] of Object.entries(PAGES)) {
  test(`every page loads for ${email}`, async ({ page }) => {
    const problems = trackProblems(page);
    await signIn(page, email);
    for (const path of paths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
      await expect(page.getByText("Something went wrong"), path).toHaveCount(0);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
}

test("staff see the same detail screens under their own URLs", async ({ page }) => {
  await signIn(page, "staff@example.com");
  await page.goto("/staff/properties");
  await page.getByRole("link", { name: "Spree Campus House" }).click();
  await expect(page).toHaveURL(/\/staff\/properties\/.+/);
  await expect(page.getByRole("heading", { name: "Rooms and beds" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Isar Residence" })).toHaveCount(0);
});

test("the header menus navigate", async ({ page }) => {
  await signIn(page, "admin@example.com");
  await page.getByRole("button", { name: "New" }).click();
  await page.getByRole("menuitem", { name: "Add property" }).click();
  await expect(page).toHaveURL(/\/admin\/properties\/new$/);
  await page.getByRole("button", { name: /Admin$/ }).click();
  await page.getByRole("menuitem", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
});

test("the mobile menu opens and navigates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, "admin@example.com");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Students" }).click();
  await expect(page).toHaveURL(/\/admin\/students/);
  await expect(page.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
