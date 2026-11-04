import { expect, test } from "@playwright/test";
import { lastToken, PASSWORD, PNG, signIn, signOut, toast, trackProblems } from "./helpers";

const student = { name: "Test Journey", email: `journey-${Date.now()}@example.com`, password: "journey-password-1" };

const iso = (months: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

test("registration to paid rent: the complete student journey", async ({ page }) => {
  const problems = trackProblems(page);

  await test.step("staff invites the student, who accepts the single-use link", async () => {
    await signIn(page, "staff@example.com", PASSWORD);
    await page.goto("/staff/students/new");
    await page.getByLabel(/^Full name/).fill(student.name);
    await page.getByLabel(/^Email/).fill(student.email);
    await page.getByRole("button", { name: "Register student" }).click();
    await page.waitForURL(/\/staff\/students\/(?!new)[^/]+$/);
    await expect(page.getByRole("heading", { name: "Invitation" })).toBeVisible();
    await signOut(page);

    const link = lastToken(student.email);
    expect(link).toMatch(/^\/invite\?token=/);
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Set up your account" })).toBeVisible();
    await expect(page.getByText(student.email)).toBeVisible();
    await page.getByLabel(/^Choose a password/).fill(student.password);
    await page.getByLabel(/^Confirm password/).fill(student.password);
    await page.getByRole("button", { name: "Create my account" }).click();
    await page.waitForURL(/\/student\/dashboard$/);

    await signOut(page);
    await page.goto(link);
    await expect(page.getByText("This invitation has already been used.")).toBeVisible();
    await signIn(page, student.email, student.password);
  });

  await test.step("student browses and applies", async () => {
    await page.goto("/student/accommodation");
    await page.getByRole("link", { name: /Spree Campus House/ }).click();
    await page.getByRole("link", { name: "Apply" }).click();
    // Starting this month means rent is due now, whatever today's date is.
    await page.getByLabel("Move-in date").fill(iso(0));
    await page.getByLabel("Move-out date").fill(iso(6));
    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page).toHaveURL(/\/student\/applications\/.+/);
    await expect(page.getByText("Submitted", { exact: true }).first()).toBeVisible();
  });

  await test.step("staff is notified, approves, and allocates a room", async () => {
    await signOut(page);
    await signIn(page, "staff@example.com", PASSWORD);
    await page.goto("/staff/notifications");
    await expect(page.getByText("New accommodation application").first()).toBeVisible();
    await page.goto("/staff/applications");
    await page.getByRole("link", { name: student.name }).click();
    await page.getByRole("button", { name: "Start review" }).click();
    await toast(page, "Application updated.");
    await page.getByRole("button", { name: "Approve" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Approve" }).click();
    await page.getByRole("link", { name: "Allocate room" }).last().click();
    await page.getByRole("button", { name: "Find available beds" }).click();
    await page.getByLabel(/^Bed/).selectOption({ index: 1 });
    await page.getByRole("button", { name: "Allocate and create agreement" }).click();
    await expect(page).toHaveURL(/\/staff\/allocations\/.+/);
    await page.getByRole("link", { name: "Open contract" }).click();
    await page.getByRole("button", { name: "Send for signature" }).click();
    await toast(page, "Sent for signature.");
  });

  await test.step("student signs in the labelled sandbox", async () => {
    await signOut(page);
    await signIn(page, student.email, student.password);
    await page.goto("/student/agreement");
    await page.getByRole("link", { name: "Review and sign" }).click();
    await expect(page.getByText(/simulates DocuSign/)).toBeVisible();
    await page.getByRole("button", { name: "Mark as viewed" }).click();
    await expect(page).toHaveURL(/\/student\/agreement/);
    await page.getByRole("link", { name: "Review and sign" }).click();
    await page.getByRole("button", { name: "Sign agreement" }).click();
    await expect(page).toHaveURL(/\/student\/agreement/);
    await expect(page.getByText("Signed", { exact: true }).first()).toBeVisible();
    const signed = page.getByRole("link", { name: /Signed rental agreement/ });
    const response = await page.request.get((await signed.getAttribute("href"))!);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
  });

  await test.step("student pays in the sandbox and the webhook settles it", async () => {
    await page.goto("/student/payments");
    await page.getByRole("link", { name: /^INV-/ }).first().click();
    await page.waitForURL(/\/student\/payments\/.+/);
    const invoice = page.url();
    await page.getByRole("button", { name: "Continue to secure payment" }).click();
    await expect(page).toHaveURL(/\/sandbox\/checkout\//);
    await expect(page.getByText(/simulates Stripe/)).toBeVisible();

    // Visiting the success return URL must not mark anything as paid.
    const checkout = page.url();
    await page.goto(`${invoice}?checkout=returned`);
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("If you completed payment")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue to secure payment" })).toBeVisible();

    await page.goto(checkout);
    await page.getByRole("button", { name: "Simulate success" }).click();
    await expect(page).toHaveURL(/checkout=returned/);
    await expect(page.getByRole("button", { name: "Continue to secure payment" })).toHaveCount(0);
    const receipt = page.getByRole("link", { name: "Receipt" });
    const response = await page.request.get((await receipt.getAttribute("href"))!);
    expect(response.headers()["content-type"]).toContain("application/pdf");
  });

  await test.step("the dashboard reflects the tenancy", async () => {
    await page.goto("/student/dashboard");
    await expect(page.getByText("Spree Campus House").first()).toBeVisible();
  });
  expect(problems).toEqual([]);
});

test("a declined card shows failure and records no payment", async ({ page }) => {
  await signIn(page, "student@example.com");
  await page.goto("/student/payments");
  await page.getByRole("link", { name: /^INV-/ }).first().click();
  await page.getByRole("button", { name: "Continue to secure payment" }).click();
  await page.getByRole("button", { name: "Simulate decline" }).click();
  await expect(page).toHaveURL(/checkout=returned/);
  await expect(page.getByRole("button", { name: "Continue to secure payment" })).toBeVisible();
});

test("cleaning: staff assigns, cleaner completes on a phone", async ({ page }) => {
  const title = `E2E clean ${Date.now()}`;
  await signIn(page, "staff@example.com");
  await page.goto("/staff/cleaning/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Property").selectOption({ label: "Spree Campus House" });
  await page.getByLabel("Cleaner").selectOption({ label: "Marta Nowak" });
  await page.getByLabel("Scheduled for").fill("2030-01-15T09:00");
  await page.getByLabel("Checklist").fill("Floor cleaned\nBins emptied");
  await page.getByRole("button", { name: "Create and assign" }).click();
  await expect(page).toHaveURL(/\/staff\/cleaning\/.+/);

  await signOut(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, "cleaner@example.com");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("button", { name: "Start task" }).click();
  await page.getByRole("button", { name: /Floor cleaned/ }).click();
  await expect(page.getByRole("button", { name: /Done: Floor cleaned/ })).toBeVisible();
  await page.getByRole("button", { name: /Bins emptied/ }).click();
  await expect(page.getByRole("button", { name: /Done: Bins emptied/ })).toBeVisible();

  await page.getByRole("button", { name: "Mark completed" }).click();
  await toast(page, "Add at least one after photo first.");

  await page.getByLabel("Stage").selectOption("AFTER");
  await page.getByLabel("Photo").setInputFiles({ name: "after.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload photo" }).click();
  await toast(page, "Photo added.");
  await expect(page.getByRole("img", { name: "After" })).toBeVisible();
  await page.getByRole("button", { name: "Mark completed" }).click();
  await expect(page).toHaveURL(/\/cleaner\/tasks$/);
  await page.goto("/cleaner/history");
  await expect(page.getByText(title)).toBeVisible();
});

test("maintenance: student reports, staff resolves, student follows along", async ({ page }) => {
  const title = `E2E leak ${Date.now()}`;
  await signIn(page, "student@example.com");
  await page.goto("/student/maintenance/new");
  await page.getByLabel("Category").selectOption("PLUMBING");
  await page.getByLabel("Short summary").fill(title);
  await page.getByLabel("What's wrong?").fill("Water under the sink");
  await page.getByLabel("Photograph").setInputFiles({ name: "leak.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Submit request" }).click();
  await page.waitForURL(/\/student\/maintenance\/(?!new)[^/]+$/);
  const studentUrl = page.url();

  await signOut(page);
  await signIn(page, "staff@example.com");
  await page.goto("/staff/maintenance");
  await page.getByRole("link", { name: title }).click();
  await page.getByLabel(/^Name/).fill("Karl Bauer");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await toast(page, "Technician assigned.");
  await page.getByRole("button", { name: "In progress" }).click();
  await toast(page, "Status updated.");
  await page.getByLabel("Note").fill("Internal: tenant away Friday");
  await page.getByRole("button", { name: "Add note" }).click();
  await toast(page, "Note added.");
  await page.getByLabel("Image").setInputFiles({ name: "fixed.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload completion photo" }).click();
  await toast(page, "Photo added.");
  await page.getByRole("button", { name: "Resolved" }).click();
  await expect(page.getByText("Status changed to Resolved")).toBeVisible();

  await signOut(page);
  await signIn(page, "student@example.com");
  await page.goto(studentUrl);
  await expect(page.getByText("Status changed to Resolved")).toBeVisible();
  await expect(page.getByText("tenant away Friday")).toHaveCount(0);
});

test("admin: manages users, reports export, settings save, audit is recorded", async ({ page, browser }) => {
  await signIn(page, "admin@example.com");
  await page.goto("/admin/settings/users");
  const email = `cleaner-${Date.now()}@example.com`;
  await page.getByLabel(/^Name/).fill("New Cleaner");
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Role/).first().selectOption("CLEANER");
  await page.getByRole("button", { name: "Create and invite" }).click();
  await toast(page, "Invitation sent.");
  const firstLink = lastToken(email);
  expect(firstLink).toMatch(/^\/invite\?token=/);

  await page.goto("/admin/settings/invitations");
  const row = page.getByRole("row", { name: new RegExp(email) });
  await expect(row.getByText("Pending")).toBeVisible();
  await row.getByRole("button", { name: "Resend" }).click();
  await toast(page, "Invitation resent. Earlier links no longer work.");
  const secondLink = lastToken(email);
  expect(secondLink).not.toBe(firstLink);
  await row.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await toast(page, /Invitation revoked/);
  await expect(row.getByText("Revoked")).toBeVisible();
  const visitor = await (await browser.newContext({ baseURL: "http://localhost:3100" })).newPage();
  for (const link of [firstLink, secondLink]) {
    await visitor.goto(link);
    await expect(visitor.getByText("This invitation link is not valid.")).toBeVisible();
  }
  await visitor.context().close();

  await page.goto("/admin/settings");
  await page.getByLabel("Organization name").fill("Campus Living");
  await page.getByRole("button", { name: "Save settings" }).click();
  await toast(page, "Settings saved.");
  await expect(page.getByRole("complementary").getByText("Campus Living")).toBeVisible();

  await page.goto("/admin/reports?report=revenue");
  await expect(page.getByRole("heading", { name: "Data" })).toBeVisible();
  const csv = await page.request.get("/api/reports/revenue?format=csv");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("Collected");
  const pdf = await page.request.get("/api/reports/occupancy?format=pdf");
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  await page.goto("/admin/settings/audit");
  await expect(page.getByText("settings.updated").first()).toBeVisible();
  await page.goto("/admin/settings/integrations");
  await expect(page.getByText("Sandbox", { exact: true }).first()).toBeVisible();
});

test("documents: student uploads, a forged PDF is refused, access is enforced", async ({ page, browser }) => {
  await signIn(page, "student2@example.com");
  await page.goto("/student/documents");
  await page.getByLabel("Title").fill("My passport");
  await page.getByLabel("File").first().setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await toast(page, "That file type is not allowed.");
  await page.getByLabel("File").first().setInputFiles({ name: "id.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await toast(page, "Document uploaded.");
  const href = await page.getByRole("link", { name: "Download My passport" }).getAttribute("href");
  expect((await page.request.get(href!)).status()).toBe(200);

  const other = await browser.newContext({ baseURL: "http://localhost:3100" });
  const otherPage = await other.newPage();
  await signIn(otherPage, "student@example.com");
  expect((await otherPage.request.get(href!)).status()).toBe(404);
  await other.close();
});
