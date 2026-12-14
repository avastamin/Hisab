import { expect, test } from "@playwright/test";
import { expectToast, hasCredentials, logIn, runId, selectByLabel } from "./helpers";

// One walk through the app as a farmer would use it, checking totals and the toast after every change. Everything
// it creates is named "E2E … <runId>" and deleted at the end.
test.describe("signed in", () => {
  test.skip(!hasCredentials, "Set E2E_EMAIL and E2E_PASSWORD (a dedicated test account) to run the signed-in tests");

  const worker = `E2E Worker ${runId}`;
  const crop = `E2E Crop ${runId}`;
  const cycle = `E2E Cycle ${runId}`;

  test("crop cycle: add, edit and delete entries with toasts", async ({ page }) => {
    await logIn(page);
    await expectToast(page, "success", "Welcome back");

    await test.step("add a worker", async () => {
      await page.goto("/settings/workers");
      await page.getByLabel("Name", { exact: true }).fill(worker);
      await page.getByLabel("Default daily rate (optional)").fill("500");
      await page.getByRole("button", { name: "Add Worker" }).click();
      await expectToast(page, "success", `${worker} added`);
      await expect(page.getByText(worker, { exact: true })).toBeVisible();
    });

    await test.step("add a crop (auto-selected) and a crop cycle", async () => {
      await page.goto("/new-crop-cycle");
      await page.getByPlaceholder("Crop name").fill(crop);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expectToast(page, "success", `"${crop}" added`);
      await expect(page.getByRole("combobox", { name: "Crop", exact: true })).toHaveValue(/.+/);
      await expect(page.getByRole("combobox", { name: "Crop", exact: true }).locator("option:checked")).toHaveText(crop);

      await page.getByRole("textbox", { name: /^Label\b/ }).fill(cycle);
      await page.getByLabel("Expected yield (optional)").fill("100");
      await page.getByRole("button", { name: "Create Crop Cycle" }).click();
      await expectToast(page, "success", `Crop cycle "${cycle}" created`);
      await expect(page.getByRole("heading", { name: cycle })).toBeVisible();
    });

    const cycleUrl = page.url();

    await test.step("adding the same crop again warns instead of duplicating", async () => {
      await page.goto("/new-crop-cycle");
      await page.getByPlaceholder("Crop name").fill(crop.toUpperCase());
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expectToast(page, "warning", "already in your crop list");
      await page.goto(cycleUrl);
    });

    await test.step("Agro → Seeds expense, back on the cycle", async () => {
      await page.getByRole("link", { name: "Add Expense" }).click();
      // A crop cycle's expense defaults to the Agro category.
      await expect(page.getByRole("combobox", { name: "Category", exact: true }).locator("option:checked")).toHaveText("Agro");
      await selectByLabel(page, "Tag", "Seeds");
      await page.getByLabel("Amount").fill("1000");
      await page.getByRole("button", { name: "Save Expense" }).click();
      await expectToast(page, "success", "Expense saved");
      await expect(page).toHaveURL(cycleUrl);
      await expect(page.getByText("৳ 1,000.00").first()).toBeVisible();
    });

    await test.step("Agro → Labour asks for a worker and saves a labour entry", async () => {
      await page.getByRole("link", { name: "Add Expense" }).click();
      await selectByLabel(page, "Tag", "Labour");
      await selectByLabel(page, "Worker", worker);
      await expect(page.getByLabel("Daily rate")).toHaveValue("500");
      // Picking days on the calendar fills in Days worked; tapping a day again removes it.
      const month = new Date().toISOString().slice(0, 7);
      const day = (d: string) => page.locator(`.fc-daygrid-day[data-date="${month}-${d}"]`);
      for (const d of ["01", "02", "03"]) await day(d).click();
      await expect(page.getByLabel("Days worked")).toHaveValue("3");
      await day("03").locator(".fc-event", { hasText: worker }).click();
      await expect(page.getByLabel("Days worked")).toHaveValue("2");
      await expect(page.getByText("2 days picked")).toBeVisible();
      await expect(page.getByText("Total: ৳ 1,000.00")).toBeVisible();
      await page.getByRole("button", { name: "Save Expense" }).click();
      await expectToast(page, "success", "Labour entry saved");
      await expect(page).toHaveURL(cycleUrl);
      await expect(page.getByText(`${worker} · Labour`)).toBeVisible();
    });

    await test.step("add a sale with a live total", async () => {
      await page.getByRole("link", { name: "Add Sale" }).click();
      await selectByLabel(page, "Category", "Harvest Sale");
      await page.getByLabel("Quantity").fill("40");
      await page.getByLabel("Unit price").fill("100");
      await expect(page.getByText("Total: ৳ 4,000.00")).toBeVisible();
      await page.getByRole("button", { name: "Save Sale" }).click();
      await expectToast(page, "success", "Sale saved");
      await expect(page).toHaveURL(cycleUrl);
      // Cost 2,000 (seeds + labour), revenue 4,000.
      await expect(page.getByText("৳ 2,000.00").first()).toBeVisible();
      await expect(page.getByText("৳ 4,000.00").first()).toBeVisible();
    });

    await test.step("edit the sale", async () => {
      await page.getByRole("link", { name: /^Sale/ }).click();
      await page.getByLabel("Quantity").fill("50");
      await page.getByRole("button", { name: "Save Changes" }).click();
      await expectToast(page, "success", "Sale updated");
      await expect(page).toHaveURL(cycleUrl);
      await expect(page.getByText("৳ 5,000.00").first()).toBeVisible();
    });

    await test.step("cancelling a delete keeps the entry", async () => {
      await page.getByRole("link", { name: /^Seeds/ }).click();
      page.once("dialog", (d) => d.dismiss());
      await page.getByRole("button", { name: "Delete expense" }).click();
      await expectToast(page, "info", "Nothing was deleted");
      await page.goto(cycleUrl);
    });

    await test.step("delete the Seeds expense", async () => {
      await page.getByRole("link", { name: /^Seeds/ }).click();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete expense" }).click();
      await expectToast(page, "success", "Expense deleted");
      await expect(page).toHaveURL(cycleUrl);
      await expect(page.getByRole("link", { name: /^Seeds/ })).toHaveCount(0);
    });

    await test.step("change the status", async () => {
      await page.locator('select[name="status"]').selectOption("growing");
      await expectToast(page, "info", "Status changed to Growing");
    });

    await test.step("reports break Agro down by tag", async () => {
      await page.goto("/reports");
      await expect(page.getByRole("heading", { name: "Spending by category" })).toBeVisible();
      await expect(page.getByText("Agro", { exact: true })).toBeVisible();
      await expect(page.getByText("Labour", { exact: true }).first()).toBeVisible();
    });

    await test.step("clean up: delete the cycle (and its entries), the crop and the worker", async () => {
      await page.goto(cycleUrl);
      await page.getByRole("link", { name: "Edit" }).click();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete crop cycle" }).click();
      await expectToast(page, "success", "Crop cycle deleted");
      await expect(page.getByText(cycle, { exact: true })).toHaveCount(0);

      await page.goto("/settings/crops");
      const cropRow = page.locator("div.flex.flex-col").filter({ has: page.locator(`input[value="${crop}"]`) }).last();
      page.once("dialog", (d) => d.accept());
      await cropRow.getByRole("button", { name: "Delete crop" }).click();
      await expectToast(page, "success", "Crop deleted");

      // The labour entry went with the cycle, so the worker is unused and can go too.
      await page.goto("/settings/workers");
      const deleteButton = page.getByRole("button", { name: "Delete worker" });
      const workerRow = page.locator("div").filter({ hasText: worker }).filter({ has: deleteButton }).last();
      page.once("dialog", (d) => d.accept());
      await workerRow.getByRole("button", { name: "Delete worker" }).click();
      await expectToast(page, "success", "Worker deleted");
    });
  });

  test("settings: add, move and delete a tag", async ({ page }) => {
    const tag = `E2E Tag ${runId}`;
    await logIn(page);
    await page.goto("/settings/categories");

    await page.getByLabel("New tag").fill(tag);
    await page.getByLabel("Under").selectOption("household");
    await page.getByRole("button", { name: "Add Tag" }).click();
    await expectToast(page, "success", `Added "${tag}" to Household`);

    await page.getByText(tag, { exact: true }).click();
    const row = page.locator("details").filter({ hasText: tag });
    await row.getByLabel("Category").selectOption("other");
    await row.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "success", `Saved "${tag}"`);
    await expect(page.locator("section").filter({ hasText: /^Other/ }).getByText(tag, { exact: true })).toBeVisible();

    await page.getByText(tag, { exact: true }).click();
    page.once("dialog", (d) => d.accept());
    await page.locator("details").filter({ hasText: tag }).getByRole("button", { name: "Delete tag" }).click();
    await expectToast(page, "success", "Deleted");
    await expect(page.getByText(tag, { exact: true })).toHaveCount(0);
  });

  test("labour calendar: several workers, their days, edits and colours", async ({ page }) => {
    const [ali, bina] = [`E2E Ali ${runId}`, `E2E Bina ${runId}`];
    const month = new Date().toISOString().slice(0, 7);
    const day = (d: string) => page.locator(`.fc-daygrid-day[data-date="${month}-${d}"]`);
    const workerRow = (name: string) =>
      page.locator("div").filter({ hasText: name }).filter({ has: page.getByRole("button", { name: "Delete worker" }) }).last();
    await logIn(page);

    await test.step("add two workers", async () => {
      await page.goto("/settings/workers");
      for (const [name, rate] of [[ali, "400"], [bina, "600"]]) {
        await page.getByLabel("Name", { exact: true }).fill(name);
        await page.getByLabel("Default daily rate (optional)").fill(rate);
        await page.getByRole("button", { name: "Add Worker" }).click();
        await expectToast(page, "success", `${name} added`);
      }
    });

    await test.step("one form saves an entry per worker, each with their own days", async () => {
      await page.goto("/add-labor");
      await selectByLabel(page, "What is this for?", "General farm (Farm)");
      await selectByLabel(page, "Worker", ali);
      for (const d of ["01", "02"]) await day(d).click();
      await page.getByRole("button", { name: "Add another worker" }).click();
      await selectByLabel(page, "Worker 2", bina);
      for (const d of ["02", "03", "04"]) await day(d).click();
      await expect(page.getByLabel("Days worked").nth(0)).toHaveValue("2");
      await expect(page.getByLabel("Days worked").nth(1)).toHaveValue("3");
      await expect(page.getByText("Total: ৳ 2,600.00")).toBeVisible();
      await page.getByRole("button", { name: "Save Labour" }).click();
      await expectToast(page, "success", "2 labour entries saved");
    });

    await test.step("the worker calendar shows who worked when", async () => {
      await page.goto("/worker-calendar");
      await expect(day("02").locator(".fc-event", { hasText: ali })).toHaveCount(1);
      await expect(day("02").locator(".fc-event", { hasText: bina })).toHaveCount(1);
      await expect(day("04").locator(".fc-event", { hasText: bina })).toHaveCount(1);
      await expect(page.getByRole("button", { name: new RegExp(`${ali}.*2 worked`) })).toBeVisible();
    });

    await test.step("tapping a day opens the entry, and Edit goes to where days can be added", async () => {
      await day("01").locator(".fc-event", { hasText: ali }).click();
      const details = page.getByRole("dialog", { name: ali });
      await expect(details.getByText("৳ 800.00")).toBeVisible();
      await details.getByRole("link", { name: "Edit" }).click();
      await expect(page.getByRole("heading", { name: "Edit Labour" })).toBeVisible();
      await expect(page.getByLabel("Days worked")).toHaveValue("2");
      // Bina's days are shown faintly for context.
      await expect(day("03").locator(".work-mark-faint", { hasText: bina })).toHaveCount(1);
      await day("05").click();
      await expect(page.getByLabel("Days worked")).toHaveValue("3");
      await page.getByRole("button", { name: "Save Changes" }).click();
      await expectToast(page, "success", "Labour entry updated");
    });

    await test.step("picking a day that's already recorded warns", async () => {
      await page.goto("/add-labor");
      await selectByLabel(page, "Worker", ali);
      await day("05").click();
      await expect(page.getByText(/Already in another labour entry/)).toBeVisible();
    });

    await test.step("a worker's colour can be changed", async () => {
      await page.goto("/settings/workers");
      const red = page.locator(`form[aria-label="Calendar colour for ${bina}"]`).getByRole("button", { name: "Red" });
      await red.click();
      await expect(red).toHaveAttribute("aria-pressed", "true");
    });

    await test.step("clean up: delete both entries and both workers", async () => {
      for (const name of [ali, bina]) {
        await page.goto("/worker-calendar");
        await day("02").locator(".fc-event", { hasText: name }).click();
        await page.getByRole("dialog", { name }).getByRole("button", { name: "Delete" }).click();
        await page.getByRole("dialog", { name: "Delete this labour entry?" }).getByRole("button", { name: "Delete" }).click();
        await expectToast(page, "success", "Labour entry deleted");
      }
      await page.goto("/settings/workers");
      for (const name of [ali, bina]) {
        page.once("dialog", (d) => d.accept());
        await workerRow(name).getByRole("button", { name: "Delete worker" }).click();
        await expectToast(page, "success", "Worker deleted");
      }
    });
  });

  test("calendar: a day's entries, adding on that day, details and delete", async ({ page }) => {
    const month = new Date().toISOString().slice(0, 7);
    const date = `${month}-12`;
    const day = page.locator(`.fc-daygrid-day[data-date="${date}"]`);
    const note = `E2E fish ${runId}`;
    await logIn(page);

    await test.step("tapping a day lists it, with buttons to add on that day", async () => {
      await page.goto(`/worker-calendar?date=${date}`);
      // The top of the day, clear of any entries already there.
      await day.locator(".fc-daygrid-day-top").click();
      const dayModal = page.getByRole("dialog");
      await expect(dayModal.getByText("Add on this day")).toBeVisible();
      await dayModal.getByRole("link", { name: "Family expense" }).click();
    });

    await test.step("the expense form starts on that day, under Household", async () => {
      await expect(page.getByLabel("Date")).toHaveValue(date);
      await expect(page.getByRole("combobox", { name: "Category", exact: true }).locator("option:checked")).toHaveText("Household");
      await selectByLabel(page, "What is this for?", "General household (Household)");
      await selectByLabel(page, "Tag", "Fish");
      await page.getByLabel("Amount").fill("350");
      await page.getByLabel("Note (optional)").fill(note);
      await page.getByRole("button", { name: "Save Expense" }).click();
      await expectToast(page, "success", "Expense saved");
      await expect(page).toHaveURL(new RegExp(`/worker-calendar\\?date=${date}$`));
    });

    await test.step("it shows on the day; its details open from there, and deleting asks first", async () => {
      const mark = day.locator(".fc-event", { hasText: "Fish ৳ 350" });
      await mark.first().click();
      const details = page.getByRole("dialog", { name: "Fish" });
      await expect(details.getByRole("definition").filter({ hasText: "Family expenses" })).toBeVisible();
      await expect(details.getByText(note)).toBeVisible();
      await details.getByRole("button", { name: "Delete" }).click();
      const confirm = page.getByRole("dialog", { name: "Delete this expense?" });
      // Cancelling goes back to the details, with nothing deleted.
      await confirm.getByRole("button", { name: "Cancel" }).click();
      await expect(confirm).toBeHidden();
      await details.getByRole("button", { name: "Delete" }).click();
      await confirm.getByRole("button", { name: "Delete" }).click();
      await expectToast(page, "success", "Expense deleted");
      await expect(mark).toHaveCount(0);
    });
  });

  // Needs supabase/migrations/20261109_casual_labour.sql to have been run.
  test("calendar: casual workers, with and without a name", async ({ page }) => {
    const month = new Date().toISOString().slice(0, 7);
    const date = `${month}-13`;
    const day = page.locator(`.fc-daygrid-day[data-date="${date}"]`);
    const helper = `E2E Helper ${runId}`;
    await logIn(page);

    await test.step("two casual workers on one form, one named", async () => {
      await page.goto(`/add-labor?date=${date}&returnTo=${encodeURIComponent(`/worker-calendar?date=${date}`)}`);
      await selectByLabel(page, "What is this for?", "General farm (Farm)");
      await selectByLabel(page, "Worker", "Casual worker (not saved)");
      await page.getByLabel("Name (optional)").fill(helper);
      await page.getByLabel("Daily rate").fill("300");
      await page.getByRole("button", { name: "Add another worker" }).click();
      await selectByLabel(page, "Worker 2", "Casual worker (not saved)");
      await page.getByLabel("Daily rate").nth(1).fill("300");
      // Both start on the day they were added from.
      await expect(page.getByText("1 day picked")).toHaveCount(2);
      await page.getByRole("button", { name: "Save Labour" }).click();
      await expectToast(page, "success", "2 labour entries saved");
    });

    await test.step("they show on the calendar and are counted together", async () => {
      await expect(day.locator(".fc-event", { hasText: helper })).toHaveCount(1);
      await expect(page.getByRole("button", { name: /Casual workers.*worker-days/ })).toBeVisible();
    });

    await test.step("clean up", async () => {
      for (const name of [helper, "Casual worker"]) {
        const mark = day.locator(".fc-event", { hasText: name });
        const before = await mark.count();
        await mark.first().click();
        await page.getByRole("dialog", { name }).getByRole("button", { name: "Delete" }).click();
        await page.getByRole("dialog", { name: "Delete this labour entry?" }).getByRole("button", { name: "Delete" }).click();
        // The toast alone could be the previous delete's, still on screen.
        await expect(mark).toHaveCount(before - 1);
      }
    });
  });

  test("home charts: preset and custom ranges", async ({ page }) => {
    await logIn(page);
    const donutTitle = page.getByRole("heading", { name: /^Expense vs Revenue/ });
    const bars = page.getByRole("button", { name: /: revenue ৳/ });

    await page.getByRole("button", { name: "3 months" }).click();
    await expect(page).toHaveURL(/\?range=3$/);
    await expect(donutTitle).toHaveText("Expense vs Revenue (last 3 months)");
    await expect(bars).toHaveCount(3);

    await page.getByRole("button", { name: "1 month" }).click();
    await expect(donutTitle).toHaveText("Expense vs Revenue (this month)");
    await expect(bars).toHaveCount(1);

    await page.getByRole("button", { name: "Custom" }).click();
    await page.getByLabel("Start date").fill("2026-01-15");
    await page.getByLabel("End date").fill("2026-03-10");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/range=custom&from=2026-01-15&to=2026-03-10/);
    await expect(donutTitle).toHaveText("Expense vs Revenue (Jan 15, 2026 – Mar 10, 2026)");
    await expect(bars).toHaveCount(3);
    await expect(page.getByRole("button", { name: /^Jan 2026:/ })).toBeVisible();

    await page.getByRole("button", { name: "12 months" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(bars).toHaveCount(12);
  });

  test("entries: saving goes back at once, shows the entry as saving, and a failed save can be tried again", async ({ page }) => {
    const note = `E2E instant ${runId}`;
    const month = new Date().toISOString().slice(0, 7);
    const list = `/entries?month=${month}`;
    const row = page.locator("li").filter({ hasText: note });
    await logIn(page);

    await test.step("a save that can't reach the server goes back at once and offers to try again", async () => {
      await page.goto(`/add-expense?date=${month}-14&group=household&returnTo=${encodeURIComponent(list)}`);
      await selectByLabel(page, "What is this for?", "General household (Household)");
      await selectByLabel(page, "Tag", "Fish");
      await page.getByLabel("Amount").fill("275");
      await page.getByLabel("Note (optional)").fill(note);
      // Server Actions post to the page they were started from.
      await page.route("**/add-expense**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
      await page.getByRole("button", { name: "Save Expense" }).click();
      await expect(page).toHaveURL(list);
      await expect(page.locator("[data-failed-save]")).toContainText("Couldn't save expense");
      await expect(row).toHaveCount(0);
    });

    await test.step("trying again shows it as saving straight away, then saved", async () => {
      // Slow the retry down so the saving state can be seen.
      await page.route("**/entries**", async (route) => {
        if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      await page.locator("[data-failed-save]").getByRole("button", { name: "Try again" }).click();
      await expect(row.locator("[data-pending]")).toBeVisible();
      await expect(page.locator("[data-pending-save]")).toContainText("Saving expense");
      await expectToast(page, "success", "Expense saved");
      await expect(row.getByRole("link")).toBeVisible();
      await expect(row.locator("[data-pending]")).toHaveCount(0);
      await page.unrouteAll();
    });

    await test.step("deleting from its edit page goes back at once without it", async () => {
      await row.getByRole("link").click();
      await expect(page.getByLabel("Amount")).toHaveValue("275");
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete expense" }).click();
      await expect(page).toHaveURL(list);
      await expect(row).toHaveCount(0);
      await expectToast(page, "success", "Expense deleted");
      await page.reload();
      await expect(row).toHaveCount(0);
    });
  });

  test("action buttons show a spinner while the server works", async ({ page }) => {
    const tag = `E2E Busy ${runId}`;
    await logIn(page);
    await page.goto("/settings/tags");
    await page.getByLabel("Name", { exact: true }).fill(tag);
    const add = page.getByRole("button", { name: "Add Label" });
    await add.click();
    await expect(add).toHaveAttribute("aria-busy", "true");
    await expect(add).toBeDisabled();
    await expectToast(page, "success", tag);
    await expect(add).not.toHaveAttribute("aria-busy");

    page.once("dialog", (d) => d.accept());
    const row = page.locator("div").filter({ hasText: tag }).filter({ has: page.getByRole("button", { name: "Delete label" }) }).last();
    await row.getByRole("button", { name: "Delete label" }).click();
    await expectToast(page, "success", "deleted");
  });
});
