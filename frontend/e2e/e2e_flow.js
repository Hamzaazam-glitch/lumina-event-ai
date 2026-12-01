/* eslint-disable @typescript-eslint/no-unused-expressions */
async (page) => {
  const creds = {
    email: "__E2E_EMAIL__",
    password: "__E2E_PASSWORD__",
  };

  const photosDir = "C:\\Users\\Hamza\\event-face-matching\\backend\\test_photos";
  const albumFiles = [
    `${photosDir}\\Image.jpeg`,
    `${photosDir}\\Image(1).jpeg`,
    `${photosDir}\\Image(2).jpeg`,
    `${photosDir}\\Image(3).jpeg`,
    `${photosDir}\\Image(4).jpeg`,
  ];
  const selfieFile = `${photosDir}\\Image(4).jpeg`;

  const uploadTimingsMs = [];
  let searchPayload = null;

  page.on("response", async (res) => {
    if (res.url().includes("/api/v1/albums/upload") && res.status() === 201) {
      uploadTimingsMs.push(res.status());
    }
  });

  // 1. Admin Auth Flow
  await page.goto("http://127.0.0.1:3000/admin", { waitUntil: "networkidle" });
  await page.fill("#admin-email", creds.email);
  await page.fill("#admin-password", creds.password);
  await page.locator('form button[type="submit"]').click();
  await page.getByText("Create New Event").waitFor({ timeout: 20000 });

  // 2. Create Event with 6-character alphanumeric access code
  await page.fill("#event-title", "E2E Luxury Gala 2026");
  await page.fill("#event-pin", "ev48x9");
  await page.getByRole("button", { name: "Create Event" }).click();
  const idLocator = page.locator("text=/ID: [0-9a-f-]{36}/");
  await idLocator.waitFor({ timeout: 15000 });
  const idText = await idLocator.textContent();
  const eventId = idText.replace("ID:", "").trim();

  // 3. Verify QR Code modal opens cleanly
  await page.getByRole("button", { name: "QR Code" }).click();
  await page.getByText("Event QR Invite").waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "Close QR dialog" }).click();

  // 4. Upload all 5 test_photos & wait for indexing + Photo Gallery Grid
  const tUploadStart = Date.now();
  await page.locator('input[type="file"]').setInputFiles(albumFiles);
  await page.getByRole("button", { name: /Upload 5 Photos/i }).click();
  await page
    .getByRole("button", { name: /Upload 5 Photos/i })
    .waitFor({ state: "detached", timeout: 60000 });
  const albumUploadMs = Date.now() - tUploadStart;

  const tIndexStart = Date.now();
  await page.getByText("All 5 photos processed").waitFor({ timeout: 60000 });
  const albumIndexWaitMs = Date.now() - tIndexStart;

  await page.getByText("Event Photo Gallery (5)").waitFor({ timeout: 15000 });
  const facesCard = page.locator('div:has(> p:text-is("Faces Indexed"))').first();
  const facesText = await facesCard.textContent();

  // 5. Embedded 1-Page Commercial Landing & Guest Flow on "/"
  const guestContext = await page.context().browser().newContext();
  const guestPage = await guestContext.newPage();

  guestPage.on("response", async (res) => {
    if (res.url().includes("/api/v1/search")) {
      try {
        searchPayload = await res.json();
      } catch {
        searchPayload = null;
      }
    }
  });

  await guestPage.goto("http://127.0.0.1:3000/", {
    waitUntil: "networkidle",
  });

  // Verify Interactive In-Place Showcase switching
  await guestPage.getByRole("button", { name: "Live Concert" }).click();
  await guestPage.getByText("Sharp stage lighting and front-row energy.").waitFor({ timeout: 5000 });

  // Verify wrong access code fails cleanly
  await guestPage.fill("#guest-event-input", eventId);
  await guestPage.fill("#guest-pin-input", "000000");
  await guestPage.getByRole("button", { name: "Unlock Event Search" }).click();
  const alertBox = guestPage.locator('[role="alert"]:not(#__next-route-announcer__)');
  await alertBox.waitFor({ timeout: 10000 });
  const badPinMsg = await alertBox.textContent();

  // Unlock with valid 6-character alphanumeric code
  await guestPage.fill("#guest-pin-input", "EV48X9");
  await guestPage.getByRole("button", { name: "Unlock Event Search" }).click();
  await guestPage.getByText("Take or Upload a Selfie").waitFor({ timeout: 10000 });

  // Switch to Upload Photo fallback and run Selfie Search
  await guestPage.getByRole("button", { name: "Upload Photo" }).click();
  await guestPage.locator('input[type="file"]').setInputFiles(selfieFile);
  const findBtn = guestPage.getByRole("button", { name: "Find My Photos" });
  await findBtn.waitFor({ timeout: 10000 });

  const tSearchStart = Date.now();
  await findBtn.click();
  await guestPage.getByText(/Found \d+ Matching Photo/i).waitFor({ timeout: 15000 });
  const browserSearchMs = Date.now() - tSearchStart;

  // Verify gallery rendered images & Preview Modal opens
  const galleryImgs = guestPage.locator('img[alt^="Matched event photograph"]');
  const renderedCount = await galleryImgs.count();
  await galleryImgs.first().click();
  await guestPage.getByRole("dialog").waitFor({ timeout: 5000 });
  await guestPage.getByRole("button", { name: "Close preview" }).click();

  await guestContext.close();

  // 6. Test Archive toggle + Delete Event from Studio
  await page.getByRole("button", { name: "Archive Gallery" }).click();
  await page.getByRole("button", { name: "Reactivate Gallery" }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Delete Event" }).click();
  await page.getByRole("button", { name: "Confirm Delete" }).click();
  await page.getByText("No event selected").waitFor({ timeout: 15000 });

  const summary = {
    eventId,
    uploadChunkResponses: uploadTimingsMs.length,
    albumUploadMs,
    albumIndexWaitMs,
    facesText,
    badPinMsg,
    renderedGalleryCount: renderedCount,
    browserSearchMs,
    eventDeletedCleanly: true,
    searchPayload: searchPayload
      ? {
          match_count: searchPayload.match_count,
          threshold: searchPayload.threshold,
          latency: searchPayload.latency,
          similarities: searchPayload.matches.map((m) => m.similarity),
        }
      : null,
  };
  const encoded = JSON.stringify(summary);
  await page.evaluate((data) => {
    window.__E2E_SUMMARY = data;
  }, encoded);
  console.log("E2E_RESULT=" + encoded);
  return summary;
}
